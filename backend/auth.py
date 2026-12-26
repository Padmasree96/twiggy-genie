import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import AuthToken, User
from backend.schemas import UserResponse

bearer_scheme = HTTPBearer(auto_error=False)
TOKEN_TTL_DAYS = 7


def hash_password(password: str) -> str:
    """Hash a plain-text password with bcrypt and a random salt."""
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())
    return hashed.decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plain-text password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def hash_token(raw_token: str) -> str:
    """Return the SHA-256 hex digest of a bearer token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(db: Session, user_id: int, ttl_days: int = TOKEN_TTL_DAYS) -> str:
    """Create a random bearer token, store its hash in SQLite, and return the raw token."""
    raw_token = secrets.token_urlsafe(32)
    token_record = AuthToken(
        token_hash=hash_token(raw_token),
        user_id=user_id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=ttl_days),
    )
    db.add(token_record)
    db.commit()
    return raw_token


def serialize_user(user: User) -> UserResponse:
    """Convert a User ORM row into a safe response model (without password_hash)."""
    try:
        allergens = json.loads(user.allergens) if user.allergens else []
    except json.JSONDecodeError:
        allergens = []
    return UserResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        diet=user.diet,
        allergens=allergens,
        city=user.city,
        delivery_address=user.delivery_address,
        budget=user.budget,
        is_eval=user.is_eval,
    )


def verify_access_token(db: Session, raw_token: str) -> tuple[User | None, str | None]:
    """Validate a raw bearer token against auth_tokens and return (user, error_detail)."""
    token_digest = hash_token(raw_token)
    token_record = (
        db.query(AuthToken)
        .filter(AuthToken.token_hash == token_digest, AuthToken.is_revoked.is_(False))
        .first()
    )
    if token_record is None:
        return None, "Invalid or revoked token"

    if token_record.expires_at is not None:
        expires_at = token_record.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            return None, "Token has expired"

    user = db.query(User).filter(User.id == token_record.user_id).first()
    if user is None:
        return None, "User not found for token"
    return user, None


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate Authorization: Bearer <token> and return the owning User."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Bearer token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user, error_detail = verify_access_token(db, credentials.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=error_detail or "Invalid token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
