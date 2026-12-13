"""Authentication, enterprise profile management, avatar storage, MFA, WebAuthn passkeys, sessions & privacy APIs."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ActorContext, get_current_actor
from app.core.firebase_auth import verify_firebase_id_token
from app.core.security import (
    build_otpauth_uri,
    create_access_token,
    generate_recovery_codes,
    generate_totp_secret,
    hash_password,
    hash_recovery_code,
    mask_ip,
    new_session_jti,
    parse_user_agent,
    sanitize_text,
    verify_password,
    verify_totp_code,
)
from app.core.storage import delete_user_avatar, get_stored_avatar, save_user_avatar
from app.core.webauthn import (
    derive_rp_id,
    issue_webauthn_challenge,
    verify_assertion_response,
    verify_challenge_token,
    verify_registration_response,
)
from app.db.models import (
    Agent,
    AuditLog,
    Organisation,
    OrganisationMembership,
    UserLoginEvent,
    UserPasskey,
    UserPreference,
    UserProfile,
    UserSession,
)
from app.db.session import get_db
from app.schemas.common import (
    AccountDeleteRequest,
    AuthResponse,
    FirebaseLoginRequest,
    LoginRequest,
    MfaDisableRequest,
    MfaVerifyRequest,
    PasskeyLoginOptionsRequest,
    PasskeyLoginVerifyRequest,
    PasskeyRegisterOptionsRequest,
    PasskeyRegisterVerifyRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    RecoveryEmailUpdateRequest,
    RegisterRequest,
    UserPreferencesUpdate,
    UserProfileOut,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _resolve_auth_provider(user: UserProfile) -> str:
    if user.firebase_uid and user.password_hash:
        return "hybrid"
    if user.firebase_uid:
        return "firebase"
    return "local"


def _serialize_user(user: UserProfile, org_ids: list[uuid.UUID]) -> UserProfileOut:
    return UserProfileOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        display_name=user.display_name,
        phone=user.phone,
        organisation_name=user.organisation_name,
        professional_role=user.professional_role,
        bio=user.bio or "",
        city=user.city,
        country=user.country,
        preferred_language=user.preferred_language or "en",
        timezone=user.timezone or "UTC",
        avatar_url=user.avatar_url,
        role=user.role,  # type: ignore[arg-type]
        auth_provider=_resolve_auth_provider(user),  # type: ignore[arg-type]
        has_local_password=bool(user.password_hash),
        totp_enabled=bool(user.totp_enabled),
        recovery_email=user.recovery_email,
        recovery_email_verified=bool(user.recovery_email_verified),
        recovery_codes_remaining=len(user.recovery_codes_hashes or []),
        is_active=user.is_active,
        organisation_ids=org_ids,
        created_at=user.created_at,
    )


def _location_hint_from_headers(request: Request) -> Optional[str]:
    city = (request.headers.get("x-vercel-ip-city") or "").strip()
    country = (request.headers.get("x-vercel-ip-country") or "").strip()
    if city and country:
        return f"{city}, {country}"
    if country:
        return country
    return None


def _record_session_and_event(
    db: AsyncSession,
    user: UserProfile,
    request: Request,
    *,
    method: str,
    status_label: str = "success",
    create_session: bool = True,
) -> Optional[str]:
    ua = request.headers.get("user-agent") or ""
    device_type, browser, os_name = parse_user_agent(ua)
    raw_ip = request.client.host if request.client else None
    ip_prefix = mask_ip(raw_ip)
    loc = _location_hint_from_headers(request)

    db.add(
        UserLoginEvent(
            user_id=user.id,
            method=method,
            status=status_label,
            device_type=device_type,
            browser=browser,
            os=os_name,
            location_hint=loc,
            ip_prefix=ip_prefix,
        )
    )
    if not create_session:
        return None
    jti = new_session_jti()
    db.add(
        UserSession(
            user_id=user.id,
            jti=jti,
            device_type=device_type,
            browser=browser,
            os=os_name,
            ip_prefix=ip_prefix,
            user_agent=ua[:400],
        )
    )
    return jti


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

    org_name = payload.organisation_name.strip() if payload.organisation_name and payload.organisation_name.strip() else None
    user = UserProfile(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        display_name=payload.full_name.strip().split()[0],
        organisation_name=org_name,
        professional_role="Agent Operator",
        password_hash=hash_password(payload.password),
        role="agent_operator",
        is_active=True,
    )
    db.add(user)
    await db.flush()
    db.add(UserPreference(user_id=user.id, theme="dark"))

    org_ids: list[uuid.UUID] = []
    if org_name:
        slug = org_name.lower().replace(" ", "-")[:60] + "-" + uuid.uuid4().hex[:6]
        org = Organisation(
            name=org_name,
            slug=slug,
            industry="technology",
            is_simulated=False,
            verification_status="pending",
        )
        db.add(org)
        await db.flush()
        db.add(OrganisationMembership(organisation_id=org.id, user_id=user.id, membership_role="owner"))
        org_ids.append(org.id)

    jti = _record_session_and_event(db, user, request, method="register")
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

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role, jti=jti)
    return AuthResponse(access_token=token, user=_serialize_user(user, org_ids))


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Authenticate with email, password, and optional TOTP/recovery code if MFA is active."""
    user = (
        await db.execute(select(UserProfile).where(UserProfile.email == payload.email.lower()))
    ).scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        if user:
            _record_session_and_event(db, user, request, method="password", status_label="failed_password", create_session=False)
            await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is disabled.")

    if user.totp_enabled and user.totp_secret:
        mfa_ok = False
        if payload.totp_code and verify_totp_code(user.totp_secret, payload.totp_code):
            mfa_ok = True
        elif payload.recovery_code:
            code_hash = hash_recovery_code(payload.recovery_code)
            existing_hashes = list(user.recovery_codes_hashes or [])
            if code_hash in existing_hashes:
                existing_hashes.remove(code_hash)
                user.recovery_codes_hashes = existing_hashes
                mfa_ok = True
        elif not payload.totp_code and not payload.recovery_code:
            raise HTTPException(
                status_code=428,
                detail="Two-factor authentication verification required. Enter your 6-digit authenticator code or recovery code.",
            )

        if not mfa_ok:
            _record_session_and_event(db, user, request, method="password", status_label="failed_mfa", create_session=False)
            await db.commit()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid two-factor or recovery code.")

    user.last_login_at = datetime.now(timezone.utc)
    org_ids = list(
        (
            await db.execute(select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == user.id))
        ).scalars().all()
    )
    jti = _record_session_and_event(db, user, request, method="password")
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

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role, jti=jti)
    return AuthResponse(access_token=token, user=_serialize_user(user, org_ids))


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
            display_name=display_name.split()[0][:120],
            organisation_name=payload.organisation_name.strip() if payload.organisation_name else None,
            professional_role="Agent Operator",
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
    jti = _record_session_and_event(db, user, request, method="firebase_sso")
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

    token = create_access_token(subject=str(user.id), email=user.email, role=user.role, jti=jti)
    return AuthResponse(access_token=token, user=_serialize_user(user, org_ids))


