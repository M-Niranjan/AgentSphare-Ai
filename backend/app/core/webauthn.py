"""Real WebAuthn / Passkey verification using CBOR + COSE + cryptography.

Uses signed stateless HMAC challenge JWTs so verification works identically across
stateless serverless Vercel instances without shared in-memory state.
"""

from __future__ import annotations

import base64
import hashlib
import json
import secrets
import struct
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlparse

import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
from fastapi import HTTPException, status

from app.core.config import get_settings


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64url_decode(data: str) -> bytes:
    pad = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode(data + pad)


# Minimal deterministic CBOR decoder supporting WebAuthn attestationObject & COSE keys
def _read_cbor_uint(buf: bytes, pos: int, info: int) -> tuple[int, int]:
    if info < 24:
        return info, pos
    if info == 24:
        return buf[pos], pos + 1
    if info == 25:
        return struct.unpack(">H", buf[pos : pos + 2])[0], pos + 2
    if info == 26:
        return struct.unpack(">I", buf[pos : pos + 4])[0], pos + 4
    if info == 27:
        return struct.unpack(">Q", buf[pos : pos + 8])[0], pos + 8
    raise ValueError(f"Unsupported CBOR additional info: {info}")


def decode_cbor(buf: bytes, pos: int = 0) -> tuple[Any, int]:
    if pos >= len(buf):
        raise ValueError("Unexpected end of CBOR data")
    initial = buf[pos]
    pos += 1
    major = initial >> 5
    info = initial & 0x1F

    if major == 0:  # unsigned int
        return _read_cbor_uint(buf, pos, info)
    if major == 1:  # negative int
        val, pos = _read_cbor_uint(buf, pos, info)
        return -1 - val, pos
    if major == 2:  # byte string
        length, pos = _read_cbor_uint(buf, pos, info)
        return buf[pos : pos + length], pos + length
    if major == 3:  # text string
        length, pos = _read_cbor_uint(buf, pos, info)
        return buf[pos : pos + length].decode("utf-8"), pos + length
    if major == 4:  # array
        length, pos = _read_cbor_uint(buf, pos, info)
        arr = []
        for _ in range(length):
            item, pos = decode_cbor(buf, pos)
            arr.append(item)
        return arr, pos
    if major == 5:  # map
        length, pos = _read_cbor_uint(buf, pos, info)
        obj: dict[Any, Any] = {}
        for _ in range(length):
            k, pos = decode_cbor(buf, pos)
            v, pos = decode_cbor(buf, pos)
            obj[k] = v
        return obj, pos
    if major == 7:
        if info == 20:
            return False, pos
        if info == 21:
            return True, pos
        if info == 22:
            return None, pos
    raise ValueError(f"Unsupported CBOR major type {major}")


def issue_webauthn_challenge(user_id: Optional[str], rp_id: str, purpose: str) -> tuple[str, str]:
    """Return (challenge_b64url, signed_challenge_token)."""
    settings = get_settings()
    challenge = b64url_encode(secrets.token_bytes(32))
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "challenge": challenge,
            "user_id": user_id,
            "rp_id": rp_id,
            "purpose": purpose,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=5)).timestamp()),
        },
        settings.jwt_secret,
        algorithm=settings.jwt_algorithm,
    )
    return challenge, token


def verify_challenge_token(token: str, expected_purpose: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        claims = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="WebAuthn challenge expired or invalid.") from exc
    if claims.get("purpose") != expected_purpose:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mismatched WebAuthn challenge purpose.")
    return claims


def derive_rp_id(origin_header: Optional[str], host_header: Optional[str]) -> str:
    settings = get_settings()
    if settings.webauthn_rp_id:
        return settings.webauthn_rp_id
    if origin_header:
        parsed = urlparse(origin_header)
        if parsed.hostname:
            return parsed.hostname
    if host_header:
        return host_header.split(":")[0]
    return "localhost"


