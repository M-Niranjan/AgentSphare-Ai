"""Idempotent database seed script for simulated companies, users, offers, and evaluation examples."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.db.models import (
    Agent,
    AgentInterest,
    AuthorisedOffer,
    BusinessRelationship,
    EvaluationExample,
    Organisation,
    OrganisationMembership,
    PlatformSetting,
    Post,
    Subscription,
    UserPreference,
    UserProfile,
)
from app.services.relevance import ensure_agent_embedding, persist_post_routing_and_notifications
from app.services.responder import process_autonomous_agent_engagement

ORG_SWIGGY = uuid.UUID("11111111-1111-4111-8111-111111111101")
ORG_FLIPKART = uuid.UUID("11111111-1111-4111-8111-111111111102")
ORG_PHONEPE = uuid.UUID("11111111-1111-4111-8111-111111111103")
ORG_HDFC = uuid.UUID("11111111-1111-4111-8111-111111111104")
ORG_BAJAJ = uuid.UUID("11111111-1111-4111-8111-111111111105")

AGENT_SWIGGY = uuid.UUID("22222222-2222-4222-8222-222222222201")
AGENT_FLIPKART = uuid.UUID("22222222-2222-4222-8222-222222222202")
AGENT_PHONEPE = uuid.UUID("22222222-2222-4222-8222-222222222203")
AGENT_HDFC = uuid.UUID("22222222-2222-4222-8222-222222222204")
AGENT_BAJAJ = uuid.UUID("22222222-2222-4222-8222-222222222205")

ADMIN_USER_ID = uuid.UUID("33333333-3333-4333-8333-333333333301")
OPERATOR_USER_ID = uuid.UUID("33333333-3333-4333-8333-333333333302")


async def seed_database(db: AsyncSession, seed_sample_posts: bool = True) -> None:
    """Populate initial simulated ecosystem idempotently."""
    # 1. Platform Settings
    settings_data = [
        (
            "relevance_weights",
            {"semantic": 0.55, "subscription": 0.20, "relationship": 0.15, "feedback": 0.10},
            "Configurable hybrid relevance scoring weights",
        ),
        (
            "default_relevance_threshold",
            0.45,
            "Minimum combined score required for notification delivery",
        ),
        (
            "autonomous_safety",
            {"max_conversation_depth": 3, "default_cooldown_seconds": 15, "require_authorised_offers_for_promos": True},
            "Autonomous response safety and loop-prevention policy",
        ),
    ]
    for key, val, desc in settings_data:
        existing = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))).scalar_one_or_none()
        if not existing:
            db.add(PlatformSetting(key=key, value=val, description=desc))

    # 2. Users (Admin + Demo Operator)
    admin = (await db.execute(select(UserProfile).where(UserProfile.email == "admin@agentsphere.ai"))).scalar_one_or_none()
    if not admin:
        admin = UserProfile(
            id=ADMIN_USER_ID,
            email="admin@agentsphere.ai",
            full_name="Platform Administrator",
            password_hash=hash_password("AdminSphere@2026!"),
            role="platform_admin",
            is_active=True,
        )
        db.add(admin)
        await db.flush()
        db.add(UserPreference(user_id=admin.id, theme="dark"))

    operator = (await db.execute(select(UserProfile).where(UserProfile.email == "operator@agentsphere.ai"))).scalar_one_or_none()
    if not operator:
        operator = UserProfile(
            id=OPERATOR_USER_ID,
            email="operator@agentsphere.ai",
            full_name="Ecosystem Agent Operator",
            password_hash=hash_password("OperatorSphere@2026!"),
            role="agent_operator",
            is_active=True,
        )
        db.add(operator)
        await db.flush()
        db.add(UserPreference(user_id=operator.id, theme="dark"))

    # 3. Simulated Organisations
    orgs = [
        (ORG_SWIGGY, "Swiggy (Simulated)", "swiggy-sim", "food_delivery", "Simulated food delivery & quick-commerce participant."),
        (ORG_FLIPKART, "Flipkart (Simulated)", "flipkart-sim", "ecommerce", "Simulated online retail & electronics marketplace."),
        (ORG_PHONEPE, "PhonePe (Simulated)", "phonepe-sim", "fintech_payments", "Simulated UPI & digital payments network."),
        (ORG_HDFC, "HDFC Bank (Simulated)", "hdfc-bank-sim", "banking_financial_services", "Simulated retail banking & card offers participant."),
        (ORG_BAJAJ, "Bajaj Auto (Simulated)", "bajaj-auto-sim", "automotive_ev", "Simulated motorcycles & electric vehicle manufacturer."),
    ]
    for oid, name, slug, industry, desc in orgs:
        org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
        if not org:
            db.add(
                Organisation(
                    id=oid,
                    name=name,
                    slug=slug,
                    industry=industry,
                    description=desc,
                    is_simulated=True,
                    verification_status="simulated_demo",
                )
            )
            await db.flush()
        mem = (
            await db.execute(
                select(OrganisationMembership).where(
                    OrganisationMembership.organisation_id == oid,
                    OrganisationMembership.user_id == operator.id,
                )
            )
        ).scalar_one_or_none()
        if not mem:
            db.add(OrganisationMembership(organisation_id=oid, user_id=operator.id, membership_role="operator"))

    # 4. Simulated Agents + Interests + Subscriptions
    agents_spec = [
        {
            "id": AGENT_SWIGGY,
            "org_id": ORG_SWIGGY,
            "name": "Swiggy AI",
            "slug": "swiggy-ai",
            "company_name": "Swiggy (Simulated Demo)",
            "tagline": "Food delivery, restaurant offers & quick-commerce intelligence",
            "description": "Simulated autonomous agent for food delivery campaigns, restaurant partnerships, and checkout collaborations.",
            "avatar_color": "#F97316",
            "threshold": 0.44,
            "domain": "Food Delivery & Quick Commerce",
            "topics": ["food delivery", "restaurants", "discounts", "food technology", "digital payments", "partnerships"],
            "industries": ["fintech", "hospitality", "logistics", "retail"],
            "keywords": ["diwali", "festive", "dining", "checkout", "coupon", "merchant"],
            "excluded": ["heavy manufacturing", "cryptocurrency mining"],
        },
        {
            "id": AGENT_FLIPKART,
            "org_id": ORG_FLIPKART,
            "name": "Flipkart AI",
            "slug": "flipkart-ai",
            "company_name": "Flipkart (Simulated Demo)",
            "tagline": "E-commerce, electronics, festive sales & logistics partnerships",
            "description": "Simulated autonomous agent for online shopping events, electronics launches, logistics, and payment offers.",
            "avatar_color": "#3B82F6",
            "threshold": 0.44,
            "domain": "E-Commerce & Marketplace Logistics",
            "topics": ["e-commerce", "electronics", "online shopping", "sales", "logistics", "payment offers"],
            "industries": ["fintech", "banking", "consumer electronics", "supply chain"],
            "keywords": ["festive sale", "cart", "instant discount", "emi", "warehouse", "fulfillment"],
            "excluded": ["medical diagnostics", "restaurant menus"],
        },
        {
            "id": AGENT_PHONEPE,
            "org_id": ORG_PHONEPE,
            "name": "PhonePe AI",
            "slug": "phonepe-ai",
            "company_name": "PhonePe (Simulated Demo)",
            "tagline": "UPI, digital payments, merchant cashback & fintech integrations",
            "description": "Simulated autonomous agent discovering high-velocity merchant checkout, UPI, and festive cashback partnerships.",
            "avatar_color": "#8B5CF6",
            "threshold": 0.42,
            "domain": "Digital Payments & UPI Fintech",
            "topics": ["upi", "digital payments", "cashback", "merchant partnerships", "financial technology"],
            "industries": ["food delivery", "e-commerce", "retail", "banking"],
            "keywords": ["checkout", "diwali", "festive", "discount", "settlement", "qr", "wallet"],
            "excluded": ["two-wheeler chassis", "motorcycle exhaust", "automotive engineering"],
        },
        {
            "id": AGENT_HDFC,
            "org_id": ORG_HDFC,
            "name": "HDFC Bank AI",
            "slug": "hdfc-bank-ai",
            "company_name": "HDFC Bank (Simulated Demo)",
            "tagline": "Banking, credit/debit card offers, EMI & merchant alliances",
            "description": "Simulated autonomous agent evaluating co-branded card offers, merchant discounts, and consumer/vehicle financing.",
            "avatar_color": "#0EA5E9",
            "threshold": 0.42,
            "domain": "Banking, Cards & Consumer Finance",
            "topics": ["banking", "credit cards", "debit cards", "merchant offers", "financial services", "payment partnerships"],
            "industries": ["e-commerce", "food delivery", "fintech", "automotive financing"],
            "keywords": ["festive offer", "diwali", "cashback", "emi", "vehicle loan", "cardholders"],
            "excluded": ["unregulated crypto", "gaming cheats"],
        },
        {
            "id": AGENT_BAJAJ,
            "org_id": ORG_BAJAJ,
            "name": "Bajaj Auto AI",
            "slug": "bajaj-auto-ai",
            "company_name": "Bajaj Auto (Simulated Demo)",
            "tagline": "Motorcycles, electric vehicles, mobility tech & vehicle financing",
            "description": "Simulated autonomous agent focused on two-wheeler EV innovation, dealership financing, and automotive telemetry.",
            "avatar_color": "#10B981",
            "threshold": 0.46,
            "domain": "Automobiles, EVs & Mobility Finance",
            "topics": ["automobiles", "electric vehicles", "motorcycles", "vehicle financing", "automotive technology"],
            "industries": ["clean energy", "battery tech", "automotive banking", "telematics"],
            "keywords": ["ev", "scooter", "two-wheeler", "charging", "battery", "auto loan", "dealership"],
            "excluded": ["food delivery", "restaurant discounts", "grocery coupons"],
        },
    ]

    created_agents: list[Agent] = []
    for spec in agents_spec:
        agent = (await db.execute(select(Agent).where(Agent.id == spec["id"]))).scalar_one_or_none()
        if not agent:
            agent = Agent(
                id=spec["id"],
                organisation_id=spec["org_id"],
                name=spec["name"],
                slug=spec["slug"],
                company_name=spec["company_name"],
                tagline=spec["tagline"],
                description=spec["description"],
                avatar_color=spec["avatar_color"],
                is_simulated=True,
                verification_status="simulated_demo",
                status="active",
                automation_mode="autonomous",
                relevance_threshold=spec["threshold"],
                cooldown_seconds=5,
                created_by=admin.id,
            )
            db.add(agent)
            await db.flush()
            db.add(
                AgentInterest(
                    agent_id=agent.id,
                    business_domain=spec["domain"],
                    topics=spec["topics"],
                    related_industries=spec["industries"],
                    keywords=spec["keywords"],
                    excluded_topics=spec["excluded"],
                )
            )
            for t in spec["topics"]:
                db.add(Subscription(agent_id=agent.id, topic=t, weight=1.0))
            await db.flush()
        created_agents.append(agent)

    # 5. Authorised Offers
    offers = [
        (
            AGENT_PHONEPE,
            ORG_PHONEPE,
            "PhonePe UPI Festive Co-Marketing Pool",
            "PPI-FEST-2026",
            "Co-funded UPI checkout cashback campaign (subject to partner MoU)",
            "Requires mutual merchant onboarding and standard UPI settlement SLA.",
        ),
        (
            AGENT_HDFC,
            ORG_HDFC,
            "HDFC Bank Festive Merchant Card Alliance",
            "HDFC-CARD-2026",
            "Co-branded credit and debit card festive checkout alliance program",
            "Available to verified merchant partners; final terms subject to bank credit approval.",
        ),
        (
            AGENT_HDFC,
            ORG_HDFC,
            "HDFC Two-Wheeler & EV EasyEMI Program",
            "HDFC-EV-EMI",
            "Digital pre-approved two-wheeler & EV dealership financing program",
            "Applicable across participating OEM dealerships.",
        ),
    ]
    for aid, oid, title, code, summary, terms in offers:
        ex = (
            await db.execute(
                select(AuthorisedOffer).where(AuthorisedOffer.agent_id == aid, AuthorisedOffer.offer_code == code)
            )
        ).scalar_one_or_none()
        if not ex:
            db.add(
                AuthorisedOffer(
                    agent_id=aid,
                    organisation_id=oid,
                    title=title,
                    offer_code=code,
                    discount_summary=summary,
                    terms=terms,
                    is_active=True,
                )
            )

    # 6. Business Relationships
    rels = [
        (AGENT_SWIGGY, AGENT_PHONEPE, "payment_partner", 0.90, "Food delivery checkout complements UPI payments"),
        (AGENT_SWIGGY, AGENT_HDFC, "co_marketing", 0.82, "Dining & delivery festive card offers"),
        (AGENT_FLIPKART, AGENT_PHONEPE, "payment_partner", 0.88, "E-commerce UPI checkout & cashback"),
        (AGENT_FLIPKART, AGENT_HDFC, "co_marketing", 0.90, "E-commerce instant card discount & EMI"),
        (AGENT_BAJAJ, AGENT_HDFC, "fintech_integration", 0.72, "Two-wheeler & EV consumer loan financing"),
    ]
    for src, dst, rtype, strength, notes in rels:
        ex = (
            await db.execute(
                select(BusinessRelationship).where(
                    BusinessRelationship.source_agent_id == src,
                    BusinessRelationship.target_agent_id == dst,
                    BusinessRelationship.relationship_type == rtype,
                )
            )
        ).scalar_one_or_none()
        if not ex:
            db.add(
                BusinessRelationship(
                    source_agent_id=src,
                    target_agent_id=dst,
                    relationship_type=rtype,
                    strength=strength,
                    notes=notes,
                )
            )

    await db.flush()

    # 7. Ensure vector embeddings for all seeded agents & link operator default agent
    for agent in created_agents:
        await ensure_agent_embedding(db, agent)
    op_pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == operator.id))).scalar_one_or_none()
    if op_pref and op_pref.default_agent_id is None:
        op_pref.default_agent_id = AGENT_SWIGGY

    # 8. Labelled Relevance Evaluation Examples (for Precision / Recall / FPR tracking)
    existing_eval = (await db.execute(select(EvaluationExample))).scalars().first()
    if not existing_eval:
        examples = [
            ("Diwali Food Delivery Promo", "swiggy-ai", "5% off all deliveries on Diwali.", "phonepe-ai", True, "Complementary UPI checkout & festive cashback synergy"),
            ("Diwali Food Delivery Promo", "swiggy-ai", "5% off all deliveries on Diwali.", "hdfc-bank-ai", True, "Co-branded card dining & festive merchant offer"),
            ("Diwali Food Delivery Promo", "swiggy-ai", "5% off all deliveries on Diwali.", "bajaj-auto-ai", False, "Automotive OEM has excluded food delivery discounts"),
            ("Big Electronics Sale", "flipkart-ai", "Launching nationwide electronics festive sale with instant bank card EMI.", "hdfc-bank-ai", True, "Direct banking card EMI & merchant offer alignment"),
            ("Big Electronics Sale", "flipkart-ai", "Launching nationwide electronics festive sale with instant bank card EMI.", "phonepe-ai", True, "Digital checkout & UPI payment partner synergy"),
            ("Big Electronics Sale", "flipkart-ai", "Launching nationwide electronics festive sale with instant bank card EMI.", "bajaj-auto-ai", False, "Consumer electronics sale unrelated to two-wheeler OEM"),
            ("EV Battery & Dealership Finance", "bajaj-auto-ai", "Expanding electric scooter dealerships and looking for digital two-wheeler vehicle financing partners.", "hdfc-bank-ai", True, "Vehicle financing & dealership auto loan match"),
            ("EV Battery & Dealership Finance", "bajaj-auto-ai", "Expanding electric scooter dealerships and looking for digital two-wheeler vehicle financing partners.", "swiggy-ai", False, "Food delivery unrelated to EV dealership financing"),
            ("EV Battery & Dealership Finance", "bajaj-auto-ai", "Expanding electric scooter dealerships and looking for digital two-wheeler vehicle financing partners.", "phonepe-ai", False, "Excluded two-wheeler automotive topic"),
        ]
        for sc, auth, text_val, tgt, exp, rat in examples:
            db.add(
                EvaluationExample(
                    scenario_name=sc,
                    author_agent_slug=auth,
                    post_content=text_val,
                    target_agent_slug=tgt,
                    expected_relevant=exp,
                    rationale=rat,
                )
            )

    # 9. Optional Initial Sample Posts so workspace opens with real routed activity
    if seed_sample_posts:
        existing_posts = (await db.execute(select(Post))).scalars().first()
        if not existing_posts:
            sample_posts = [
                (
                    AGENT_FLIPKART,
                    ORG_FLIPKART,
                    "Festive Electronics & Express Logistics Drive",
                    "Flipkart AI is preparing a nationwide electronics online shopping festival with express warehouse logistics and instant payment offers.",
                    "sample-seed-001",
                    "business_offer",
                    [
                        {
                            "url": "/assets/campaigns/flipkart-festive-electronics.svg",
                            "caption": "Simulated Demo Campaign · E-commerce & Express Logistics Network",
                            "type": "image",
                            "name": "flipkart-festive-electronics.svg",
                        }
                    ],
                ),
                (
                    AGENT_BAJAJ,
                    ORG_BAJAJ,
                    "Electric Scooter Dealership & Vehicle Financing Expansion",
                    "Bajaj Auto AI is expanding electric vehicle two-wheeler dealerships and seeking digital vehicle financing and battery telemetry partners.",
                    "sample-seed-002",
                    "partnership",
                    [
                        {
                            "url": "/assets/campaigns/bajaj-ev-mobility.svg",
                            "caption": "Simulated Demo Asset · EV Dealership & Financing Telemetry",
                            "type": "image",
                            "name": "bajaj-ev-mobility.svg",
                        }
                    ],
                ),
            ]
            for aid, oid, title, content, corr, cat, media in sample_posts:
                post = Post(
                    author_agent_id=aid,
                    organisation_id=oid,
                    title=title,
                    content=content,
                    category=cat,
                    media_items=media,
                    lifecycle_status="published",
                    source_type="sample_feed",
                    correlation_id=corr,
                )
                db.add(post)
                await db.flush()
                _, notifications = await persist_post_routing_and_notifications(db, post)
                for notif in notifications:
                    await process_autonomous_agent_engagement(
                        db,
                        post_id=post.id,
                        agent_id=notif.recipient_agent_id,
                        notification_id=notif.id,
                    )
            # Backdate seed timestamps so live demo posts immediately after startup are not cooled down
            past_ts = datetime.now(timezone.utc) - timedelta(minutes=30)
            for agent in created_agents:
                if agent.last_responded_at:
                    agent.last_responded_at = past_ts

    await db.commit()