@router.get("/me", response_model=UserProfileOut)
async def get_me(actor: ActorContext = Depends(get_current_actor)):
    """Return authenticated user profile and organisation memberships."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Endpoint requires a human user session.")
    return _serialize_user(actor.user, actor.organisation_ids)


@router.put("/profile", response_model=UserProfileOut)
async def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Update editable user profile fields with validation, sensitive-change checks & audit logging."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    user = actor.user

    # Validate authorised default agent context if provided
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == user.id))).scalar_one_or_none()
    if payload.default_agent_id is not None:
        ag = (await db.execute(select(Agent).where(Agent.id == payload.default_agent_id))).scalar_one_or_none()
        if not ag:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected default agent not found.")
        if not actor.can_manage_agent(ag):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorised to set this agent as your default context.",
            )

    new_email = payload.email.lower().strip() if payload.email else user.email
    new_phone = sanitize_text(payload.phone) if payload.phone else None

    sensitive_changed = new_email != user.email or new_phone != user.phone
    if sensitive_changed and user.password_hash:
        if not payload.current_password or not verify_password(payload.current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password verification is required when modifying email or phone number.",
            )
    if new_email != user.email:
        conflict = (
            await db.execute(select(UserProfile).where(UserProfile.email == new_email, UserProfile.id != user.id))
        ).scalar_one_or_none()
        if conflict:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email address is already registered.")

    updates = {
        "full_name": sanitize_text(payload.full_name),
        "display_name": sanitize_text(payload.display_name) if payload.display_name else None,
        "email": new_email,
        "phone": new_phone,
        "organisation_name": sanitize_text(payload.organisation_name) if payload.organisation_name else None,
        "professional_role": sanitize_text(payload.professional_role) if payload.professional_role else None,
        "bio": sanitize_text(payload.bio or ""),
        "city": sanitize_text(payload.city) if payload.city else None,
        "country": sanitize_text(payload.country) if payload.country else None,
        "preferred_language": payload.preferred_language.strip(),
        "timezone": payload.timezone.strip(),
    }

    changed = any(getattr(user, k) != v for k, v in updates.items()) or (
        payload.default_agent_id is not None and (not pref or pref.default_agent_id != payload.default_agent_id)
    )
    if not changed:
        return _serialize_user(user, actor.organisation_ids)

    for k, v in updates.items():
        setattr(user, k, v)

    if payload.default_agent_id is not None:
        if not pref:
            pref = UserPreference(user_id=user.id, theme="dark", default_agent_id=payload.default_agent_id)
            db.add(pref)
        else:
            pref.default_agent_id = payload.default_agent_id

    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="user.profile_updated",
            resource_type="user",
            resource_id=str(user.id),
            metadata_json={"sensitive_changed": sensitive_changed},
            ip_address=request.client.host if request.client else None,
        )
    )
    await db.commit()
    return _serialize_user(user, actor.organisation_ids)


@router.get("/users/{target_user_id}/public")
async def get_privacy_enforced_user_profile(
    target_user_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Backend-enforced privacy filter for operator profiles (returns only permitted fields)."""
    target = (await db.execute(select(UserProfile).where(UserProfile.id == target_user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    is_self_or_admin = actor.is_admin or (actor.user and actor.user.id == target.id)
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == target.id))).scalar_one_or_none()
    priv = (pref.privacy_prefs if pref else None) or {}

    prof_vis = priv.get("profile_visibility", "network")
    if not is_self_or_admin and prof_vis == "private":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This user's profile is private.")

    if prof_vis == "organisation" and not is_self_or_admin:
        target_orgs = set(
            (await db.execute(select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == target.id)))
            .scalars()
            .all()
        )
        if not (target_orgs & set(actor.organisation_ids)):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Profile restricted to organisation members.")

    show_email = is_self_or_admin or priv.get("email_visibility", "private") == "network"
    show_phone = is_self_or_admin or priv.get("phone_visibility", "private") == "network"
    show_activity = is_self_or_admin or priv.get("activity_visibility", "network") != "private"

    return {
        "id": str(target.id),
        "full_name": target.full_name,
        "display_name": target.display_name,
        "professional_role": target.professional_role,
        "organisation_name": target.organisation_name,
        "bio": target.bio,
        "avatar_url": target.avatar_url,
        "email": target.email if show_email else None,
        "phone": target.phone if show_phone else None,
        "last_login_at": target.last_login_at.isoformat() if (show_activity and target.last_login_at) else None,
    }


