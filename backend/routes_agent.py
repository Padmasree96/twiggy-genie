import os
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from backend.agent import (
    ALLOWED_MCP_TOOLS,
    AgentConfigError,
    AgentError,
    get_agent_config,
    get_conversation_detail,
    list_user_conversations,
    resolve_pending_approval,
    run_agent_turn,
)
from backend.auth import bearer_scheme, get_current_user
from backend.database import get_db
from backend.models import User
from backend.schemas import (
    AgentApproveRequest,
    AgentApproveResponse,
    AgentChatRequest,
    AgentChatResponse,
    AgentConversationDetailResponse,
    AgentConversationSummary,
    AgentStatusResponse,
)

router = APIRouter(prefix="/api/agent", tags=["agent"])


@router.get("/status", response_model=AgentStatusResponse)
def agent_status():
    try:
        cfg = get_agent_config()
    except AgentConfigError:
        # Keep the status endpoint available so the frontend can show
        # that the OpenRouter backend is not configured yet.
        return AgentStatusResponse(
            provider="openrouter",
            configured=False,
            model="openrouter/free",
            mcp_url=os.getenv("TWIGGY_MCP_URL", "http://127.0.0.1:8000/mcp"),
            allowed_tools=list(ALLOWED_MCP_TOOLS),
        )

    return AgentStatusResponse(
        provider=cfg["provider"],
        configured=True,
        model=cfg["model"],
        mcp_url=cfg["mcp_url"],
        allowed_tools=list(ALLOWED_MCP_TOOLS),
    )


@router.post("/chat", response_model=AgentChatResponse)
async def agent_chat(
    payload: AgentChatRequest,
    current_user: User = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    try:
        return await run_agent_turn(
            db=db,
            user=current_user,
            bearer_token=credentials.credentials,
            message=payload.message,
            conversation_id=payload.conversation_id,
            customer_lat=payload.customer_lat,
            customer_lng=payload.customer_lng,
        )
    except AgentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/conversations", response_model=List[AgentConversationSummary])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_user_conversations(db, current_user)


@router.get("/conversations/{conversation_id}", response_model=AgentConversationDetailResponse)
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return get_conversation_detail(db, current_user, conversation_id)
    except AgentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/conversations/{conversation_id}/approve", response_model=AgentApproveResponse)
async def approve_pending_order(
    conversation_id: str,
    payload: AgentApproveRequest,
    current_user: User = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    try:
        return await resolve_pending_approval(
            db=db,
            user=current_user,
            bearer_token=credentials.credentials,
            conversation_id=conversation_id,
            approved=payload.approved,
            high_value_confirmed=payload.high_value_confirmed,
            delivery_address=payload.delivery_address,
            customer_lat=payload.customer_lat,
            customer_lng=payload.customer_lng,
        )
    except AgentError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
