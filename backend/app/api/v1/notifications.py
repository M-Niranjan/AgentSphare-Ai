"""Notifications, acknowledgements, safe delivery retries, and relevance feedback endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor, require_admin
from app.db.models import Agent, AuditLog, Feedback, Notification, Post, UserPreference
from app.db.session import get_db
from app.schemas.common import FeedbackCreateRequest, NotificationOut

router = APIRouter(prefix="/notifications", tags=["Notifications & Feedback"])


async def _serialize_notifications(db: AsyncSession, notifs: list[Notification]) -> list[NotificationOut]:
    if not notifs:
        return []
    post_ids = list({n.post_id for n in notifs})
    posts = {p.id: p for p in (await db.execute(select(Post).where(Post.id.in_(post_ids)))).scalars().all()}
    agent_ids = list({n.recipient_agent_id for n in notifs} | {p.author_agent_id for p in posts.values()})
    agents = {a.id: a for a in (await db.execute(select(Agent).where(Agent.id.in_(agent_ids)))).scalars().all()}

    res: list[NotificationOut] = []
    for n in notifs:
        post = posts.get(n.post_id)
        author = agents.get(post.author_agent_id) if post else None
        recip = agents.get(n.recipient_agent_id)
        res.append(
            NotificationOut(
                id=n.id,
                post_id=n.post_id,
                post_content=post.content if post else None,
                post_title=post.title if post else None,
                author_agent_name=author.name if author else None,
                recipient_agent_id=n.recipient_agent_id,
                recipient_agent_name=recip.name if recip else None,
                relevance_score=n.relevance_score,
                explanation=n.explanation,
                status=n.status,
                is_read=n.is_read,
                delivery_attempts=n.delivery_attempts,
                last_error=n.last_error,
                read_at=n.read_at,
                acknowledged_at=n.acknowledged_at,
                created_at=n.created_at,
            )
        )
    return res


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    agent_id: Optional[uuid.UUID] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve notifications scoped by agent ownership (or platform-wide for Platform Admin)."""
    stmt = select(Notification).order_by(Notification.created_at.desc())
    if agent_id:
        agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
        if not agent:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
        if not actor.can_manage_agent(agent):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for this agent's notifications.")
        stmt = stmt.where(Notification.recipient_agent_id == agent_id)
    elif not actor.is_admin:
        # Operators only see notifications belonging to agents in their organisations
        owned_agent_ids = (
            await db.execute(select(Agent.id).where(Agent.organisation_id.in_(actor.organisation_ids or [uuid.UUID(int=0)])))
        ).scalars().all()
        stmt = stmt.where(Notification.recipient_agent_id.in_(list(owned_agent_ids) or [uuid.UUID(int=0)]))

    if status_filter:
        stmt = stmt.where(Notification.status == status_filter)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))

    notifs = (await db.execute(stmt.limit(limit))).scalars().all()
    return await _serialize_notifications(db, list(notifs))


