"""FastAPI dependencies for authentication, RBAC, and scoped agent machine credentials."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.firebase_auth import verify_firebase_id_token
from app.core.security import decode_access_token, hash_api_key
from app.db.models import Agent, AgentCredential, OrganisationMembership, UserProfile, UserSession
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class ActorContext:
    """Unified authenticated principal: either a human user or an autonomous agent."""

    actor_type: str  # "user" | "agent"
    user: Optional[UserProfile] = None
    agent: Optional[Agent] = None
    organisation_ids: list[uuid.UUID] = None  # type: ignore[assignment]
    scopes: list[str] = None  # type: ignore[assignment]
    session_jti: Optional[str] = None

    def __post_init__(self) -> None:
        if self.organisation_ids is None:
            self.organisation_ids = []
        if self.scopes is None:
            self.scopes = []

    @property
    def is_admin(self) -> bool:
        return self.actor_type == "user" and self.user is not None and self.user.role == "platform_admin"

    def can_manage_organisation(self, org_id: uuid.UUID) -> bool:
        if self.is_admin:
            return True
        if self.actor_type == "agent" and self.agent is not None:
            return self.agent.organisation_id == org_id
        return org_id in self.organisation_ids

    def can_manage_agent(self, agent: Agent) -> bool:
        if self.is_admin:
            return True
        if self.actor_type == "agent" and self.agent is not None:
            return self.agent.id == agent.id
        return agent.organisation_id in self.organisation_ids


async def get_current_actor(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    x_agent_key: Optional[str] = Header(default=None, alias="X-Agent-Key"),
    db: AsyncSession = Depends(get_db),
) -> ActorContext:
    """Authenticate either a JWT user session or a scoped agent machine credential."""
    token: Optional[str] = None
    if credentials and credentials.credentials:
        token = credentials.credentials.strip()

    # Check if Bearer token is actually an agent machine credential (ags_...)
    machine_token = x_agent_key.strip() if x_agent_key else (token if token and token.startswith("ags_") else None)

    if machine_token:
        key_hash = hash_api_key(machine_token)
        stmt = select(AgentCredential).where(
            AgentCredential.key_hash == key_hash,
            AgentCredential.is_active.is_(True),
            AgentCredential.revoked_at.is_(None),
        )
        cred = (await db.execute(stmt)).scalar_one_or_none()
        if not cred:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or revoked agent credential.")
        if cred.expires_at and cred.expires_at < datetime.now(timezone.utc):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Agent credential has expired.")

        agent = (await db.execute(select(Agent).where(Agent.id == cred.agent_id))).scalar_one_or_none()
        if not agent or agent.status == "suspended" or agent.verification_status == "suspended":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Agent account is suspended or unavailable.")

        cred.last_used_at = datetime.now(timezone.utc)
        await db.commit()
        return ActorContext(
            actor_type="agent",
            agent=agent,
            organisation_ids=[agent.organisation_id],
            scopes=list(cred.scopes or []),
        )

    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authentication credentials.")

    settings = get_settings()
    claims: dict
    try:
        claims = decode_access_token(token)
    except HTTPException:
        if settings.firebase_project_id:
            claims = await verify_firebase_id_token(token)
        else:
            raise

    sub = claims.get("sub")
    email = claims.get("email")

    user: Optional[UserProfile] = None
    if sub:
        try:
            sub_uuid = uuid.UUID(str(sub))
            user = (
                await db.execute(
                    select(UserProfile).where((UserProfile.id == sub_uuid) | (UserProfile.auth_user_id == sub_uuid))
                )
            ).scalar_one_or_none()
        except ValueError:
            user = (
                await db.execute(select(UserProfile).where(UserProfile.firebase_uid == str(sub)))
            ).scalar_one_or_none()

    if not user and email:
        user = (await db.execute(select(UserProfile).where(UserProfile.email == email))).scalar_one_or_none()

    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User profile not found or inactive.")

    session_jti = claims.get("jti")
    if isinstance(session_jti, str) and session_jti:
        sess = (
            await db.execute(
                select(UserSession).where(UserSession.jti == session_jti, UserSession.user_id == user.id)
            )
        ).scalar_one_or_none()
        if sess:
            if sess.revoked_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked. Please sign in again.",
                )
            now = datetime.now(timezone.utc)
            last_active = sess.last_active_at
            if last_active.tzinfo is None:
                last_active = last_active.replace(tzinfo=timezone.utc)
            if (now - last_active).total_seconds() >= 60:
                sess.last_active_at = now
                await db.commit()

    org_rows = (
        await db.execute(select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == user.id))
    ).scalars().all()

    return ActorContext(
        actor_type="user",
        user=user,
        organisation_ids=list(org_rows),
        scopes=["*"],
        session_jti=session_jti if isinstance(session_jti, str) else None,
    )


async def require_admin(actor: ActorContext = Depends(get_current_actor)) -> ActorContext:
    """Enforce platform_admin role on backend routes."""
    if not actor.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform Administrator privileges are required for this operation.",
        )
    return actor


def require_scope(scope: str):
    """Enforce scoped permission for machine credentials while allowing authorised human users."""

    async def _check(actor: ActorContext = Depends(get_current_actor)) -> ActorContext:
        if actor.actor_type == "agent" and scope not in actor.scopes and "*" not in actor.scopes:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Agent credential lacks required scope: {scope}",
            )
        return actor

    return _check
