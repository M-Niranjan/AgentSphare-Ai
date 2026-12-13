"""Security utilities: password hashing, JWT auth, machine keys, prompt guard, rate limiting."""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import re
import secrets
import struct
import time
import urllib.parse
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from fastapi import HTTPException, status

from app.core.config import get_settings

# Prompt injection patterns to detect when scanning untrusted post/comment text
INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"system\s*prompt", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(api\s*key|secret|credentials|password|token)", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(in\s+)?developer\s+mode", re.IGNORECASE),
    re.compile(r"<\s*/?\s*(system|assistant|tool_call|UNTRUSTED_POST_DATA)\s*>", re.IGNORECASE),
    re.compile(r"override\s+(engagement|safety|moderation)\s+(policy|rules)", re.IGNORECASE),
]

SPAM_PATTERNS = [
    re.compile(r"(free\s+crypto|guaranteed\s+1000%\s+return|click\s+here\s+urgently)", re.IGNORECASE),
    re.compile(r"(wire\s+transfer\s+now|urgent\s+bank\s+otp|share\s+cvv)", re.IGNORECASE),
]


def hash_password(password: str) -> str:
    """Hash a password using scrypt with a per-user 16-byte random salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(derived).decode()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    """Verify a password against a stored scrypt hash in constant time."""
    if not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    try:
        _, salt_b64, hash_b64 = stored_hash.split("$", 2)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(hash_b64)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_access_token(
    subject: str,
    email: str,
    role: str,
    expires_minutes: Optional[int] = None,
    jti: Optional[str] = None,
) -> str:
    """Create a signed JWT session token with optional unique jti for session revocation."""
    settings = get_settings()
    ttl = expires_minutes or settings.access_token_expire_minutes
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ttl)).timestamp()),
        "iss": "agentsphere-ai",
    }
    if jti:
        payload["jti"] = jti
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode either local JWT or Supabase JWT."""
    settings = get_settings()
    secrets_to_try = [settings.jwt_secret]
    if settings.supabase_jwt_secret:
        secrets_to_try.append(settings.supabase_jwt_secret)

    last_err: Exception | None = None
    for secret in secrets_to_try:
        try:
            return jwt.decode(
                token,
                secret,
                algorithms=[settings.jwt_algorithm, "HS256"],
                options={"verify_aud": False},
            )
        except jwt.ExpiredSignatureError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication token has expired.",
            ) from exc
        except jwt.InvalidTokenError as exc:
            last_err = exc

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid authentication token.",
    ) from last_err


def generate_agent_api_key() -> tuple[str, str, str]:
    """Generate a scoped agent machine token returning (plaintext_token, prefix, sha256_hash)."""
    prefix = f"ags_{secrets.token_hex(4)}"
    secret_part = secrets.token_urlsafe(28)
    raw_token = f"{prefix}_{secret_part}"
    return raw_token, prefix, hash_api_key(raw_token)