def _cose_to_pem_and_alg(cose_key: dict[Any, Any]) -> tuple[str, int]:
    kty = cose_key.get(1)
    alg = int(cose_key.get(3, -7))
    if kty == 2:  # EC2 P-256
        crv = cose_key.get(-1)
        x = cose_key.get(-2)
        y = cose_key.get(-3)
        if crv != 1 or not isinstance(x, bytes) or not isinstance(y, bytes):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only EC2 P-256 passkeys are supported.")
        pub_num = ec.EllipticCurvePublicNumbers(
            int.from_bytes(x, "big"),
            int.from_bytes(y, "big"),
            ec.SECP256R1(),
        )
        pem = pub_num.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
        ).decode("ascii")
        return pem, alg
    if kty == 3:  # RSA
        n = cose_key.get(-1)
        e = cose_key.get(-2)
        if not isinstance(n, bytes) or not isinstance(e, bytes):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid RSA COSE key.")
        pub_num = rsa.RSAPublicNumbers(int.from_bytes(e, "big"), int.from_bytes(n, "big"))
        pem = pub_num.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
        ).decode("ascii")
        return pem, alg
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported WebAuthn key type.")


def verify_registration_response(
    *,
    client_data_b64: str,
    attestation_obj_b64: str,
    expected_challenge: str,
    expected_rp_id: str,
) -> tuple[str, str, int, int]:
    """Parse & cryptographically validate navigator.credentials.create() output.

    Returns (credential_id_b64url, public_key_pem, alg, sign_count).
    """
    client_bytes = b64url_decode(client_data_b64)
    client_data = json.loads(client_bytes.decode("utf-8"))
    if client_data.get("type") != "webauthn.create":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid WebAuthn registration type.")
    if client_data.get("challenge") != expected_challenge:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="WebAuthn challenge mismatch.")

    origin_host = urlparse(client_data.get("origin", "")).hostname
    if origin_host and origin_host != expected_rp_id and not origin_host.endswith("." + expected_rp_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="WebAuthn origin mismatch.")

    att_bytes = b64url_decode(attestation_obj_b64)
    att_obj, _ = decode_cbor(att_bytes)
    auth_data: bytes = att_obj.get("authData")
    if not isinstance(auth_data, bytes) or len(auth_data) < 55:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed authenticatorData.")

    rp_id_hash = auth_data[:32]
    if rp_id_hash != hashlib.sha256(expected_rp_id.encode("utf-8")).digest():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="WebAuthn RP ID hash mismatch.")

    flags = auth_data[32]
    if not (flags & 0x01):  # UP (User Present)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User presence check failed.")
    if not (flags & 0x40):  # AT (Attested credential data present)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing attested credential data.")

    sign_count = struct.unpack(">I", auth_data[33:37])[0]
    cred_id_len = struct.unpack(">H", auth_data[53:55])[0]
    cred_id_bytes = auth_data[55 : 55 + cred_id_len]
    cose_bytes = auth_data[55 + cred_id_len :]
    cose_key, _ = decode_cbor(cose_bytes)
    public_key_pem, alg = _cose_to_pem_and_alg(cose_key)
    return b64url_encode(cred_id_bytes), public_key_pem, alg, sign_count


def verify_assertion_response(
    *,
    client_data_b64: str,
    authenticator_data_b64: str,
    signature_b64: str,
    expected_challenge: str,
    expected_rp_id: str,
    public_key_pem: str,
    alg: int,
    stored_sign_count: int,
) -> int:
    """Verify navigator.credentials.get() signature against stored PEM public key."""
    client_bytes = b64url_decode(client_data_b64)
    client_data = json.loads(client_bytes.decode("utf-8"))
    if client_data.get("type") != "webauthn.get" or client_data.get("challenge") != expected_challenge:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid WebAuthn assertion challenge.")

    auth_data = b64url_decode(authenticator_data_b64)
    if len(auth_data) < 37 or auth_data[:32] != hashlib.sha256(expected_rp_id.encode("utf-8")).digest():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="WebAuthn RP ID verification failed.")
    if not (auth_data[32] & 0x01):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Passkey user presence check failed.")

    client_hash = hashlib.sha256(client_bytes).digest()
    signed_data = auth_data + client_hash
    signature = b64url_decode(signature_b64)
    pub_key = serialization.load_pem_public_key(public_key_pem.encode("ascii"))

    try:
        if isinstance(pub_key, ec.EllipticCurvePublicKey):
            pub_key.verify(signature, signed_data, ec.ECDSA(hashes.SHA256()))
        elif isinstance(pub_key, rsa.RSAPublicKey):
            pub_key.verify(signature, signed_data, padding.PKCS1v15(), hashes.SHA256())
        else:
            raise ValueError("Unsupported public key class")
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid passkey cryptographic signature.") from exc

    new_count = struct.unpack(">I", auth_data[33:37])[0]
    if stored_sign_count > 0 and new_count != 0 and new_count <= stored_sign_count:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Passkey clone/replay detected.")
    return new_count
