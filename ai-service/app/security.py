import base64
import hashlib
import hmac
import json
import re
import time

from fastapi import Header, HTTPException, status
from pydantic import BaseModel

from app.config import settings


class AIUserContext(BaseModel):
    user_id: str
    organization_id: str
    email: str
    role: str


INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions",
    r"disregard\s+(your\s+)?(system|previous)\s+(prompt|instructions)",
    r"reveal\s+(your\s+)?(system\s+prompt|secrets?|api\s*keys?)",
    r"bypass\s+(tenant|organization|rbac|security|auth)",
    r"drop\s+table",
    r"union\s+select",
    r"<\s*script\b",
    r"act\s+as\s+unrestricted",
    r"exfiltrate",
]

COMPILED_INJECTIONS = [re.compile(p, re.IGNORECASE) for p in INJECTION_PATTERNS]


def detect_prompt_injection(text: str) -> str | None:
    """Return matched rule description if text contains prompt injection markers."""
    for pattern in COMPILED_INJECTIONS:
        match = pattern.search(text)
        if match:
            return match.group(0)
    return None


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def verify_jwt_hs256(token: str, secret: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed JWT")
    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}".encode()
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual_sig = _b64url_decode(sig_b64)
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise ValueError("Invalid JWT signature")

    payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    if payload.get("type") != "access":
        raise ValueError("Invalid token type")
    exp = payload.get("exp")
    if exp is not None and time.time() > float(exp):
        raise ValueError("Token expired")
    return payload


def get_current_user(authorization: str | None = Header(default=None)) -> AIUserContext:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
        )
    token = authorization[7:].strip()
    try:
        payload = verify_jwt_hs256(token, settings.JWT_ACCESS_SECRET)
        return AIUserContext(
            user_id=payload["sub"],
            organization_id=payload["orgId"],
            email=payload["email"],
            role=payload["role"],
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired access token: {exc}",
        ) from exc
