"""Host-supplied continuity identity for cross-session Otto state.

The browser cannot set arbitrary WebSocket handshake headers, so the trusted host/deployment
boundary injects these headers before forwarding the upgrade to Otto. The server must only
honour them when CONTINUITY_TRUST_PROXY is enabled. The identity is deliberately kept out of
browser messages, page context, model prompts, logs, and ADK session state.
"""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import re
import secrets
import threading
import time
from typing import Mapping

CONTINUITY_ENABLED_HEADER = "x-otto-continuity-enabled"
CONTINUITY_IDENTITY_HEADER = "x-otto-continuity-identity"
MAX_CONTINUITY_IDENTITY_CHARS = 256
NATIVE_SESSION_SUBPROTOCOL_PREFIX = "otto-session."
NATIVE_SESSION_TICKET_TTL_SECONDS = 30
MAX_PENDING_NATIVE_SESSION_TICKETS = 256
_NATIVE_IDENTITY = re.compile(r"[0-9a-f]{64}\Z")


@dataclass(frozen=True)
class ContinuityContext:
    """The minimum host boundary data needed by later continuity storage."""

    scope: str
    identity: str
    # Native desktop identity establishes owner scope only; memory needs separate consent.
    memory_opt_in: bool = True


class NativeSessionTicketStore:
    """In-memory, single-use tickets for binding a local Tauri WebSocket to its owner.

    Only a SHA-256 digest of the opaque ticket is retained. The stable identity is
    returned only to the server-side continuity boundary after one successful consume.
    """

    def __init__(self, *, max_pending: int = MAX_PENDING_NATIVE_SESSION_TICKETS) -> None:
        self.max_pending = max_pending
        self._tickets: dict[str, tuple[str, str, float]] = {}
        self._lock = threading.Lock()

    def issue(self, scope: str, identity: str, *, now: float | None = None) -> str:
        clean_scope = scope.strip() if isinstance(scope, str) else ""
        if not clean_scope or not isinstance(identity, str) or not _NATIVE_IDENTITY.fullmatch(identity):
            raise ValueError("A valid native owner identity and scope are required")
        current = time.monotonic() if now is None else now
        token = secrets.token_urlsafe(32)
        digest = hashlib.sha256(token.encode("ascii")).hexdigest()
        with self._lock:
            self._purge(current)
            if len(self._tickets) >= self.max_pending:
                raise RuntimeError("Native session ticket capacity reached")
            self._tickets[digest] = (clean_scope, identity, current + NATIVE_SESSION_TICKET_TTL_SECONDS)
        return token

    def _purge(self, current: float) -> None:
        expired = [key for key, (_, _, expires) in self._tickets.items() if expires <= current]
        for key in expired:
            self._tickets.pop(key, None)

    def consume(self, token: str, scope: str, *, now: float | None = None) -> ContinuityContext | None:
        if not isinstance(token, str) or not token or not isinstance(scope, str) or not scope.strip():
            return None
        if len(token) > 128 or any(char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in token):
            return None
        digest = hashlib.sha256(token.encode("ascii")).hexdigest()
        current = time.monotonic() if now is None else now
        with self._lock:
            entry = self._tickets.pop(digest, None)  # consume before validating; every attempt is one-use
            self._purge(current)
        if entry is None:
            return None
        ticket_scope, identity, expires = entry
        if expires <= current or ticket_scope != scope.strip():
            return None
        return ContinuityContext(scope=ticket_scope, identity=identity, memory_opt_in=False)

    def consume_subprotocols(self, protocols: object, scope: str) -> tuple[ContinuityContext | None, str | None, bool]:
        """Return (identity, selected protocol, ticket_was_present).

        A malformed, replayed, expired or mixed ticket protocol is rejected by the
        caller; connections without this protocol may still use the trusted-proxy path.
        """
        if not isinstance(protocols, list) or any(not isinstance(item, str) for item in protocols):
            return None, None, False
        candidates = [item for item in protocols if item.startswith(NATIVE_SESSION_SUBPROTOCOL_PREFIX)]
        if not candidates:
            return None, None, False
        if len(protocols) != 1 or len(candidates) != 1:
            return None, None, True
        protocol = candidates[0]
        token = protocol.removeprefix(NATIVE_SESSION_SUBPROTOCOL_PREFIX)
        identity = self.consume(token, scope)
        return identity, protocol, True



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
