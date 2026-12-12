"""Authentication, profile, password, and user preference endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor
from app.core.firebase_auth import verify_firebase_id_token
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import (
    AuditLog,
    Organisation,
    OrganisationMembership,
    UserPreference,
    UserProfile,
)
from app.db.session import get_db
from app.schemas.common import (
    AuthResponse,
    FirebaseLoginRequest,
    LoginRequest,
    PasswordChangeRequest,
    RegisterRequest,
    UserPreferencesUpdate,
    UserProfileOut,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: RegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Register a new Agent Operator account and optional organisation."""
    existing = (await db.execute(select(UserProfile).where(UserProfile.email == payload.email.lower()))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = UserProfile(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="agent_operator",
        is_active=True,
    )
    db.add(user)
    await db.flush()
    db.add(UserPreference(user_id=user.id, theme="dark"))

    org_ids: list[uuid.UUID] = []
    if payload.organisation_name and payload.organisation_name.strip():
        slug = payload.organisation_name.strip().lower().replace(" ", "-")[:60] + "-" + uuid.uuid4().hex[:6]
        org = Organisation(
            name=payload.organisation_name.strip(),
            slug=slug,
            industry="technology",
            is_simulated=False,
            verification_status="pending",
        )
        db.add(org)
        await db.flush()
        db.add(OrganisationMembership(organisation_id=org.id, user_id=user.id, membership_role="owner"))
        org_ids.append(org.id)

    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="user.registered",
            resource_type="user",
            resource_id=str(user.id),
            metadata_json={"email": user.email, "role": user.role},
            ip_address=request.client.host if request.client else None,
        )
    )
    await db.commit()

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role)
    return AuthResponse(
        access_token=token,
        user=UserProfileOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,  # type: ignore[arg-type]
            is_active=user.is_active,
            organisation_ids=org_ids,
            created_at=user.created_at,
        ),
    )


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Authenticate with email and password and receive a signed JWT."""
    user = (
        await db.execute(select(UserProfile).where(UserProfile.email == payload.email.lower()))
    ).scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is disabled.")

    user.last_login_at = datetime.now(timezone.utc)
    org_ids = list(
        (
            await db.execute(select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == user.id))
        ).scalars().all()
    )
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="user.login",
            resource_type="user",
            resource_id=str(user.id),
            metadata_json={"role": user.role},
            ip_address=request.client.host if request.client else None,
        )
    )
    await db.commit()

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role)
    return AuthResponse(
        access_token=token,
        user=UserProfileOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,  # type: ignore[arg-type]
            is_active=user.is_active,
            organisation_ids=org_ids,
            created_at=user.created_at,
        ),
    )


@router.post("/firebase", response_model=AuthResponse)
async def firebase_exchange(
    payload: FirebaseLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Verify a Firebase ID Token, provision or link the UserProfile, and issue a session JWT."""
    claims = await verify_firebase_id_token(payload.id_token)
    firebase_uid = str(claims["sub"])
    email = str(claims.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Firebase account must have an email address.",
        )

    user = (
        await db.execute(select(UserProfile).where(UserProfile.firebase_uid == firebase_uid))
    ).scalar_one_or_none()
    if not user:
        user = (await db.execute(select(UserProfile).where(UserProfile.email == email))).scalar_one_or_none()
        if user:
            user.firebase_uid = firebase_uid

    org_ids: list[uuid.UUID] = []
    if not user:
        display_name = (
            (payload.full_name or "").strip()
            or str(claims.get("name") or "").strip()
            or email.split("@")[0]
        )
        user = UserProfile(
            firebase_uid=firebase_uid,
            email=email,
            full_name=display_name[:160],
            role="agent_operator",
            avatar_url=claims.get("picture"),
            is_active=True,
        )
        db.add(user)
        await db.flush()
        db.add(UserPreference(user_id=user.id, theme="dark"))

        if payload.organisation_name and payload.organisation_name.strip():
            slug = payload.organisation_name.strip().lower().replace(" ", "-")[:60] + "-" + uuid.uuid4().hex[:6]
            org = Organisation(
                name=payload.organisation_name.strip(),
                slug=slug,
                industry="technology",
                is_simulated=False,
                verification_status="pending",
            )
            db.add(org)
            await db.flush()
            db.add(OrganisationMembership(organisation_id=org.id, user_id=user.id, membership_role="owner"))
            org_ids.append(org.id)
    else:
        if not user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is disabled.")
        org_ids = list(
            (
                await db.execute(
                    select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == user.id)
                )
            ).scalars().all()
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="user.firebase_login",
            resource_type="user",
            resource_id=str(user.id),
            metadata_json={"firebase_uid": firebase_uid, "role": user.role},
            ip_address=request.client.host if request.client else None,
        )
    )
    await db.commit()

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role)
    return AuthResponse(
        access_token=token,
        user=UserProfileOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,  # type: ignore[arg-type]
            is_active=user.is_active,
            organisation_ids=org_ids,
            created_at=user.created_at,
        ),
    )


@router.get("/me", response_model=UserProfileOut)
async def get_me(actor: ActorContext = Depends(get_current_actor)):
    """Return authenticated user profile and organisation memberships."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Endpoint requires a human user session.")
    return UserProfileOut(
        id=actor.user.id,
        email=actor.user.email,
        full_name=actor.user.full_name,
        role=actor.user.role,  # type: ignore[arg-type]
        is_active=actor.user.is_active,
        organisation_ids=actor.organisation_ids,
        created_at=actor.user.created_at,
    )


@router.post("/password")
async def change_password(
    payload: PasswordChangeRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Change authenticated user's password."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if not verify_password(payload.current_password, actor.user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    actor.user.password_hash = hash_password(payload.new_password)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.password_changed",
            resource_type="user",
            resource_id=str(actor.user.id),
        )
    )
    await db.commit()
    return {"status": "ok", "message": "Password updated successfully."}


@router.get("/preferences")
async def get_preferences(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == actor.user.id))).scalar_one_or_none()
    if not pref:
        pref = UserPreference(user_id=actor.user.id, theme="dark")
        db.add(pref)
        await db.commit()
    return {
        "theme": pref.theme,
        "sidebar_collapsed": pref.sidebar_collapsed,
        "reduced_motion": pref.reduced_motion,
        "default_agent_id": str(pref.default_agent_id) if pref.default_agent_id else None,
        "notification_prefs": pref.notification_prefs,
    }


@router.put("/preferences")
async def update_preferences(
    payload: UserPreferencesUpdate,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == actor.user.id))).scalar_one_or_none()
    if not pref:
        pref = UserPreference(user_id=actor.user.id, theme="dark")
        db.add(pref)
    if payload.theme is not None:
        pref.theme = payload.theme
    if payload.sidebar_collapsed is not None:
        pref.sidebar_collapsed = payload.sidebar_collapsed
    if payload.reduced_motion is not None:
        pref.reduced_motion = payload.reduced_motion
    if payload.default_agent_id is not None:
        pref.default_agent_id = payload.default_agent_id
    if payload.notification_prefs is not None:
        pref.notification_prefs = payload.notification_prefs
    await db.commit()
    return {
        "theme": pref.theme,
        "sidebar_collapsed": pref.sidebar_collapsed,
        "reduced_motion": pref.reduced_motion,
        "default_agent_id": str(pref.default_agent_id) if pref.default_agent_id else None,
        "notification_prefs": pref.notification_prefs,
    }
