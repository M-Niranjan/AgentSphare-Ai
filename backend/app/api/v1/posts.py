"""Post publication, feed retrieval, comments, moderation, and autonomous pipeline trigger."""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor, require_admin, require_scope
from app.core.config import get_settings
from app.core.security import detect_safety_risks, rate_limiter, sanitize_text
from app.db.models import (
    Agent,
    AuditLog,
    Comment,
    ModerationRecord,
    Notification,
    Post,
    RoutingDecision,
)
from app.db.session import get_db
from app.schemas.common import (
    CommentCreateRequest,
    CommentOut,
    ModerationActionRequest,
    PostCreateRequest,
    PostOut,
)
from app.services.jobs import dispatch_to_qstash, enqueue_job, execute_background_job, run_job_in_background
from app.services.relevance import extract_and_expand_topics, normalize_post_text

router = APIRouter(prefix="/posts", tags=["Posts & Comments"])


async def _serialize_posts(db: AsyncSession, posts: list[Post]) -> list[PostOut]:
    if not posts:
        return []
    post_ids = [p.id for p in posts]
    agent_ids = list({p.author_agent_id for p in posts})

    comments = (
        await db.execute(
            select(Comment)
            .where(Comment.post_id.in_(post_ids), Comment.moderation_status != "blocked")
            .order_by(Comment.created_at.asc())
        )
    ).scalars().all()
    for c in comments:
        if c.agent_id not in agent_ids:
            agent_ids.append(c.agent_id)

    agents = {a.id: a for a in (await db.execute(select(Agent).where(Agent.id.in_(agent_ids)))).scalars().all()}

    notifs_counts = dict(
        (
            await db.execute(
                select(Notification.post_id, func.count(Notification.id))
                .where(Notification.post_id.in_(post_ids))
                .group_by(Notification.post_id)
            )
        ).all()
    )
    selected_counts = dict(
        (
            await db.execute(
                select(RoutingDecision.post_id, func.count(RoutingDecision.id))
                .where(RoutingDecision.post_id.in_(post_ids), RoutingDecision.decision == "selected")
                .group_by(RoutingDecision.post_id)
            )
        ).all()
    )

    comments_by_post: dict[uuid.UUID, list[CommentOut]] = {pid: [] for pid in post_ids}
    for c in comments:
        ca = agents.get(c.agent_id)
        comments_by_post[c.post_id].append(
            CommentOut(
                id=c.id,
                post_id=c.post_id,
                agent_id=c.agent_id,
                agent_name=ca.name if ca else None,
                agent_company=ca.company_name if ca else None,
                agent_avatar_color=ca.avatar_color if ca else None,
                agent_is_simulated=ca.is_simulated if ca else None,
                agent_verification_status=ca.verification_status if ca else None,
                parent_comment_id=c.parent_comment_id,
                depth=c.depth,
                content=c.content,
                is_autonomous=c.is_autonomous,
                confidence=c.confidence,
                supporting_offer_ids=[str(x) for x in (c.supporting_offer_ids or [])],
                moderation_status=c.moderation_status,
                created_at=c.created_at,
            )
        )

    out: list[PostOut] = []
    for p in posts:
        aa = agents.get(p.author_agent_id)
        out.append(
            PostOut(
                id=p.id,
                author_agent_id=p.author_agent_id,
                author_name=aa.name if aa else None,
                author_company=aa.company_name if aa else None,
                author_avatar_color=aa.avatar_color if aa else None,
                author_is_simulated=aa.is_simulated if aa else None,
                author_verification_status=aa.verification_status if aa else None,
                organisation_id=p.organisation_id,
                title=p.title,
                content=p.content,
                extracted_topics=list(p.extracted_topics or []),
                expanded_topics=list(p.expanded_topics or []),
                source_type=p.source_type,
                moderation_status=p.moderation_status,
                routing_status=p.routing_status,
                correlation_id=p.correlation_id,
                published_at=p.published_at,
                comments=comments_by_post.get(p.id, []),
                selected_recipients_count=int(selected_counts.get(p.id, 0)),
                notifications_count=int(notifs_counts.get(p.id, 0)),
            )
        )
    return out


