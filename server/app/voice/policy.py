"""Server-side policy decisions for the existing D-22 authority chain.

This module is a check inside the server link, not a runtime orchestrator.
It never executes actions or treats a model proposal as consent.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4


AUDIT_STATE_KEY = "tool_policy_audit"
MAX_AUDIT_RECORDS = 50
KNOWN_RISKS = frozenset({"low", "medium", "high"})


@dataclass(frozen=True)
class PolicyDecision:
    request_id: str
    decision: str
    risk_level: str
    required_permission: str
    reason: str
    scope: str | None
    verification_status: str

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class AuthorizationRecord:
    request_id: str
    tool: str
    decision: str
    risk_level: str
    required_permission: str
    scope: str | None
    execution_status: str
    verification_status: str
    created_at: str


class RiskClassifier:
    """Use reviewed registry metadata; never infer authority from model-supplied text."""

    def classify(self, metadata: Any) -> str:
        risk = getattr(metadata, "risk_level", None)
        return risk if risk in KNOWN_RISKS else "invalid"


def supports_state(state: object) -> bool:
    """True for the session state a tool really receives: a plain dict, or ADK's `State`, which wraps the session's dict.

    `State` is not a `dict` (it has no `pop` or `del`), so a check for `dict` alone denies every tool in a live session while
    passing every test that builds its context by hand. Every place that reads or writes state goes through this check."""
    return all(callable(getattr(state, name, None)) for name in ("get", "__getitem__", "__setitem__", "__contains__"))


def clear_state_key(state: object, key: str) -> None:
    """Removes `key` from a dict, or empties it on a `State`, which cannot delete. A later `get` sees nothing either way."""
    if isinstance(state, dict):
        state.pop(key, None)
    elif supports_state(state) and key in state:  # type: ignore[operator]
        state[key] = None  # type: ignore[index]


class PermissionPolicy:
    """Resolve the small set of permissions currently represented by the registry."""

    def evaluate(self, permission: str, context: Any) -> tuple[str, str]:
        if context is None or not getattr(getattr(context, "session", None), "id", None):
            return "deny", "A live voice session is required."

        state = getattr(context, "state", None)
        if not supports_state(state):
            return "deny", "Session permission state is unavailable."

        if permission.startswith("extension_write:"):
            extension_id = permission.removeprefix("extension_write:")
            enabled = state.get("enabled_extensions")
            if (
                extension_id
                and isinstance(enabled, (list, tuple))
                and extension_id in enabled
            ):
                return "deny", "Mutating or unclassified MCP tools are denied until a host approval path exists."
            return "deny", "The extension is not enabled for this session."

        if permission.startswith("extension:"):
            extension_id = permission.removeprefix("extension:")
            enabled = state.get("enabled_extensions")
            if (
                extension_id
                and isinstance(enabled, (list, tuple))
                and extension_id in enabled
            ):
                return "allow", "The extension is enabled by this deployment for the active session."
            return "deny", "The extension is not enabled for this session."

        if permission == "voice_session":
            return "allow", "The tool is scoped to the active voice session."

        if permission == "memory_opt_in":
            if state.get("memory_enabled") is True:
                return "allow", "The trusted host identity has enabled identity-scoped memory for this session."
            return "deny", "Persistent memory is not enabled for this session."

        if permission == "active_capture":
            if state.get("capture_source") in {"camera", "screen"}:
                return "allow", "The visitor is actively sharing a capture source."
            return "deny", "An active camera or screen share is required."

        if permission == "active_camera_share":
            if state.get("capture_source") == "camera":
                return "allow", "The visitor is actively sharing the camera."
            return "deny", "An active camera share is required."

        return "deny", "The tool declares an unrecognized permission."


class ConsentManager:
    """Keep consent at the host boundary that actually presents the approval UI.

    A confirmation-required decision permits only dispatching a request to that
    UI. It is not a grant and does not authorize the operation.
    """

    def decision(self, permission_decision: str) -> str:
        return "confirmation_required" if permission_decision == "confirmation_required" else permission_decision


class VerificationPolicy:
    def status(self, metadata: Any) -> str:
        return "pending" if getattr(metadata, "verification_required", False) else "not_required"


class AuditLog:
    """Store a bounded, session-local audit trail without tool arguments or user content."""

    def record(
        self,
        context: Any,
        *,
        metadata: Any,
        decision: PolicyDecision,
        execution_status: str,
    ) -> AuthorizationRecord:
        record = AuthorizationRecord(
            request_id=decision.request_id,
            tool=str(getattr(metadata, "name", "unknown")),
            decision=decision.decision,
            risk_level=decision.risk_level,
            required_permission=decision.required_permission,
            scope=decision.scope,
            execution_status=execution_status,
            verification_status=decision.verification_status,
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        state = getattr(context, "state", None)
        if supports_state(state):
            records = state.get(AUDIT_STATE_KEY)
            records = list(records) if isinstance(records, list) else []
            records.append(asdict(record))
            state[AUDIT_STATE_KEY] = records[-MAX_AUDIT_RECORDS:]
        return record


class PolicyEngine:
    def __init__(self) -> None:
        self.risk = RiskClassifier()
        self.permissions = PermissionPolicy()
        self.consent = ConsentManager()
        self.verification = VerificationPolicy()
        self.audit_log = AuditLog()

    @staticmethod
    def _scope(metadata: Any, arguments: dict[str, Any]) -> str | None:
        # Only action identifiers are recorded; never persist arbitrary arguments.
        for key in ("action", "destination", "command", "move"):
            value = arguments.get(key)
            if isinstance(value, str) and 0 < len(value) <= 80:
                return f"{key}:{value}"
        return None

    def evaluate(self, metadata: Any, context: Any, arguments: dict[str, Any]) -> PolicyDecision:
        risk = self.risk.classify(metadata)
        permission = str(getattr(metadata, "required_permission", ""))
        verification = self.verification.status(metadata)
        request_id = uuid4().hex
        if risk == "invalid":
            return PolicyDecision(request_id, "deny", risk, permission, "The tool risk classification is invalid.", None, verification)

        permission_decision, reason = self.permissions.evaluate(permission, context)
        decision = self.consent.decision(permission_decision)
        if risk == "high" and decision != "confirmation_required":
            decision = "deny"
            reason = "High-risk tools must use the explicit host approval boundary."
        return PolicyDecision(
            request_id=request_id,
            decision=decision,
            risk_level=risk,
            required_permission=permission,
            reason=reason,
            scope=self._scope(metadata, arguments),
            verification_status=verification,
        )

    def evaluate_call(self, name: str, registry: Any, context: Any, arguments: dict[str, Any]) -> PolicyDecision:
        """Decide a call by tool name. A name the registry does not hold is denied, never allowed by default.

        `registry` is duck-typed (`in` and `[name].metadata`) because this module must not import the voice modules."""
        if not isinstance(name, str) or name not in registry:
            return PolicyDecision(uuid4().hex, "deny", "invalid", "", "The tool is not in the tool registry.", None, "not_required")
        return self.evaluate(registry[name].metadata, context, arguments)

    def invalid_arguments(self, metadata: Any) -> PolicyDecision:
        return PolicyDecision(
            request_id=uuid4().hex,
            decision="deny",
            risk_level=self.risk.classify(metadata),
            required_permission=str(getattr(metadata, "required_permission", "")),
            reason="The tool arguments did not match the registered schema.",
            scope=None,
            verification_status=self.verification.status(metadata),
        )

    def audit(self, context: Any, metadata: Any, decision: PolicyDecision, execution_status: str) -> AuthorizationRecord:
        return self.audit_log.record(context, metadata=metadata, decision=decision, execution_status=execution_status)


POLICY_ENGINE = PolicyEngine()