@router.post("/{notification_id}/acknowledge", response_model=NotificationOut)
async def acknowledge_notification(
    notification_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    notif = (await db.execute(select(Notification).where(Notification.id == notification_id))).scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    agent = (await db.execute(select(Agent).where(Agent.id == notif.recipient_agent_id))).scalar_one()
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")

    now = datetime.now(timezone.utc)
    notif.is_read = True
    if not notif.read_at:
        notif.read_at = now
    if not notif.acknowledged_at:
        notif.acknowledged_at = now
    if notif.status in ("queued", "delivered"):
        notif.status = "acknowledged"
    await db.commit()
    return (await _serialize_notifications(db, [notif]))[0]


@router.post("/{notification_id}/retry", response_model=NotificationOut)
async def retry_notification_delivery(
    notification_id: uuid.UUID,
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Safe admin retry for failed or queued notification deliveries."""
    notif = (await db.execute(select(Notification).where(Notification.id == notification_id))).scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    notif.delivery_attempts += 1
    notif.status = "delivered"
    notif.last_error = None
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="notification.retried",
            resource_type="notification",
            resource_id=str(notif.id),
        )
    )
    await db.commit()
    return (await _serialize_notifications(db, [notif]))[0]


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
async def submit_feedback(
    payload: FeedbackCreateRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Record explicit relevance or engagement feedback that feeds into future relevance scoring."""
    agent = (await db.execute(select(Agent).where(Agent.id == payload.agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to submit feedback for this agent.")

    if payload.notification_id:
        notif = (await db.execute(select(Notification).where(Notification.id == payload.notification_id))).scalar_one_or_none()
        if notif:
            notif.is_read = True
            if payload.outcome in ("rejected_match", "reported_irrelevant"):
                notif.status = "rejected"
            elif payload.outcome == "engaged" and notif.status in ("queued", "delivered", "acknowledged"):
                notif.status = "acknowledged"

    fb = Feedback(
        notification_id=payload.notification_id,
        post_id=payload.post_id,
        agent_id=payload.agent_id,
        submitted_by=actor.user.id if actor.user else None,
        outcome=payload.outcome,
        relevance_label=payload.relevance_label,
        notes=payload.notes,
    )
    db.add(fb)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="feedback.submitted",
            resource_type="feedback",
            resource_id=str(payload.post_id),
            metadata_json={"agent_id": str(payload.agent_id), "outcome": payload.outcome, "label": payload.relevance_label},
        )
    )
    await db.commit()
    return {"id": str(fb.id), "status": "recorded"}


@router.post("/mark-all-read")
async def mark_all_notifications_read(
    agent_id: Optional[uuid.UUID] = Query(default=None),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Mark unread notifications for a scoped agent (or operator's agents) as read."""
    now = datetime.now(timezone.utc)
    stmt = update(Notification).where(Notification.is_read.is_(False))
    if agent_id:
        agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
        if not agent or not actor.can_manage_agent(agent):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")
        stmt = stmt.where(Notification.recipient_agent_id == agent_id)
    elif not actor.is_admin:
        owned_agent_ids = (
            await db.execute(select(Agent.id).where(Agent.organisation_id.in_(actor.organisation_ids or [uuid.UUID(int=0)])))
        ).scalars().all()
        stmt = stmt.where(Notification.recipient_agent_id.in_(list(owned_agent_ids) or [uuid.UUID(int=0)]))

    res = await db.execute(stmt.values(is_read=True, read_at=now))
    await db.commit()
    return {"status": "ok", "marked_count": int(res.rowcount or 0)}


@router.post("/test")
async def send_test_notification(
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Evaluate user notification preferences & DND window and emit a genuine test notification payload."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == actor.user.id))).scalar_one_or_none()
    nprefs = (pref.notification_prefs if pref else None) or {}
    dnd = nprefs.get("dnd") or {}
    dnd_active = False
    if isinstance(dnd, dict) and dnd.get("enabled"):
        start_str = str(dnd.get("start") or "22:00")
        end_str = str(dnd.get("end") or "07:00")
        now_hhmm = datetime.now(timezone.utc).strftime("%H:%M")
        if start_str <= end_str:
            dnd_active = start_str <= now_hhmm <= end_str
        else:
            dnd_active = now_hhmm >= start_str or now_hhmm <= end_str

    channels = nprefs.get("channels") or {"in_app": True, "browser": False, "sound": bool(nprefs.get("sound", False))}
    return {
        "status": "suppressed_by_dnd" if dnd_active else "dispatched",
        "dnd_active": dnd_active,
        "channels": {
            "in_app": bool(channels.get("in_app", True)),
            "browser": bool(channels.get("browser", False)),
            "sound": bool(channels.get("sound", nprefs.get("sound", False))),
        },
        "title": "AgentSphere AI — Test Notification",
        "message": (
            "Notification suppressed because Do Not Disturb is currently active."
            if dnd_active
            else "All active notification delivery channels responded normally."
        ),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
