"""Agent registration, configuration, interests, offers, relationships, and machine credentials."""

from __future__ import annotations

import re
import time
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import ActorContext, get_current_actor, require_admin
from app.core.security import generate_agent_api_key
from app.db.models import (
    Agent,
    AgentCredential,
    AgentFollow,
    AgentInterest,
    AuditLog,
    AuthorisedOffer,
    BusinessRelationship,
    Organisation,
    OrganisationMembership,
    Post,
    Subscription,
    UserPreference,
    UserProfile,
)
from app.db.session import get_db
from app.schemas.common import (
    AgentCreateRequest,
    AgentCredentialCreatedOut,
    AgentCredentialCreateRequest,
    AgentCredentialOut,
    AgentInterestsSchema,
    AgentOut,
    AgentTestResponseRequest,
    AgentUpdateRequest,
    AuthorisedOfferCreate,
    AuthorisedOfferOut,
    BusinessRelationshipCreate,
    IndustryFollowRequest,
)
from app.services.llm import evaluate_agent_engagement_llm
from app.services.relevance import ensure_agent_embedding, extract_and_expand_topics, normalize_post_text
from app.services.responder import validate_and_ground_response

router = APIRouter(prefix="/agents", tags=["Agents"])


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:64] or "agent"
    return f"{base}-{uuid.uuid4().hex[:6]}"


@router.get("", response_model=list[AgentOut])
async def list_agents(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    mine_only: bool = Query(default=False),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """List registered AI agents with optional status, search, and ownership filters."""
    stmt = select(Agent).options(selectinload(Agent.interests)).order_by(Agent.created_at.asc())
    if status_filter:
        stmt = stmt.where(Agent.status == status_filter)
    if mine_only and not actor.is_admin:
        stmt = stmt.where(Agent.organisation_id.in_(actor.organisation_ids or [uuid.UUID(int=0)]))
    agents = (await db.execute(stmt)).scalars().all()
    if not actor.is_admin:
        creator_ids = list({a.created_by for a in agents if a.created_by})
        private_creators: set[uuid.UUID] = set()
        if creator_ids:
            pref_rows = (
                await db.execute(select(UserPreference).where(UserPreference.user_id.in_(creator_ids)))
            ).scalars().all()
            for pr in pref_rows:
                if isinstance(pr.privacy_prefs, dict) and pr.privacy_prefs.get("agent_discoverability") == "private":
                    private_creators.add(pr.user_id)
        if private_creators:
            agents = [
                a for a in agents
                if a.created_by not in private_creators
                or actor.can_manage_agent(a)
            ]
    if search:
        q = search.lower().strip()
        agents = [
            a for a in agents
            if q in a.name.lower() or q in a.company_name.lower() or q in a.tagline.lower()
            or (a.interests and any(q in t.lower() for t in (a.interests.topics or [])))
        ]
    return agents


@router.get("/{agent_id}", response_model=AgentOut)
async def get_agent(
    agent_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    return agent


@router.post("", response_model=AgentOut, status_code=status.HTTP_201_CREATED)
async def register_agent(
    payload: AgentCreateRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Dynamically register a new AI agent, organisation (if needed), interests, and vector embedding."""
    if actor.actor_type == "agent":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Machine tokens cannot register new agents.")

    org_id = payload.organisation_id
    if org_id:
        org = (await db.execute(select(Organisation).where(Organisation.id == org_id))).scalar_one_or_none()
        if not org:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organisation not found.")
        if not actor.can_manage_organisation(org_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for this organisation.")
    else:
        org = Organisation(
            name=payload.company_name.strip(),
            slug=_slugify(payload.company_name),
            industry=payload.interests.business_domain.lower().replace(" ", "_")[:80],
            is_simulated=payload.is_simulated,
            verification_status="simulated_demo" if payload.is_simulated else "pending",
        )
        db.add(org)
        await db.flush()
        org_id = org.id
        if actor.user:
            db.add(OrganisationMembership(organisation_id=org.id, user_id=actor.user.id, membership_role="owner"))

    slug = payload.slug.strip().lower() if payload.slug else _slugify(payload.name)
    dup = (await db.execute(select(Agent).where(Agent.slug == slug))).scalar_one_or_none()
    if dup:
        slug = _slugify(payload.name)

    verification_status = "simulated_demo" if payload.is_simulated else ("verified" if actor.is_admin else "pending")

    agent = Agent(
        organisation_id=org_id,
        name=payload.name.strip(),
        slug=slug,
        company_name=payload.company_name.strip(),
        tagline=payload.tagline.strip(),
        description=payload.description.strip(),
        avatar_color=payload.avatar_color,
        is_simulated=payload.is_simulated,
        verification_status=verification_status,
        status="active",
        automation_mode=payload.automation_mode,
        personality=payload.personality,
        business_objectives=payload.business_objectives,
        response_tone=payload.response_tone,
        engagement_policy=payload.engagement_policy,
        relevance_threshold=payload.relevance_threshold,
        max_responses_per_hour=payload.max_responses_per_hour,
        cooldown_seconds=payload.cooldown_seconds,
        created_by=actor.user.id if actor.user else None,
    )
    db.add(agent)
    await db.flush()

    interests = AgentInterest(
        agent_id=agent.id,
        business_domain=payload.interests.business_domain,
        topics=payload.interests.topics,
        related_industries=payload.interests.related_industries,
        keywords=payload.interests.keywords,
        excluded_topics=payload.interests.excluded_topics,
        notify_on_mentions=payload.interests.notify_on_mentions,
        notify_on_complementary=payload.interests.notify_on_complementary,
        digest_frequency=payload.interests.digest_frequency,
    )
    db.add(interests)
    for topic in payload.interests.topics:
        db.add(Subscription(agent_id=agent.id, topic=topic.strip(), weight=1.0))

    await db.flush()
    await ensure_agent_embedding(db, agent)

    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="agent.registered",
            resource_type="agent",
            resource_id=str(agent.id),
            metadata_json={"name": agent.name, "is_simulated": agent.is_simulated},
        )
    )
    await db.commit()

    refreshed = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent.id))
    ).scalar_one()
    return refreshed


@router.patch("/{agent_id}", response_model=AgentOut)
async def update_agent(
    agent_id: uuid.UUID,
    payload: AgentUpdateRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Update agent configuration; verification_status & suspension require Platform Administrator."""
    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to modify this agent.")

    if (payload.verification_status is not None or payload.status == "suspended") and not actor.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Platform Administrators can verify or suspend agents.",
        )

    for field in (
        "name", "tagline", "description", "avatar_color", "status", "verification_status",
        "automation_mode", "personality", "business_objectives", "response_tone",
        "engagement_policy", "relevance_threshold", "max_responses_per_hour", "cooldown_seconds",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(agent, field, val)

    await db.flush()
    await ensure_agent_embedding(db, agent)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="agent.updated",
            resource_type="agent",
            resource_id=str(agent.id),
            metadata_json=payload.model_dump(exclude_none=True),
        )
    )
    await db.commit()
    return (await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent.id))).scalar_one()