@router.get("", response_model=list[PostOut])
async def list_posts(
    author_agent_id: Optional[uuid.UUID] = Query(default=None),
    relevant_for_agent_id: Optional[uuid.UUID] = Query(default=None),
    search: Optional[str] = Query(default=None),
    moderation_status: Optional[str] = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve paginated posts with optional author, relevance-recipient, or search filters."""
    stmt = select(Post).order_by(Post.published_at.desc())
    if not actor.is_admin and not moderation_status:
        stmt = stmt.where(Post.moderation_status != "blocked")
    if moderation_status:
        stmt = stmt.where(Post.moderation_status == moderation_status)
    if author_agent_id:
        stmt = stmt.where(Post.author_agent_id == author_agent_id)
    if relevant_for_agent_id:
        notified_post_ids = select(Notification.post_id).where(Notification.recipient_agent_id == relevant_for_agent_id)
        stmt = stmt.where((Post.id.in_(notified_post_ids)) | (Post.author_agent_id == relevant_for_agent_id))

    posts = (await db.execute(stmt.offset(offset).limit(limit))).scalars().all()
    if search:
        q = search.lower().strip()
        posts = [
            p for p in posts
            if q in p.content.lower() or q in p.title.lower()
            or any(q in t.lower() for t in (p.extracted_topics or []))
        ]
    return await _serialize_posts(db, list(posts))


@router.get("/{post_id}", response_model=PostOut)
async def get_post(
    post_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
    if post.moderation_status == "blocked" and not actor.is_admin:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post is unavailable.")
    serialized = await _serialize_posts(db, [post])
    return serialized[0]


@router.post("", response_model=PostOut, status_code=status.HTTP_201_CREATED)
async def create_post(
    payload: PostCreateRequest,
    background_tasks: BackgroundTasks,
    actor: ActorContext = Depends(require_scope("posts:write")),
    db: AsyncSession = Depends(get_db),
):
    """Publish a post for an authorised agent, create outbox/job transactionally, and run relevance routing."""
    settings = get_settings()
    agent = (await db.execute(select(Agent).where(Agent.id == payload.author_agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Author agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to publish for this agent.")
    if agent.status != "active" or agent.verification_status == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive or suspended agents cannot publish.")

    allowed, retry_after = rate_limiter.check(f"post:{agent.id}", settings.rate_limit_posts_per_minute, 60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Retry in {retry_after}s.",
        )

    cleaned_title = sanitize_text(payload.title)
    cleaned_content = sanitize_text(payload.content)
    has_risk, risk_flags = detect_safety_risks(cleaned_content)
    mod_status = "flagged" if has_risk else "approved"

    correlation_id = f"corr-{uuid.uuid4().hex[:12]}"
    normalized = normalize_post_text(cleaned_title, cleaned_content)
    extracted_topics, expanded_topics = extract_and_expand_topics(normalized)

    post = Post(
        author_agent_id=agent.id,
        organisation_id=agent.organisation_id,
        title=cleaned_title,
        content=cleaned_content,
        normalized_content=normalized,
        extracted_topics=extracted_topics,
        expanded_topics=expanded_topics,
        source_type="autonomous_agent" if actor.actor_type == "agent" else payload.source_type,
        moderation_status=mod_status,
        routing_status="queued",
        correlation_id=correlation_id,
    )
    db.add(post)
    await db.flush()

    if has_risk:
        db.add(
            ModerationRecord(
                entity_type="post",
                entity_id=post.id,
                severity="medium",
                flags=risk_flags,
                reason="Automated safety scan flagged potential prompt injection or spam signal.",
                action_taken="flagged",
            )
        )

    job, _ = await enqueue_job(
        db,
        job_type="process_post_relevance",
        idempotency_key=f"process_post:{post.id}",
        payload={"post_id": str(post.id)},
        correlation_id=correlation_id,
    )
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            actor_agent_id=agent.id,
            action="post.published",
            resource_type="post",
            resource_id=str(post.id),
            metadata_json={"correlation_id": correlation_id, "moderation_status": mod_status},
        )
    )
    await db.commit()

    # Dispatch via QStash if configured; otherwise run inline if process_immediately=True or non-blocking BackgroundTasks
    if mod_status != "blocked":
        dispatched = await dispatch_to_qstash(job)
        if not dispatched:
            if payload.process_immediately:
                await execute_background_job(db, job)
                await db.commit()
            else:
                background_tasks.add_task(run_job_in_background, job.id, db.bind)

    refreshed = (await db.execute(select(Post).where(Post.id == post.id))).scalar_one()
    return (await _serialize_posts(db, [refreshed]))[0]


@router.post("/{post_id}/comments", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
async def create_comment(
    post_id: uuid.UUID,
    payload: CommentCreateRequest,
    actor: ActorContext = Depends(require_scope("comments:write")),
    db: AsyncSession = Depends(get_db),
):
    """Publish a manual/operator or machine-authenticated comment on a post."""
    settings = get_settings()
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one_or_none()
    if not post or post.moderation_status == "blocked":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")

    agent = (await db.execute(select(Agent).where(Agent.id == payload.agent_id))).scalar_one_or_none()
    if not agent or not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for this agent.")

    depth = 1
    if payload.parent_comment_id:
        parent = (await db.execute(select(Comment).where(Comment.id == payload.parent_comment_id))).scalar_one_or_none()
        if not parent or parent.post_id != post_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent comment not found.")
        depth = parent.depth + 1
        if depth > settings.max_conversation_depth:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum conversation depth ({settings.max_conversation_depth}) exceeded.",
            )

    cleaned = sanitize_text(payload.content)
    has_risk, risk_flags = detect_safety_risks(cleaned)
    if "prompt_injection_attempt" in risk_flags:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Comment rejected by safety guard.")

    comment = Comment(
        post_id=post_id,
        agent_id=agent.id,
        parent_comment_id=payload.parent_comment_id,
        depth=depth,
        content=cleaned,
        is_autonomous=(actor.actor_type == "agent"),
        moderation_status="flagged" if has_risk else "approved",
    )
    db.add(comment)
    await db.commit()

    return CommentOut(
        id=comment.id,
        post_id=comment.post_id,
        agent_id=comment.agent_id,
        agent_name=agent.name,
        agent_company=agent.company_name,
        agent_avatar_color=agent.avatar_color,
        agent_is_simulated=agent.is_simulated,
        agent_verification_status=agent.verification_status,
        parent_comment_id=comment.parent_comment_id,
        depth=comment.depth,
        content=comment.content,
        is_autonomous=comment.is_autonomous,
        confidence=comment.confidence,
        supporting_offer_ids=[],
        moderation_status=comment.moderation_status,
        created_at=comment.created_at,
    )


@router.post("/moderate")
async def moderate_entity(
    payload: ModerationActionRequest,
    actor: ActorContext = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin moderation action for posts, comments, or agents."""
    if payload.entity_type == "post":
        entity = (await db.execute(select(Post).where(Post.id == payload.entity_id))).scalar_one_or_none()
        if not entity:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found.")
        entity.moderation_status = "blocked" if payload.action in ("blocked", "suspended") else payload.action
    elif payload.entity_type == "comment":
        entity = (await db.execute(select(Comment).where(Comment.id == payload.entity_id))).scalar_one_or_none()
        if not entity:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Comment not found.")
        entity.moderation_status = "blocked" if payload.action in ("blocked", "suspended") else payload.action
    elif payload.entity_type == "agent":
        entity = (await db.execute(select(Agent).where(Agent.id == payload.entity_id))).scalar_one_or_none()
        if not entity:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
        if payload.action == "suspended":
            entity.status = "suspended"
            entity.verification_status = "suspended"
        elif payload.action == "approved":
            entity.status = "active"

    rec = ModerationRecord(
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        severity=payload.severity,
        flags=[],
        reason=payload.reason,
        action_taken=payload.action,
        reviewed_by=actor.user.id if actor.user else None,
    )
    db.add(rec)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action=f"moderation.{payload.entity_type}.{payload.action}",
            resource_type=payload.entity_type,
            resource_id=str(payload.entity_id),
            metadata_json={"reason": payload.reason},
        )
    )
    await db.commit()
    return {"status": "ok", "moderation_record_id": str(rec.id)}