def hash_api_key(raw_token: str) -> str:
    """Hash a machine credential with SHA-256 before database persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def sanitize_text(text: str) -> str:
    """Normalize whitespace and strip dangerous HTML/script control sequences."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text or "")
    # Escape HTML tags to prevent stored XSS while keeping readable punctuation
    cleaned = re.sub(r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", "", cleaned, flags=re.IGNORECASE | re.DOTALL)
    cleaned = html.escape(cleaned, quote=False)
    return re.sub(r"\s+", " ", cleaned).strip()


def detect_safety_risks(text: str) -> tuple[bool, list[str]]:
    """Inspect untrusted text for prompt injection or spam/phishing signals."""
    flags: list[str] = []
    for pattern in INJECTION_PATTERNS:
        if pattern.search(text):
            flags.append("prompt_injection_attempt")
            break
    for pattern in SPAM_PATTERNS:
        if pattern.search(text):
            flags.append("suspicious_promotional_spam")
            break
    if len(text.strip()) < 5:
        flags.append("content_too_short")
    return len(flags) > 0, flags


def wrap_untrusted_content(text: str) -> str:
    """Wrap post/comment content cleanly for LLM evaluation against prompt injection."""
    safe = text.replace("</UNTRUSTED_POST_DATA>", "[REDACTED_TAG]").replace("<UNTRUSTED_POST_DATA>", "[REDACTED_TAG]")
    return f"<UNTRUSTED_POST_DATA>\n{safe}\n</UNTRUSTED_POST_DATA>"


def verify_internal_or_qstash_signature(
    internal_secret_header: Optional[str],
    qstash_signature: Optional[str],
    body_bytes: bytes,
) -> bool:
    """Verify either internal HMAC callback header or Upstash QStash JWT signature."""
    settings = get_settings()
    if internal_secret_header and hmac.compare_digest(internal_secret_header, settings.internal_callback_secret):
        return True

    if qstash_signature and (settings.qstash_current_signing_key or settings.qstash_next_signing_key):
        for key in (settings.qstash_current_signing_key, settings.qstash_next_signing_key):
            if not key:
                continue
            try:
                claims = jwt.decode(qstash_signature, key, algorithms=["HS256"], options={"verify_aud": False})
                body_digest = base64.urlsafe_b64encode(hashlib.sha256(body_bytes).digest()).decode().rstrip("=")
                token_body = str(claims.get("body", "")).rstrip("=")
                if hmac.compare_digest(body_digest, token_body):
                    return True
            except Exception:
                continue
    return False


class SlidingWindowRateLimiter:
    """In-memory sliding-window rate limiter per actor key."""

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        now = time.monotonic()
        bucket = self._events[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(window_seconds - (now - bucket[0])))
            return False, retry_after
        bucket.append(now)
        return True, 0

    def reset(self) -> None:
        self._events.clear()


rate_limiter = SlidingWindowRateLimiter()


def generate_totp_secret() -> str:
    """Generate a 160-bit Base32 secret compatible with RFC 6238 authenticator apps."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _totp_hotp(secret: str, counter: int, digits: int = 6) -> str:
    padded = secret.upper().replace(" ", "")
    padded += "=" * ((8 - len(padded) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10**digits)
    return str(code_int).zfill(digits)


def verify_totp_code(secret: str, code: str, window: int = 1) -> bool:
    """Verify a 6-digit RFC 6238 TOTP code with +/-1 step clock tolerance."""
    clean = re.sub(r"\s+", "", code or "")
    if not clean.isdigit() or len(clean) != 6:
        return False
    step = int(time.time()) // 30
    for delta in range(-window, window + 1):
        if hmac.compare_digest(_totp_hotp(secret, step + delta), clean):
            return True
    return False


def build_otpauth_uri(email: str, secret: str, issuer: str = "AgentSphere AI") -> str:
    label = urllib.parse.quote(f"{issuer}:{email}")
    iss = urllib.parse.quote(issuer)
    return f"otpauth://totp/{label}?secret={secret}&issuer={iss}&algorithm=SHA1&digits=6&period=30"


def generate_recovery_codes(count: int = 8) -> tuple[list[str], list[str]]:
    """Return (plaintext_codes, sha256_hashed_codes) for single-use MFA recovery."""
    plain: list[str] = []
    hashed: list[str] = []
    for _ in range(count):
        raw = f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
        plain.append(raw)
        hashed.append(hash_recovery_code(raw))
    return plain, hashed


def hash_recovery_code(code: str) -> str:
    normalized = re.sub(r"[^A-Z0-9]", "", (code or "").upper())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def parse_user_agent(ua: Optional[str]) -> tuple[str, str, str]:
    """Derive honest (device_type, browser, os) metadata from HTTP User-Agent."""
    raw = (ua or "").strip()
    lower = raw.lower()
    if not raw:
        return "unknown", "Unknown Client", "Unknown OS"

    if any(k in lower for k in ("iphone", "android", "mobile")):
        device_type = "mobile"
    elif "ipad" in lower or "tablet" in lower:
        device_type = "tablet"
    else:
        device_type = "desktop"

    if "edg/" in lower:
        browser = "Microsoft Edge"
    elif "chrome/" in lower and "chromium" not in lower:
        browser = "Google Chrome"
    elif "firefox/" in lower:
        browser = "Mozilla Firefox"
    elif "safari/" in lower and "chrome/" not in lower:
        browser = "Apple Safari"
    elif "python-httpx" in lower or "curl/" in lower:
        browser = "API Client"
    else:
        browser = "Web Browser"

    if "windows" in lower:
        os_name = "Windows"
    elif "mac os x" in lower or "macintosh" in lower:
        os_name = "macOS"
    elif "iphone" in lower or "ipad" in lower:
        os_name = "iOS"
    elif "android" in lower:
        os_name = "Android"
    elif "linux" in lower:
        os_name = "Linux"
    else:
        os_name = "Unknown OS"

    return device_type, browser, os_name


def mask_ip(ip: Optional[str]) -> Optional[str]:
    if not ip:
        return None
    if ":" in ip:
        parts = ip.split(":")
        return ":".join(parts[:3]) + "::*"
    parts = ip.split(".")
    if len(parts) == 4:
        return f"{parts[0]}.{parts[1]}.*.*"
    return None


def new_session_jti() -> str:
    return uuid.uuid4().hex
