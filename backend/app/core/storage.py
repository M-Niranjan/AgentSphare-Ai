"""Persistent profile avatar validation and storage service.

Supports JPEG, PNG, and WebP validated by magic bytes (not file extension alone)
with configurable maximum size (default 5 MB). Uses Supabase Storage when configured,
and otherwise persists compressed image bytes inside PostgreSQL/SQLite `user_avatars`
so serverless Vercel deployments never depend on ephemeral local disk.
"""

from __future__ import annotations

import hashlib
import uuid
from typing import Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.models import UserAvatar, UserProfile


ALLOWED_AVATAR_MIMES = {"image/jpeg", "image/png", "image/webp"}


def detect_and_validate_image(data: bytes, declared_mime: Optional[str] = None) -> str:
    """Inspect magic bytes and size limit; returns verified canonical MIME type."""
    settings = get_settings()
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded image file is empty.")
    if len(data) > settings.max_avatar_upload_bytes:
        max_mb = round(settings.max_avatar_upload_bytes / (1024 * 1024), 1)
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Profile photograph exceeds the {max_mb} MB size limit.",
        )

    detected: Optional[str] = None
    if data.startswith(b"\xff\xd8\xff"):
        detected = "image/jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        detected = "image/png"
    elif len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        detected = "image/webp"

    if detected not in ALLOWED_AVATAR_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image content. Only valid JPEG, PNG, and WebP images are accepted.",
        )
    if declared_mime and declared_mime.lower() not in ALLOWED_AVATAR_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Please choose JPEG, PNG, or WebP.",
        )
    return detected


async def save_user_avatar(
    db: AsyncSession,
    user: UserProfile,
    image_bytes: bytes,
    declared_mime: Optional[str],
    public_api_base: str,
) -> str:
    """Validate and persistently store avatar bytes, returning the updated avatar URL."""
    mime_type = detect_and_validate_image(image_bytes, declared_mime)
    etag = hashlib.sha256(image_bytes).hexdigest()[:16]
    settings = get_settings()

    # Optional Supabase Storage upload when service credentials are configured
    if settings.supabase_url and settings.supabase_service_role_key:
        ext = "jpg" if mime_type == "image/jpeg" else ("png" if mime_type == "image/png" else "webp")
        object_path = f"{user.id}/avatar.{ext}"
        supa_base = settings.supabase_url.rstrip("/")
        upload_url = f"{supa_base}/storage/v1/object/avatars/{object_path}"
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_role_key}",
            "apikey": settings.supabase_service_role_key,
            "Content-Type": mime_type,
            "x-upsert": "true",
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(upload_url, content=image_bytes, headers=headers)
                if resp.status_code in (200, 201):
                    public_url = f"{supa_base}/storage/v1/object/public/avatars/{object_path}?v={etag}"
                    user.avatar_url = public_url
                    return public_url
        except Exception:
            # Fall back to persistent DB media table cleanly if bucket is absent
            pass

    existing = (await db.execute(select(UserAvatar).where(UserAvatar.user_id == user.id))).scalar_one_or_none()
    if existing:
        existing.mime_type = mime_type
        existing.image_bytes = image_bytes
        existing.etag = etag
    else:
        db.add(UserAvatar(user_id=user.id, mime_type=mime_type, image_bytes=image_bytes, etag=etag))

    avatar_url = f"{public_api_base.rstrip('/')}/api/v1/auth/avatar/{user.id}?v={etag}"
    user.avatar_url = avatar_url
    return avatar_url


async def delete_user_avatar(db: AsyncSession, user: UserProfile) -> None:
    """Remove stored avatar bytes and clear user profile photo URL."""
    settings = get_settings()
    if settings.supabase_url and settings.supabase_service_role_key and user.avatar_url and settings.supabase_url in user.avatar_url:
        supa_base = settings.supabase_url.rstrip("/")
        headers = {
            "Authorization": f"Bearer {settings.supabase_service_role_key}",
            "apikey": settings.supabase_service_role_key,
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            for ext in ("jpg", "png", "webp"):
                try:
                    await client.delete(f"{supa_base}/storage/v1/object/avatars/{user.id}/avatar.{ext}", headers=headers)
                except Exception:
                    pass

    await db.execute(delete(UserAvatar).where(UserAvatar.user_id == user.id))
    user.avatar_url = None


async def get_stored_avatar(db: AsyncSession, user_id: uuid.UUID) -> Optional[UserAvatar]:
    return (await db.execute(select(UserAvatar).where(UserAvatar.user_id == user_id))).scalar_one_or_none()