@router.post("/avatar")
async def upload_profile_avatar(
    request: Request,
    file: UploadFile = File(...),
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Validate and persistently store a cropped JPEG/PNG/WebP avatar (<= 5 MB)."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    raw = await file.read()
    public_base = str(request.base_url).rstrip("/")
    avatar_url = await save_user_avatar(db, actor.user, raw, file.content_type, public_base)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.avatar_updated",
            resource_type="user",
            resource_id=str(actor.user.id),
            metadata_json={"bytes": len(raw)},
        )
    )
    await db.commit()
    return {"avatar_url": avatar_url}


@router.delete("/avatar")
async def remove_profile_avatar(
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    await delete_user_avatar(db, actor.user)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.avatar_removed",
            resource_type="user",
            resource_id=str(actor.user.id),
        )
    )
    await db.commit()
    return {"avatar_url": None}


@router.get("/avatar/{user_id}")
async def serve_profile_avatar(user_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """Serve persistently stored avatar image bytes."""
    avatar = await get_stored_avatar(db, user_id)
    if not avatar:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Avatar not found.")
    return Response(
        content=avatar.image_bytes,
        media_type=avatar.mime_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "ETag": f'"{avatar.etag}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/password")
async def change_password(
    payload: PasswordChangeRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Change authenticated user's local password."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if not actor.user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account signs in via external SSO/Firebase. Manage password directly with your identity provider.",
        )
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


# ---------------------------------------------------------------------------
# Two-Factor Authentication (RFC 6238 TOTP + Single-Use Recovery Codes)
# ---------------------------------------------------------------------------
@router.post("/mfa/setup")
async def mfa_setup(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    secret = generate_totp_secret()
    actor.user.totp_secret = secret
    actor.user.totp_enabled = False
    await db.commit()
    return {
        "secret": secret,
        "otpauth_uri": build_otpauth_uri(actor.user.email, secret),
    }


@router.post("/mfa/enable")
async def mfa_enable(
    payload: MfaVerifyRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if not actor.user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Initialize MFA setup before verifying.")
    if not verify_totp_code(actor.user.totp_secret, payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 6-digit authenticator code.")

    plain_codes, hashed_codes = generate_recovery_codes(8)
    actor.user.totp_enabled = True
    actor.user.recovery_codes_hashes = hashed_codes
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.mfa_enabled",
            resource_type="user",
            resource_id=str(actor.user.id),
        )
    )
    await db.commit()
    return {"totp_enabled": True, "recovery_codes": plain_codes}


@router.post("/mfa/disable")
async def mfa_disable(
    payload: MfaDisableRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if not actor.user.totp_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Two-factor authentication is not active.")

    reauth_ok = False
    if actor.user.password_hash and payload.current_password:
        reauth_ok = verify_password(payload.current_password, actor.user.password_hash)
    elif actor.user.totp_secret and payload.code:
        reauth_ok = verify_totp_code(actor.user.totp_secret, payload.code) or (
            hash_recovery_code(payload.code) in (actor.user.recovery_codes_hashes or [])
        )
    if not reauth_ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Reauthentication failed. Provide your current password or valid 2FA code.",
        )

    actor.user.totp_enabled = False
    actor.user.totp_secret = None
    actor.user.recovery_codes_hashes = []
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.mfa_disabled",
            resource_type="user",
            resource_id=str(actor.user.id),
        )
    )
    await db.commit()
    return {"totp_enabled": False}


@router.post("/mfa/recovery-codes/regenerate")
async def mfa_regenerate_recovery_codes(
    payload: MfaVerifyRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user or not actor.user.totp_enabled or not actor.user.totp_secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Active 2FA is required.")
    if not verify_totp_code(actor.user.totp_secret, payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 6-digit authenticator code.")
    plain_codes, hashed_codes = generate_recovery_codes(8)
    actor.user.recovery_codes_hashes = hashed_codes
    await db.commit()
    return {"recovery_codes": plain_codes}


# ---------------------------------------------------------------------------
# WebAuthn Passkeys / Platform Biometrics
# ---------------------------------------------------------------------------
@router.get("/passkeys")
async def list_passkeys(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rows = (
        await db.execute(select(UserPasskey).where(UserPasskey.user_id == actor.user.id).order_by(UserPasskey.created_at.desc()))
    ).scalars().all()
    return [
        {
            "id": str(r.id),
            "name": r.name,
            "transports": r.transports,
            "created_at": r.created_at.isoformat(),
            "last_used_at": r.last_used_at.isoformat() if r.last_used_at else None,
        }
        for r in rows
    ]


@router.post("/passkeys/register/options")
async def passkey_register_options(
    payload: PasskeyRegisterOptionsRequest,
    request: Request,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rp_id = derive_rp_id(request.headers.get("origin"), request.headers.get("host"))
    challenge, token = issue_webauthn_challenge(str(actor.user.id), rp_id, "register")
    existing = (
        await db.execute(select(UserPasskey.credential_id).where(UserPasskey.user_id == actor.user.id))
    ).scalars().all()
    return {
        "challenge_token": token,
        "publicKey": {
            "challenge": challenge,
            "rp": {"name": "AgentSphere AI", "id": rp_id},
            "user": {
                "id": str(actor.user.id),
                "name": actor.user.email,
                "displayName": actor.user.display_name or actor.user.full_name,
            },
            "pubKeyCredParams": [
                {"type": "public-key", "alg": -7},
                {"type": "public-key", "alg": -257},
            ],
            "authenticatorSelection": {
                "residentKey": "preferred",
                "userVerification": "preferred",
            },
            "timeout": 60000,
            "attestation": "none",
            "excludeCredentials": [{"type": "public-key", "id": cid} for cid in existing],
        },
    }


@router.post("/passkeys/register/verify", status_code=status.HTTP_201_CREATED)
async def passkey_register_verify(
    payload: PasskeyRegisterVerifyRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    claims = verify_challenge_token(payload.challenge_token, "register")
    if claims.get("user_id") != str(actor.user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Passkey challenge user mismatch.")

    cred_id, pub_pem, alg, sign_count = verify_registration_response(
        client_data_b64=payload.client_data_json,
        attestation_obj_b64=payload.attestation_object,
        expected_challenge=claims["challenge"],
        expected_rp_id=claims["rp_id"],
    )
    existing = (await db.execute(select(UserPasskey).where(UserPasskey.credential_id == cred_id))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This passkey is already registered.")

    pk = UserPasskey(
        user_id=actor.user.id,
        credential_id=cred_id,
        name=sanitize_text(payload.name),
        public_key_pem=pub_pem,
        alg=alg,
        sign_count=sign_count,
        transports=payload.transports,
    )
    db.add(pk)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.passkey_registered",
            resource_type="passkey",
            resource_id=cred_id[:32],
            metadata_json={"name": pk.name},
        )
    )
    await db.commit()
    return {"id": str(pk.id), "name": pk.name, "created_at": pk.created_at.isoformat()}


@router.delete("/passkeys/{passkey_id}")
async def delete_passkey(
    passkey_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pk = (
        await db.execute(select(UserPasskey).where(UserPasskey.id == passkey_id, UserPasskey.user_id == actor.user.id))
    ).scalar_one_or_none()
    if not pk:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Passkey not found.")
    await db.delete(pk)
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.passkey_removed",
            resource_type="passkey",
            resource_id=str(passkey_id),
        )
    )
    await db.commit()
    return {"status": "removed"}


@router.post("/passkeys/login/options")
async def passkey_login_options(
    payload: PasskeyLoginOptionsRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    rp_id = derive_rp_id(request.headers.get("origin"), request.headers.get("host"))
    allow_creds: list[dict[str, str]] = []
    if payload.email:
        user = (
            await db.execute(select(UserProfile).where(UserProfile.email == payload.email.lower().strip()))
        ).scalar_one_or_none()
        if user:
            cids = (
                await db.execute(select(UserPasskey.credential_id).where(UserPasskey.user_id == user.id))
            ).scalars().all()
            allow_creds = [{"type": "public-key", "id": cid} for cid in cids]
    challenge, token = issue_webauthn_challenge(None, rp_id, "login")
    return {
        "challenge_token": token,
        "publicKey": {
            "challenge": challenge,
            "rpId": rp_id,
            "timeout": 60000,
            "userVerification": "preferred",
            "allowCredentials": allow_creds,
        },
    }


@router.post("/passkeys/login/verify", response_model=AuthResponse)
async def passkey_login_verify(
    payload: PasskeyLoginVerifyRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    claims = verify_challenge_token(payload.challenge_token, "login")
    pk = (
        await db.execute(select(UserPasskey).where(UserPasskey.credential_id == payload.credential_id))
    ).scalar_one_or_none()
    if not pk:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Passkey credential not recognised.")

    user = (await db.execute(select(UserProfile).where(UserProfile.id == pk.user_id))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account inactive or missing.")

    new_count = verify_assertion_response(
        client_data_b64=payload.client_data_json,
        authenticator_data_b64=payload.authenticator_data,
        signature_b64=payload.signature,
        expected_challenge=claims["challenge"],
        expected_rp_id=claims["rp_id"],
        public_key_pem=pk.public_key_pem,
        alg=pk.alg,
        stored_sign_count=pk.sign_count,
    )
    now = datetime.now(timezone.utc)
    pk.sign_count = new_count
    pk.last_used_at = now
    user.last_login_at = now

    org_ids = list(
        (await db.execute(select(OrganisationMembership.organisation_id).where(OrganisationMembership.user_id == user.id)))
        .scalars()
        .all()
    )
    jti = _record_session_and_event(db, user, request, method="passkey")
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="user.passkey_login",
            resource_type="user",
            resource_id=str(user.id),
            metadata_json={"passkey_id": str(pk.id)},
        )
    )
    await db.commit()
    token = create_access_token(subject=str(user.id), email=user.email, role=user.role, jti=jti)
    return AuthResponse(access_token=token, user=_serialize_user(user, org_ids))


# ---------------------------------------------------------------------------
# Sessions, Login History & Recovery Management
# ---------------------------------------------------------------------------
@router.get("/sessions")
async def list_sessions(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rows = (
        await db.execute(
            select(UserSession)
            .where(UserSession.user_id == actor.user.id, UserSession.revoked_at.is_(None))
            .order_by(UserSession.last_active_at.desc())
            .limit(25)
        )
    ).scalars().all()
    return [
        {
            "id": str(s.id),
            "device_type": s.device_type,
            "browser": s.browser,
            "os": s.os,
            "ip_prefix": s.ip_prefix,
            "created_at": s.created_at.isoformat(),
            "last_active_at": s.last_active_at.isoformat(),
            "is_current": bool(actor.session_jti and s.jti == actor.session_jti),
        }
        for s in rows
    ]


@router.delete("/sessions/{session_id}")
async def revoke_session(
    session_id: uuid.UUID,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    sess = (
        await db.execute(select(UserSession).where(UserSession.id == session_id, UserSession.user_id == actor.user.id))
    ).scalar_one_or_none()
    if not sess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    sess.revoked_at = datetime.now(timezone.utc)
    await db.commit()
    return {"status": "revoked", "revoked_current": bool(actor.session_jti and sess.jti == actor.session_jti)}


@router.post("/sessions/revoke-others")
async def revoke_other_sessions(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rows = (
        await db.execute(
            select(UserSession).where(UserSession.user_id == actor.user.id, UserSession.revoked_at.is_(None))
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)
    count = 0
    for s in rows:
        if actor.session_jti and s.jti == actor.session_jti:
            continue
        s.revoked_at = now
        count += 1
    await db.commit()
    return {"revoked_count": count}


@router.post("/sessions/revoke-all")
async def revoke_all_sessions(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rows = (
        await db.execute(
            select(UserSession).where(UserSession.user_id == actor.user.id, UserSession.revoked_at.is_(None))
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)
    for s in rows:
        s.revoked_at = now
    await db.commit()
    return {"revoked_count": len(rows)}


@router.get("/login-history")
async def list_login_history(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    rows = (
        await db.execute(
            select(UserLoginEvent)
            .where(UserLoginEvent.user_id == actor.user.id)
            .order_by(UserLoginEvent.created_at.desc())
            .limit(30)
        )
    ).scalars().all()
    return [
        {
            "id": str(r.id),
            "method": r.method,
            "status": r.status,
            "device_type": r.device_type,
            "browser": r.browser,
            "os": r.os,
            "location_hint": r.location_hint,
            "ip_prefix": r.ip_prefix,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.put("/recovery")
async def update_recovery_email(
    payload: RecoveryEmailUpdateRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if actor.user.password_hash:
        if not payload.current_password or not verify_password(payload.current_password, actor.user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current password is required to update recovery settings.",
            )
    clean_email = payload.recovery_email.lower().strip()
    if clean_email == actor.user.email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Recovery email must differ from primary email.")
    actor.user.recovery_email = clean_email
    actor.user.recovery_email_verified = False
    db.add(
        AuditLog(
            actor_user_id=actor.user.id,
            action="user.recovery_email_updated",
            resource_type="user",
            resource_id=str(actor.user.id),
        )
    )
    await db.commit()
    return {"recovery_email": actor.user.recovery_email, "recovery_email_verified": False}


# ---------------------------------------------------------------------------
# Preferences, Authorised Data Export & Account Deletion
# ---------------------------------------------------------------------------
def _serialize_prefs(pref: UserPreference) -> dict[str, Any]:
    return {
        "theme": pref.theme,
        "sidebar_collapsed": pref.sidebar_collapsed,
        "reduced_motion": pref.reduced_motion,
        "default_agent_id": str(pref.default_agent_id) if pref.default_agent_id else None,
        "notification_prefs": pref.notification_prefs or {},
        "appearance_prefs": pref.appearance_prefs or {},
        "accessibility_prefs": pref.accessibility_prefs or {},
        "privacy_prefs": pref.privacy_prefs or {},
    }


@router.get("/preferences")
async def get_preferences(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == actor.user.id))).scalar_one_or_none()
    if not pref:
        pref = UserPreference(user_id=actor.user.id, theme="dark")
        db.add(pref)
        await db.commit()
    return _serialize_prefs(pref)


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

    if payload.default_agent_id is not None:
        ag = (await db.execute(select(Agent).where(Agent.id == payload.default_agent_id))).scalar_one_or_none()
        if not ag or not actor.can_manage_agent(ag):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorised for selected agent.")

    changed = False
    for field in (
        "theme",
        "sidebar_collapsed",
        "reduced_motion",
        "default_agent_id",
        "notification_prefs",
        "appearance_prefs",
        "accessibility_prefs",
        "privacy_prefs",
    ):
        val = getattr(payload, field)
        if val is not None and getattr(pref, field) != val:
            setattr(pref, field, val)
            changed = True

    if changed:
        await db.commit()
    return _serialize_prefs(pref)


@router.get("/export")
async def export_account_data(actor: ActorContext = Depends(get_current_actor), db: AsyncSession = Depends(get_db)):
    """Export strictly authorised personal data belonging to the signed-in user."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    pref = (await db.execute(select(UserPreference).where(UserPreference.user_id == actor.user.id))).scalar_one_or_none()
    agents = (
        await db.execute(select(Agent).where(Agent.organisation_id.in_(actor.organisation_ids or [uuid.UUID(int=0)])))
    ).scalars().all()
    sessions = (
        await db.execute(select(UserSession).where(UserSession.user_id == actor.user.id).order_by(UserSession.created_at.desc()).limit(20))
    ).scalars().all()
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": _serialize_user(actor.user, actor.organisation_ids).model_dump(mode="json"),
        "preferences": _serialize_prefs(pref) if pref else {},
        "authorised_agents": [
            {"id": str(a.id), "name": a.name, "company_name": a.company_name, "is_simulated": a.is_simulated}
            for a in agents
        ],
        "active_sessions_count": sum(1 for s in sessions if s.revoked_at is None),
    }


@router.delete("/account")
async def delete_own_account(
    payload: AccountDeleteRequest,
    actor: ActorContext = Depends(get_current_actor),
    db: AsyncSession = Depends(get_db),
):
    """Permanently delete the authenticated user account after confirmation & reauthentication."""
    if not actor.user:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User session required.")
    if payload.confirmation_phrase.strip() != "DELETE ACCOUNT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Type 'DELETE ACCOUNT' exactly to confirm permanent account deletion.",
        )
    if actor.user.password_hash:
        if not payload.current_password or not verify_password(payload.current_password, actor.user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Reauthentication failed. Enter your current password to delete your account.",
            )

    uid = actor.user.id
    email = actor.user.email
    db.add(
        AuditLog(
            actor_user_id=None,
            action="user.account_deleted",
            resource_type="user",
            resource_id=str(uid),
            metadata_json={"email": email},
        )
    )
    await delete_user_avatar(db, actor.user)
    await db.execute(delete(UserProfile).where(UserProfile.id == uid))
    await db.commit()
    return {"status": "deleted", "deleted_user_id": str(uid)}