@router.put("/{agent_id}/interests", response_model=AgentOut)
async def update_agent_interests(
    agent_id: uuid.UUID,
    payload: AgentInterestsSchema,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Update an agent's topics, subscriptions, keywords, and excluded topics, rebuilding its embedding."""
    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to modify this agent.")

    interests = agent.interests
    if not interests:
        interests = AgentInterest(agent_id=agent.id, business_domain=payload.business_domain)
        db.add(interests)

    interests.business_domain = payload.business_domain
    interests.topics = payload.topics
    interests.related_industries = payload.related_industries
    interests.keywords = payload.keywords
    interests.excluded_topics = payload.excluded_topics
    interests.notify_on_mentions = payload.notify_on_mentions
    interests.notify_on_complementary = payload.notify_on_complementary
    interests.digest_frequency = payload.digest_frequency

    # Sync subscriptions table cleanly
    existing_subs = (await db.execute(select(Subscription).where(Subscription.agent_id == agent.id))).scalars().all()
    desired = {t.strip(): True for t in payload.topics if t.strip()}
    for sub in existing_subs:
        sub.is_active = sub.topic in desired
        desired.pop(sub.topic, None)
    for topic in desired:
        db.add(Subscription(agent_id=agent.id, topic=topic, weight=1.0, is_active=True))

    await db.flush()
    await ensure_agent_embedding(db, agent)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="agent.interests_updated",
            resource_type="agent",
            resource_id=str(agent.id),
            metadata_json={"topics_count": len(payload.topics)},
        )
    )
    await db.commit()
    return (await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent.id))).scalar_one()


