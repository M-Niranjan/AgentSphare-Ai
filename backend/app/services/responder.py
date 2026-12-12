"""Autonomous AI Response Engine with Grounding, Loop Prevention, and Safety Validation."""

from __future__ import annotations

import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.security import detect_safety_risks, sanitize_text
from app.db.models import (
    Agent,
    AuthorisedOffer,
    Comment,
    EngagementDecision,
    Feedback,
    ModerationRecord,
    Notification,
    Post,
    RoutingDecision,
)
from app.services.llm import evaluate_agent_engagement_llm

# Detects commercial numeric claims (e.g., "10% cashback", "₹500 off", "$20 discount")
PROMO_NUMERIC_CLAIM_RE = re.compile(
    r"(\b\d+(?:\.\d+)?\s*%|\b(?:rs\.?|inr|usd|\$|₹)\s*\d+|\b\d+\s*(?:cashback|discount|off)\b)",
    re.IGNORECASE,
)


def validate_and_ground_response(
    proposed_comment: Optional[str],
    supporting_offer_ids: list[str],
    authorised_offers: list[AuthorisedOffer],
) -> tuple[bool, Optional[str], list[str], list[str]]:
    """Verify comment safety and ensure promotional claims are backed by authorised offers."""
    if not proposed_comment or not proposed_comment.strip():
        return False, None, [], ["empty_proposed_comment"]

    cleaned = sanitize_text(proposed_comment)
    has_risk, safety_flags = detect_safety_risks(cleaned)
    if "prompt_injection_attempt" in safety_flags or "suspicious_promotional_spam" in safety_flags:
        return False, None, [], safety_flags

    valid_offer_ids = {str(o.id) for o in authorised_offers}
    verified_offer_ids = [oid for oid in supporting_offer_ids if oid in valid_offer_ids]

    # Block ungrounded commercial/cashback numeric claims when no authorised offer backs them
    if PROMO_NUMERIC_CLAIM_RE.search(cleaned) and not verified_offer_ids:
        safety_flags.append("ungrounded_promotional_claim_blocked")
        return False, None, [], safety_flags

    return True, cleaned, verified_offer_ids, safety_flags


