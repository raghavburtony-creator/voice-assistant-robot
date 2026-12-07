"""Host-supplied continuity identity for cross-session Otto state.

The browser cannot set arbitrary WebSocket handshake headers, so the trusted host/deployment
boundary injects these headers before forwarding the upgrade to Otto. The server must only
honour them when CONTINUITY_TRUST_PROXY is enabled. The identity is deliberately kept out of
browser messages, page context, model prompts, logs, and ADK session state.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
from dataclasses import dataclass
from typing import Mapping

CONTINUITY_ENABLED_HEADER = "x-otto-continuity-enabled"
CONTINUITY_IDENTITY_HEADER = "x-otto-continuity-identity"
MAX_CONTINUITY_IDENTITY_CHARS = 256
OWNER_COOKIE_NAME = "otto_owner"
OWNER_COOKIE_SECURE_NAME = "__Host-otto_owner"


@dataclass(frozen=True)
class ContinuityContext:
    """The minimum host boundary data needed by later continuity storage."""

    scope: str
    identity: str
    # The trusted-proxy path keeps today's behaviour (both True). A browser-cookie owner (D-34) has
    # neither until the visitor switches them on, so it is held back from memory and task resume.
    memory_opt_in: bool = True
    tasks_opt_in: bool = True


def from_headers(
    headers: Mapping[str, str],
    *,
    trusted_proxy: bool,
    scope: str,
) -> ContinuityContext | None:
    """Read an opt-in identity from the trusted host/server boundary.

    Missing/disabled continuity deliberately returns None, preserving D-20 same-tab-only
    behaviour. Invalid values are also ignored rather than becoming an identity.
    """
    if not trusted_proxy:
        return None

    enabled = headers.get(CONTINUITY_ENABLED_HEADER, "").strip().lower()
    if enabled not in {"1", "true", "yes"}:
        return None

    identity = headers.get(CONTINUITY_IDENTITY_HEADER, "")
    if not identity or len(identity) > MAX_CONTINUITY_IDENTITY_CHARS:
        return None
    if any(ord(char) < 0x20 or ord(char) == 0x7f for char in identity):
        return None

    clean_scope = scope.strip()
    if not clean_scope:
        return None
    return ContinuityContext(scope=clean_scope, identity=identity)


OWNER_COOKIE_VERSION = "v1"
MAX_OWNER_COOKIE_CHARS = 200
_OWNER_ID = re.compile(r"[0-9a-f]{64}")
_IAT = re.compile(r"0|[1-9][0-9]{0,11}")


def _mac(owner_id: str, iat: int, key: bytes) -> str:
    # shortcut: one signing key, no rotation; add multi-key verification when the secret must rotate
    digest = hmac.new(key, f"{OWNER_COOKIE_VERSION}.{owner_id}.{iat}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def sign_owner_cookie(owner_id: str, iat: int, key: bytes) -> str:
    return f"{OWNER_COOKIE_VERSION}.{owner_id}.{iat}.{_mac(owner_id, iat, key)}"


def parse_owner_cookie(value: str | None, *, key: bytes, now: int, max_age: int) -> tuple[str, int] | None:
    """Return (owner_id, iat) for a genuine, unexpired cookie value, else None."""
    if not key or not value or len(value) > MAX_OWNER_COOKIE_CHARS:
        return None
    parts = value.split(".")
    if len(parts) != 4 or parts[0] != OWNER_COOKIE_VERSION:
        return None
    _, owner_id, iat_text, mac = parts
    if not _OWNER_ID.fullmatch(owner_id) or not _IAT.fullmatch(iat_text):
        return None
    iat = int(iat_text)
    if not hmac.compare_digest(mac.encode(), _mac(owner_id, iat, key).encode()):
        return None
    if iat > now + 300 or now - iat > max_age:
        return None
    return owner_id, iat


def owner_from_cookie(
    cookies: Mapping[str, str],
    *,
    key: bytes,
    scope: str,
    now: int,
    max_age: int,
    names: tuple[str, ...] = (OWNER_COOKIE_SECURE_NAME, OWNER_COOKIE_NAME),
) -> ContinuityContext | None:
    """A browser's anonymous owner from its signed cookie; no memory or task resume until opted in."""
    clean_scope = scope.strip()
    if not clean_scope:
        return None
    for name in names:
        parsed = parse_owner_cookie(cookies.get(name), key=key, now=now, max_age=max_age)
        if parsed:
            return ContinuityContext(clean_scope, parsed[0], memory_opt_in=False, tasks_opt_in=False)
    return None