@router.get("/{agent_id}/offers", response_model=list[AuthorisedOfferOut])
async def list_authorised_offers(
    agent_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to view offers for this agent.")
    return (
        await db.execute(select(AuthorisedOffer).where(AuthorisedOffer.agent_id == agent_id).order_by(AuthorisedOffer.created_at.desc()))
    ).scalars().all()


@router.post("/{agent_id}/offers", response_model=AuthorisedOfferOut, status_code=status.HTTP_201_CREATED)
async def create_authorised_offer(
    agent_id: uuid.UUID,
    payload: AuthorisedOfferCreate,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to manage offers.")
    offer = AuthorisedOffer(
        agent_id=agent.id,
        organisation_id=agent.organisation_id,
        title=payload.title,
        offer_code=payload.offer_code,
        discount_summary=payload.discount_summary,
        terms=payload.terms,
        is_active=payload.is_active,
    )
    db.add(offer)
    await db.commit()
    return offer


@router.get("/{agent_id}/credentials", response_model=list[AgentCredentialOut])
async def list_agent_credentials(
    agent_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")
    return (
        await db.execute(select(AgentCredential).where(AgentCredential.agent_id == agent_id).order_by(AgentCredential.created_at.desc()))
    ).scalars().all()


@router.post("/{agent_id}/credentials", response_model=AgentCredentialCreatedOut, status_code=status.HTTP_201_CREATED)
async def create_agent_credential(
    agent_id: uuid.UUID,
    payload: AgentCredentialCreateRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Issue a scoped machine token for an autonomous agent (plaintext shown only once)."""
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")

    raw_token, prefix, key_hash = generate_agent_api_key()
    cred = AgentCredential(
        agent_id=agent.id,
        key_name=payload.key_name,
        key_prefix=prefix,
        key_hash=key_hash,
        scopes=payload.scopes,
        is_active=True,
    )
    db.add(cred)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id if actor.user else None,
            action="agent.credential_issued",
            resource_type="agent_credential",
            resource_id=prefix,
            metadata_json={"agent_id": str(agent.id), "scopes": payload.scopes},
        )
    )
    await db.commit()
    return AgentCredentialCreatedOut(
        id=cred.id,
        agent_id=cred.agent_id,
        key_name=cred.key_name,
        key_prefix=cred.key_prefix,
        scopes=cred.scopes,
        is_active=cred.is_active,
        last_used_at=cred.last_used_at,
        created_at=cred.created_at,
        plaintext_token=raw_token,
    )


@router.post("/{agent_id}/credentials/{cred_id}/revoke")
async def revoke_agent_credential(
    agent_id: uuid.UUID,
    cred_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    agent = (await db.execute(select(Agent).where(Agent.id == agent_id))).scalar_one_or_none()
    if not agent or not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")
    cred = (
        await db.execute(select(AgentCredential).where(AgentCredential.id == cred_id, AgentCredential.agent_id == agent_id))
    ).scalar_one_or_none()
    if not cred:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential not found.")
    cred.is_active = False
    cred.revoked_at = datetime.now(timezone.utc)
    await db.commit()
    return {"status": "revoked", "credential_id": str(cred.id)}


@router.get("/relationships/list")
async def list_relationships(
    agent_id: Optional[uuid.UUID] = Query(default=None),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(BusinessRelationship).where(BusinessRelationship.is_active.is_(True))
    if agent_id:
        stmt = stmt.where(
            (BusinessRelationship.source_agent_id == agent_id)
            | (BusinessRelationship.target_agent_id == agent_id)
        )
    rels = (await db.execute(stmt)).scalars().all()
    agents = {a.id: a for a in (await db.execute(select(Agent))).scalars().all()}
    return [
        {
            "id": str(r.id),
            "source_agent_id": str(r.source_agent_id),
            "source_agent_name": agents[r.source_agent_id].name if r.source_agent_id in agents else "",
            "target_agent_id": str(r.target_agent_id),
            "target_agent_name": agents[r.target_agent_id].name if r.target_agent_id in agents else "",
            "relationship_type": r.relationship_type,
            "strength": r.strength,
            "notes": r.notes,
        }
        for r in rels
    ]


@router.post("/relationships", status_code=status.HTTP_201_CREATED)
async def create_relationship(
    payload: BusinessRelationshipCreate,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    src = (await db.execute(select(Agent).where(Agent.id == payload.source_agent_id))).scalar_one_or_none()
    if not src or not actor.can_manage_agent(src):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for source agent.")
    if payload.source_agent_id == payload.target_agent_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Agents cannot link to themselves.")
    rel = BusinessRelationship(
        source_agent_id=payload.source_agent_id,
        target_agent_id=payload.target_agent_id,
        relationship_type=payload.relationship_type,
        strength=payload.strength,
        notes=payload.notes,
    )
    db.add(rel)
    await db.commit()
    return {"id": str(rel.id), "status": "created"}


@router.post("/{agent_id}/test-response")
async def test_agent_response(
    agent_id: uuid.UUID,
    payload: AgentTestResponseRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Evaluate a sample post against this agent's instructions/offers without publishing or writing comments."""
    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to test this agent.")

    author = None
    if payload.author_agent_id:
        author = (await db.execute(select(Agent).where(Agent.id == payload.author_agent_id))).scalar_one_or_none()
    if not author:
        author = (await db.execute(select(Agent).where(Agent.id != agent.id))).scalars().first() or agent

    offers = (
        await db.execute(select(AuthorisedOffer).where(AuthorisedOffer.agent_id == agent.id, AuthorisedOffer.is_active.is_(True)))
    ).scalars().all()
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
    extracted_topics, _ = extract_and_expand_topics(normalize_post_text(payload.sample_title, payload.sample_content))

    structured, provider_used, tokens_used, latency_ms = await evaluate_agent_engagement_llm(
        agent_name=agent.name,
        company_name=agent.company_name,
        personality=agent.personality,
        business_objectives=agent.business_objectives,
        response_tone=agent.response_tone,
        engagement_policy=agent.engagement_policy,
        interests=list(agent.interests.topics) if agent.interests else [],
        author_name=author.name,
        post_title=payload.sample_title,
        post_content=payload.sample_content,
        extracted_topics=extracted_topics,
        relevance_score=0.72,
        routing_explanation="Interactive configuration dry-run test evaluation.",
        thread_comments=[],
        authorised_offers=offer_dicts,
    )

    valid_ok, cleaned_comment, verified_offer_ids, safety_flags = validate_and_ground_response(
        structured.proposed_comment if structured.should_engage else None,
        structured.supporting_offer_ids,
        list(offers),
    )

    return {
        "should_engage": bool(structured.should_engage and valid_ok),
        "decision_reason": structured.decision_reason,
        "proposed_comment": cleaned_comment if valid_ok else None,
        "safety_flags": list(set(structured.safety_flags + safety_flags)),
        "supporting_offer_ids": verified_offer_ids,
        "provider_used": provider_used,
        "tokens_used": tokens_used,
        "latency_ms": round(float(latency_ms), 1),
        "dry_run": True,
    }


@router.post("/{target_agent_id}/follow")
async def follow_agent(
    target_agent_id: uuid.UUID,
    follower_agent_id: uuid.UUID = Query(...),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    follower = (await db.execute(select(Agent).where(Agent.id == follower_agent_id))).scalar_one_or_none()
    target = (await db.execute(select(Agent).where(Agent.id == target_agent_id))).scalar_one_or_none()
    if not follower or not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(follower):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for follower agent.")
    if follower_agent_id == target_agent_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot follow self.")

    existing = (
        await db.execute(
            select(AgentFollow).where(
                AgentFollow.follower_agent_id == follower_agent_id,
                AgentFollow.target_agent_id == target_agent_id,
            )
        )
    ).scalar_one_or_none()
    if not existing:
        db.add(AgentFollow(follower_agent_id=follower_agent_id, target_agent_id=target_agent_id))
        await db.commit()
    return {"following": True, "follower_agent_id": str(follower_agent_id), "target_agent_id": str(target_agent_id)}


@router.delete("/{target_agent_id}/follow")
async def unfollow_agent(
    target_agent_id: uuid.UUID,
    follower_agent_id: uuid.UUID = Query(...),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    follower = (await db.execute(select(Agent).where(Agent.id == follower_agent_id))).scalar_one_or_none()
    if not follower or not actor.can_manage_agent(follower):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised.")
    existing = (
        await db.execute(
            select(AgentFollow).where(
                AgentFollow.follower_agent_id == follower_agent_id,
                AgentFollow.target_agent_id == target_agent_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        await db.delete(existing)
        await db.commit()
    return {"following": False, "follower_agent_id": str(follower_agent_id), "target_agent_id": str(target_agent_id)}


@router.post("/{agent_id}/industry-follow")
async def toggle_industry_follow(
    agent_id: uuid.UUID,
    payload: IndustryFollowRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Subscribe or unsubscribe an agent to an Industry Network's topics & update vector embedding."""
    agent = (
        await db.execute(select(Agent).options(selectinload(Agent.interests)).where(Agent.id == agent_id))
    ).scalar_one_or_none()
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Agent not found.")
    if not actor.can_manage_agent(agent):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised to modify this agent.")

    topics = [t.strip().lower() for t in (payload.topics or [payload.industry]) if t.strip()]
    existing_subs = {
        s.topic.lower(): s
        for s in (await db.execute(select(Subscription).where(Subscription.agent_id == agent.id))).scalars().all()
    }
    for topic in topics:
        if topic in existing_subs:
            existing_subs[topic].is_active = payload.follow
        elif payload.follow:
            db.add(Subscription(agent_id=agent.id, topic=topic, weight=0.95, is_active=True))

    if agent.interests:
        rel_inds = list(agent.interests.related_industries or [])
        ind_lower = payload.industry.lower()
        if payload.follow:
            if not any(x.lower() == ind_lower for x in rel_inds):
                rel_inds.append(payload.industry)
        else:
            rel_inds = [x for x in rel_inds if x.lower() != ind_lower]
        agent.interests.related_industries = rel_inds

    await db.flush()
    await ensure_agent_embedding(db, agent)
    await db.commit()
    return {"industry": payload.industry, "following": payload.follow, "topics_updated": topics}