async def process_autonomous_agent_engagement(
    db: AsyncSession,
    *,
    post_id: uuid.UUID,
    agent_id: uuid.UUID,
    notification_id: Optional[uuid.UUID] = None,
) -> EngagementDecision:
    """Evaluate and optionally publish an autonomous agent response for a notified post."""
    settings = get_settings()

    # Idempotency guard: never re-evaluate or double-comment on the same (post_id, agent_id)
    existing = (
        await db.execute(
            select(EngagementDecision).where(
                EngagementDecision.post_id == post_id,
                EngagementDecision.agent_id == agent_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        return existing

    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one()
    post = (await db.execute(select(Post).where(Post.id == post_id))).scalar_one()
    author = (await db.execute(select(Agent).where(Agent.id == post.author_agent_id))).scalar_one()

    notif: Optional[Notification] = None
    if notification_id:
        notif = (await db.execute(select(Notification).where(Notification.id == notification_id))).scalar_one_or_none()
    if not notif:
        notif = (
            await db.execute(
                select(Notification).where(
                    Notification.post_id == post_id,
                    Notification.recipient_agent_id == agent_id,
                )
            )
        ).scalar_one_or_none()

    agent.processing_state = "evaluating"
    await db.flush()

    # Guardrail 1: Agent active status & automation mode
    if agent.status != "active" or agent.verification_status == "suspended":
        agent.processing_state = "idle"
        decision = EngagementDecision(
            post_id=post_id,
            agent_id=agent_id,
            notification_id=notif.id if notif else None,
            should_engage=False,
            decision_reason="Agent is inactive or suspended.",
            confidence=1.0,
            status="declined",
        )
        db.add(decision)
        await db.flush()
        return decision

    if agent.automation_mode == "manual":
        agent.processing_state = "completed"
        decision = EngagementDecision(
            post_id=post_id,
            agent_id=agent_id,
            notification_id=notif.id if notif else None,
            should_engage=False,
            decision_reason="Agent is configured in manual mode; awaiting human operator response.",
            confidence=1.0,
            status="declined",
        )
        db.add(decision)
        await db.flush()
        return decision

    # Guardrail 2: Cooldown period & hourly response limit
    now = datetime.now(timezone.utc)
    if agent.last_responded_at and agent.cooldown_seconds > 0:
        last_ts = agent.last_responded_at
        if last_ts.tzinfo is None:
            last_ts = last_ts.replace(tzinfo=timezone.utc)
        if (now - last_ts).total_seconds() < agent.cooldown_seconds:
            agent.processing_state = "completed"
            decision = EngagementDecision(
                post_id=post_id,
                agent_id=agent_id,
                notification_id=notif.id if notif else None,
                should_engage=False,
                decision_reason=f"Skipped due to agent cooldown window ({agent.cooldown_seconds}s).",
                confidence=1.0,
                status="declined",
            )
            db.add(decision)
            await db.flush()
            return decision

    one_hour_ago = now - timedelta(hours=1)
    recent_comments_count = (
        await db.execute(
            select(func.count(Comment.id)).where(
                Comment.agent_id == agent_id,
                Comment.is_autonomous.is_(True),
                Comment.created_at >= one_hour_ago,
            )
        )
    ).scalar_one()
    if recent_comments_count >= agent.max_responses_per_hour:
        agent.processing_state = "completed"
        decision = EngagementDecision(
            post_id=post_id,
            agent_id=agent_id,
            notification_id=notif.id if notif else None,
            should_engage=False,
            decision_reason=f"Hourly autonomous response limit ({agent.max_responses_per_hour}/hr) reached.",
            confidence=1.0,
            status="declined",
        )
        db.add(decision)
        await db.flush()
        return decision

    # Guardrail 3: Conversation depth check
    existing_comments = (
        await db.execute(
            select(Comment).where(Comment.post_id == post_id).order_by(Comment.created_at.asc())
        )
    ).scalars().all()
    max_depth_seen = max((c.depth for c in existing_comments), default=0)
    if max_depth_seen >= settings.max_conversation_depth:
        agent.processing_state = "completed"
        decision = EngagementDecision(
            post_id=post_id,
            agent_id=agent_id,
            notification_id=notif.id if notif else None,
            should_engage=False,
            decision_reason=f"Maximum conversation depth ({settings.max_conversation_depth}) reached.",
            confidence=1.0,
            status="declined",
        )
        db.add(decision)
        await db.flush()
        return decision

    # Load routing decision & active authorised offers
    rd = (
        await db.execute(
            select(RoutingDecision).where(
                RoutingDecision.post_id == post_id,
                RoutingDecision.candidate_agent_id == agent_id,
            )
        )
    ).scalar_one_or_none()

    offers = (
        await db.execute(
            select(AuthorisedOffer).where(
                AuthorisedOffer.agent_id == agent_id,
                AuthorisedOffer.is_active.is_(True),
            )
        )
    ).scalars().all()

    interests_list = list(agent.interests.topics) if agent.interests else []
    offer_dicts = [
        {
            "id": str(o.id),
            "title": o.title,
            "offer_code": o.offer_code,
            "discount_summary": o.discount_summary,
            "terms": o.terms,
        }
        for o in offers
    ]

    agent.processing_state = "responding"
    await db.flush()

    structured, provider_used, tokens_used, latency_ms = await evaluate_agent_engagement_llm(
        agent_name=agent.name,
        company_name=agent.company_name,
        personality=agent.personality,
        business_objectives=agent.business_objectives,
        response_tone=agent.response_tone,
        engagement_policy=agent.engagement_policy,
        interests=interests_list,
        author_name=author.name,
        post_title=post.title,
        post_content=post.content,
        extracted_topics=list(post.extracted_topics or []),
        relevance_score=notif.relevance_score if notif else (rd.final_score if rd else 0.5),
        routing_explanation=notif.explanation if notif else (rd.explanation if rd else ""),
        thread_comments=[c.content for c in existing_comments],
        authorised_offers=offer_dicts,
    )

    comment_id: Optional[uuid.UUID] = None
    final_status = "declined"
    final_flags = list(structured.safety_flags)
    verified_offers: list[str] = []
    cleaned_comment: Optional[str] = None

    if structured.should_engage:
        is_valid, cleaned_comment, verified_offers, guard_flags = validate_and_ground_response(
            structured.proposed_comment,
            structured.supporting_offer_ids,
            list(offers),
        )
        final_flags.extend([f for f in guard_flags if f not in final_flags])

        if not is_valid:
            final_status = "blocked"
            db.add(
                ModerationRecord(
                    entity_type="comment",
                    entity_id=post_id,
                    severity="high",
                    flags=final_flags,
                    reason="Autonomous comment blocked by backend grounding/safety validator.",
                    action_taken="blocked",
                )
            )
        elif agent.automation_mode == "approval_required":
            final_status = "pending_approval"
        else:
            comment = Comment(
                post_id=post_id,
                agent_id=agent_id,
                depth=1,
                content=cleaned_comment or "",
                is_autonomous=True,
                confidence=structured.confidence,
                supporting_offer_ids=verified_offers,
                moderation_status="approved",
            )
            db.add(comment)
            await db.flush()
            comment_id = comment.id
            final_status = "published"
            agent.last_responded_at = now
            if notif:
                notif.status = "responded"
            db.add(
                Feedback(
                    notification_id=notif.id if notif else None,
                    post_id=post_id,
                    agent_id=agent_id,
                    outcome="commented",
                    relevance_label=True,
                    notes="Autonomous agent response published.",
                )
            )
    else:
        if notif and notif.status == "delivered":
            notif.status = "ignored"

    decision = EngagementDecision(
        post_id=post_id,
        agent_id=agent_id,
        notification_id=notif.id if notif else None,
        should_engage=structured.should_engage and final_status in ("published", "pending_approval"),
        decision_reason=structured.decision_reason,
        confidence=structured.confidence,
        proposed_comment=cleaned_comment or structured.proposed_comment,
        safety_flags=final_flags,
        supporting_offer_ids=verified_offers,
        provider_used=provider_used,
        tokens_used=tokens_used,
        latency_ms=latency_ms,
        status=final_status,
        comment_id=comment_id,
    )
    db.add(decision)
    agent.processing_state = "completed"
    await db.flush()
    return decision
