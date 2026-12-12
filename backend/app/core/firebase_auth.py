"""Firebase ID Token verification using Google's public X.509 certificates (RS256)."""

from __future__ import annotations

import re
import time
from typing import Any, Optional

import httpx
import jwt
from cryptography.x509 import load_pem_x509_certificate
from fastapi import HTTPException, status

from app.core.config import get_settings

FIREBASE_CERTS_URL = (
    "https://www.googleapis.com/robot/v1/metadata/x509/"
    "securetoken@system.gserviceaccount.com"
)

_certs_cache: dict[str, str] = {}
_certs_expires_at: float = 0.0


async def _fetch_google_x509_certs(force_refresh: bool = False) -> dict[str, str]:
    global _certs_cache, _certs_expires_at
    now = time.time()
    if not force_refresh and _certs_cache and now < _certs_expires_at:
        return _certs_cache

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(FIREBASE_CERTS_URL)
            resp.raise_for_status()
            certs = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to fetch Firebase public signing certificates: {exc}",
        ) from exc

    max_age = 3600
    cache_ctrl = resp.headers.get("Cache-Control", "")
    match = re.search(r"max-age=(\d+)", cache_ctrl)
    if match:
        max_age = max(60, int(match.group(1)))

    _certs_cache = dict(certs)
    _certs_expires_at = now + max_age
    return _certs_cache


async def verify_firebase_id_token(
    id_token: str,
    *,
    certs_override: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    """Verify a Firebase ID token per Google's RS256 specification and return decoded claims."""
    settings = get_settings()
    project_id = settings.firebase_project_id.strip()
    if not project_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Authentication is not configured on the backend (FIREBASE_PROJECT_ID missing).",
        )

    try:
        header = jwt.get_unverified_header(id_token)
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed Firebase ID token.") from exc

    kid = header.get("kid")
    alg = header.get("alg")
    if not kid or alg != "RS256":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Firebase token header.")

    certs = certs_override if certs_override is not None else await _fetch_google_x509_certs()
    pem = certs.get(kid)
    if not pem and certs_override is None:
        certs = await _fetch_google_x509_certs(force_refresh=True)
        pem = certs.get(kid)

    if not pem:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Unknown Firebase signing key ID.")

    try:
        cert_obj = load_pem_x509_certificate(pem.encode("utf-8"))
        public_key = cert_obj.public_key()
        claims = jwt.decode(
            id_token,
            public_key,  # type: ignore[arg-type]
            algorithms=["RS256"],
            audience=project_id,
            issuer=f"https://securetoken.google.com/{project_id}",
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Firebase ID token has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid Firebase ID token: {exc}") from exc

    sub = claims.get("sub")
    if not sub or not isinstance(sub, str):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Firebase token missing subject UID.")

    return claims
