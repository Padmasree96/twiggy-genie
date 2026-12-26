import json
import os
import secrets
import uuid
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from backend.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    serialize_user,
    verify_password,
)
from backend.database import get_db, init_db
from backend.mcp_server import create_mcp_app, mcp_server
from backend.models import User
from backend.routes_agent import router as agent_router
from backend.routes_commerce import router as commerce_router
from backend.schemas import (
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    SignupRequest,
    UserResponse,
)


load_dotenv(override=False)
mcp_app = create_mcp_app()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(title="Twiggy Genie API", version="0.8.0", lifespan=lifespan)

cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(commerce_router)
app.include_router(agent_router)


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/api/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)):
    existing_user = db.query(User).filter(User.email == payload.email).first()
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    user = User(
        email=payload.email,
        name=payload.name,
        password_hash=hash_password(payload.password),
        diet=payload.diet,
        allergens=json.dumps(payload.allergens),
        city=payload.city,
        delivery_address=payload.delivery_address,
        budget=payload.budget,
        is_eval=False,
    )
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while creating user",
        )

    token = create_access_token(db, user.id)
    return AuthResponse(token=token, user=serialize_user(user))


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token(db, user.id)
    return AuthResponse(token=token, user=serialize_user(user))


@app.get("/api/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return serialize_user(current_user)


@app.post("/api/eval/token", response_model=EvalTokenResponse)
def create_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)):
    eval_id = uuid.uuid4().hex
    random_secret = secrets.token_urlsafe(32)
    user = User(
        email=f"eval-{eval_id}@twiggy.local",
        name=f"Eval User {eval_id[:8]}",
        password_hash=hash_password(random_secret),
        diet=payload.diet,
        allergens=json.dumps(payload.allergens),
        city=payload.city,
        delivery_address=payload.delivery_address,
        budget=payload.budget,
        is_eval=True,
    )
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database error while creating evaluation user",
        )

    token = create_access_token(db, user.id)
    return EvalTokenResponse(token=token)


# Mount the official MCP Streamable HTTP server last so /health and /api/* match first.
app.mount("/", mcp_app)

