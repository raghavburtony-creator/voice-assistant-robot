"""Structured, evidence-aware results for Otto's registered ADK tools.

The gateway validates model arguments, calls the existing checked tool function,
and returns a stable envelope. Result status describes tool execution; verification
is a separate field so a successful request is never confused with a verified effect.
Tool functions remain the enforcement points for runtime authority (D-22).
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import re
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from functools import wraps
from typing import Any, Callable, get_type_hints

from google.adk.tools import FunctionTool, ToolContext
from pydantic import TypeAdapter, ValidationError

from app import telemetry
from app.voice.policy import POLICY_ENGINE, clear_state_key, supports_state
from app.voice.sink import sink


logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ToolMetadata:
    name: str
    family: str
    description: str
    risk_level: str
    required_permission: str
    timeout_seconds: int
    supports_async: bool
    verification_required: bool
    side_effects: tuple[str, ...] = ()
    #: The tool's own `error` text is reviewed to be safe for the model to read (it says how to correct the call). Off by
    #: default: an unreviewed tool's error text is dropped from `data`, and the envelope's `error` carries a code instead.
    model_visible_errors: bool = False


# These are descriptive labels, not a permission system. Existing tool functions,
# browser validation and visitor approval remain authoritative.
TOOL_FAMILIES = frozenset({
    "browser", "files", "screen", "camera",
    "web_research", "memory", "tasks", "extension",
})


_FIRST_PARTY_METADATA: tuple[ToolMetadata, ...] = (
    ToolMetadata("navigate_to", "browser", "Navigate to a known page or reported destination.", "medium", "voice_session", 10, False, False, ("browser_navigation",)),
    ToolMetadata("lead_to", "browser", "Open a site-map page and point at a section on it.", "medium", "voice_session", 10, False, False, ("browser_navigation", "visual_pointer")),
    ToolMetadata("set_accessibility_profile", "browser", "Change how the site looks and how Otto speaks for a need the visitor stated (this visit only).", "low", "voice_session", 5, False, False, ("page_presentation",)),
    ToolMetadata("clear_accessibility_profile", "browser", "Undo an accessibility profile, or all of them.", "low", "voice_session", 5, False, False, ("page_presentation",)),
    ToolMetadata("explain_page", "browser", "Explain a known page and its usage.", "low", "voice_session", 5, False, False),
    ToolMetadata("get_screen_context", "screen", "Read the current page and its reported context.", "low", "voice_session", 5, False, False),
    ToolMetadata("get_perception_context", "camera", "Read metadata from an actively shared camera or screen observation.", "medium", "active_capture", 5, False, False),
    ToolMetadata("run_command", "browser", "Run a command from the app's known command list.", "medium", "voice_session", 10, False, False, ("browser_command",)),
    ToolMetadata("show_target", "browser", "Point to a target reported by the current page.", "low", "voice_session", 10, False, False, ("visual_pointer",)),
    ToolMetadata("start_guided_task", "tasks", "Start a task reported by the current page.", "medium", "voice_session", 10, False, False, ("guided_task_start",)),
    ToolMetadata("move_guided_task", "tasks", "Move or stop the currently running guided task.", "medium", "voice_session", 10, False, False, ("guided_task_control",)),
    ToolMetadata("show_card", "browser", "Show bounded plain text in the voice panel.", "low", "voice_session", 5, False, False, ("voice_panel_card",)),
    ToolMetadata("get_background_tasks", "tasks", "Read the status of the server's background tasks.", "low", "voice_session", 5, False, False),
    ToolMetadata("start_project_research", "tasks", "Start a background search of the allow-listed project documentation; the answer arrives on a card.", "low", "voice_session", 5, False, False, ("background_task",)),
    ToolMetadata("notice_environmental_observation", "camera", "Propose a bounded attention event from a fresh, actively shared camera frame.", "medium", "active_camera_share", 5, False, True, ("awareness_event_proposal",)),
    ToolMetadata("propose_memory", "memory", "Ask the visitor to confirm saving one fact they explicitly asked Otto to remember.", "medium", "memory_opt_in", 5, False, False, ("memory_proposal",)),
    ToolMetadata("recall_memory", "memory", "Recall the active owner's bounded, non-sensitive saved memories.", "low", "memory_opt_in", 5, False, False),
    ToolMetadata("search_memory", "memory", "Search the active owner's saved memories using full-text search.", "low", "memory_opt_in", 5, False, False),
    ToolMetadata("propose_memory_update", "memory", "Ask the visitor to approve an update to an existing model-editable memory.", "medium", "memory_opt_in", 5, False, False, ("memory_proposal",)),
    ToolMetadata("propose_memory_forget", "memory", "Ask the visitor to approve forgetting one existing memory.", "medium", "memory_opt_in", 5, False, False, ("memory_proposal",)),
    ToolMetadata("search_project_knowledge", "web_research", "Search the allow-listed public project documentation and return source-backed reference excerpts.", "low", "voice_session", 5, True, False),
    ToolMetadata("search_site", "web_research", "Search the site's own reviewed text and FAQ and return a few excerpts.", "low", "voice_session", 5, False, False),
)

# Every tool above is first-party, and its error strings are written for the model to read.
TOOL_METADATA: tuple[ToolMetadata, ...] = tuple(replace(item, model_visible_errors=True) for item in _FIRST_PARTY_METADATA)


@dataclass(frozen=True)
class RegisteredTool:
    metadata: ToolMetadata
    function: Callable[..., Any]
    input_schema: dict[str, Any]
    output_schema: dict[str, Any]


class ToolRegistry:
    """Immutable name-to-tool registry plus the validated ADK gateway."""

    def __init__(
        self,
        functions: tuple[Callable[..., Any], ...] | list[Callable[..., Any]],
        *,
        additional_tools: tuple[tuple[ToolMetadata, Callable[..., Any]], ...] | list[tuple[ToolMetadata, Callable[..., Any]]] = (),
    ) -> None:
        by_name = {fn.__name__: fn for fn in functions}
        if len(by_name) != len(functions):
            raise ValueError("Tool function names must be unique")
        metadata_by_name = {item.name: item for item in TOOL_METADATA}
        if len(metadata_by_name) != len(TOOL_METADATA):
            raise ValueError("Tool metadata names must be unique")
        if set(by_name) != set(metadata_by_name):
            missing = sorted(set(by_name) - set(metadata_by_name))
            stale = sorted(set(metadata_by_name) - set(by_name))
            raise ValueError(f"Tool registry mismatch; missing metadata={missing}, missing functions={stale}")

        # The built-in function/metadata parity remains exact. Runtime extensions are
        # appended only by the bridge. Read-only tools are low-risk; high-risk MCP tools
        # may be registered only with the dedicated extension_write permission, which
        # PermissionPolicy categorically denies before the callback can run.
        for metadata, function in additional_tools:
            if not isinstance(metadata, ToolMetadata) or not callable(function):
                raise ValueError("Additional tools need valid metadata and a callable")
            name = metadata.name
            if name != getattr(function, "__name__", None) or name in by_name:
                raise ValueError("Additional tool names must be unique and match their function")

            permission = metadata.required_permission
            permission_match = (
                re.fullmatch(r"(extension|extension_write):([a-z][a-z0-9_-]{0,23})", permission)
                if isinstance(permission, str) else None
            )
            if permission_match is None:
                raise ValueError("Additional tools need a namespaced extension permission")
            permission_kind, extension_id = permission_match.groups()
            expected_prefix = "ext_" + extension_id.replace("-", "_") + "_"
            namespaced = (
                name.startswith(expected_prefix)
                and re.fullmatch(r"ext_[a-z][a-z0-9_]{0,23}_[a-z][a-z0-9_]{0,31}", name)
            )
            readonly_metadata = (
                permission_kind == "extension"
                and metadata.risk_level == "low"
                and metadata.side_effects == ()
            )
            denied_write_metadata = (
                permission_kind == "extension_write"
                and metadata.risk_level == "high"
                and metadata.side_effects == ("external_mutation",)
            )
            if (
                metadata.family != "extension"
                or not namespaced
                or not (readonly_metadata or denied_write_metadata)
                or metadata.verification_required
                or not metadata.supports_async
                or not inspect.iscoroutinefunction(function)
                or isinstance(metadata.timeout_seconds, bool)
                or not isinstance(metadata.timeout_seconds, int)
                or not 1 <= metadata.timeout_seconds <= 10
            ):
                raise ValueError("Extensions may register only bounded, policy-gated async tools")
            by_name[name] = function
            metadata_by_name[name] = metadata

        self._tools = {
            name: RegisteredTool(
                metadata=metadata_by_name[name],
                function=fn,
                input_schema=self._input_schema(fn),
                output_schema=self._output_schema(),
            )
            for name, fn in by_name.items()
        }

    @staticmethod
    def _input_schema(function: Callable[..., Any]) -> dict[str, Any]:
        signature = inspect.signature(function)
        hints = get_type_hints(function)
        properties: dict[str, Any] = {}
        required: list[str] = []
        for name, parameter in signature.parameters.items():
            if name == "tool_context":
                continue
            annotation = hints.get(name, parameter.annotation)
            if annotation is inspect.Parameter.empty:
                raise TypeError(f"{function.__name__}.{name} needs an input annotation")
            properties[name] = TypeAdapter(annotation).json_schema()
            if parameter.default is inspect.Parameter.empty:
                required.append(name)
        return {
            "type": "object",
            "properties": properties,
            "required": required,
            "additionalProperties": False,
        }

    @staticmethod
    def _output_schema() -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "status": {"type": "string", "enum": ["success", "error", "pending"]},
                "data": {"type": "object"},
                "policy": {
                    "type": "object",
                    "properties": {
                        "request_id": {"type": "string"},
                        "decision": {"type": "string", "enum": ["allow", "confirmation_required", "deny"]},
                        "risk_level": {"type": "string", "enum": ["low", "medium", "high", "invalid"]},
                        "required_permission": {"type": "string"},
                        "reason": {"type": "string"},
                        "scope": {"type": ["string", "null"]},
                        "verification_status": {"type": "string", "enum": ["pending", "not_required"]},
                    },
                    "required": ["request_id", "decision", "risk_level", "required_permission", "reason", "scope", "verification_status"],
                    "additionalProperties": False,
                },
                "evidence": {"type": "array", "items": {"type": "object"}},
                "provenance": {"type": "object"},
                "verification": {
                    "type": "object",
                    "properties": {
                        "required": {"type": "boolean"},
                        "status": {"type": "string", "enum": ["not_required", "pending", "passed", "failed", "not_run"]},
                        "details": {"type": ["string", "null"]},
                    },
                    "required": ["required", "status", "details"],
                    "additionalProperties": False,
                },
                "error": {"type": ["object", "null"]},
                "timestamps": {
                    "type": "object",
                    "properties": {
                        "started_at": {"type": "string", "format": "date-time"},
                        "completed_at": {"type": "string", "format": "date-time"},
                    },
                    "required": ["started_at", "completed_at"],
                    "additionalProperties": False,
                },
                "side_effects": {"type": "array", "items": {"type": "string"}},
            },
            "required": [
                "status", "data", "policy", "evidence", "provenance", "verification",
                "error", "timestamps", "side_effects",
            ],
            "additionalProperties": False,
        }

    def __contains__(self, name: str) -> bool:
        return name in self._tools

    def __getitem__(self, name: str) -> RegisteredTool:
        return self._tools[name]

    def names(self) -> frozenset[str]:
        return frozenset(self._tools)

    def metadata(self) -> tuple[ToolMetadata, ...]:
        return tuple(item.metadata for item in self._tools.values())

    @staticmethod
    def _timestamp() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    @classmethod
    def _envelope(
        cls,
        *,
        metadata: ToolMetadata,
        status: str,
        data: dict[str, Any] | None,
        started_at: str,
        evidence: list[dict[str, Any]] | None = None,
        provenance: dict[str, Any] | None = None,
        verification: dict[str, Any] | None = None,
        error: dict[str, str] | None = None,
        policy: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        completed_at = cls._timestamp()
        return {
            "status": status,
            "data": data or {},
            "policy": policy or {},
            "evidence": evidence or [],
            "provenance": provenance or {"tool": metadata.name, "source": "registered_tool"},
            "verification": verification or {
                "required": metadata.verification_required,
                "status": "pending" if status == "success" and metadata.verification_required else (
                    "not_run" if status == "error" and metadata.verification_required else "not_required"
                ),
                "details": None,
            },
            "error": error,
            "timestamps": {"started_at": started_at, "completed_at": completed_at},
            "side_effects": list(metadata.side_effects),
        }

    @classmethod
    def _gateway(cls, function: Callable[..., Any], metadata: ToolMetadata) -> Callable[..., Any]:
        signature = inspect.signature(function)
        hints = get_type_hints(function)
        validators = {
            name: TypeAdapter(hints.get(name, parameter.annotation))
            for name, parameter in signature.parameters.items()
            if name != "tool_context" and parameter.annotation is not inspect.Parameter.empty
        }
        # ADK injects ToolContext by type, not just by the conventional parameter name.
        # Extension callbacks never see this object; only this gateway receives it for policy checks.
        if "tool_context" in signature.parameters and hints.get("tool_context") is object:
            signature = signature.replace(parameters=[
                parameter.replace(annotation=ToolContext) if parameter.name == "tool_context" else parameter
                for parameter in signature.parameters.values()
            ])
        is_async = inspect.iscoroutinefunction(function)

        def prepare(args: tuple[Any, ...], kwargs: dict[str, Any], started_at: str):
            # The tool's registered name only: its arguments come from the model and never reach telemetry (D-38).
            telemetry.event("tool.proposed", tool=metadata.name)
            context = None
            try:
                bound = signature.bind(*args, **kwargs)
                bound.apply_defaults()
                context = bound.arguments.get("tool_context")
                for name, validator in validators.items():
                    if name in bound.arguments:
                        bound.arguments[name] = validator.validate_python(bound.arguments[name])
            except (TypeError, ValidationError):
                if context is None:
                    try:
                        context = signature.bind_partial(*args, **kwargs).arguments.get("tool_context")
                    except TypeError:
                        context = kwargs.get("tool_context")
                decision = POLICY_ENGINE.invalid_arguments(metadata)
                telemetry.tool_decided(metadata.name, decision.decision, decision.risk_level, decision.request_id)
                POLICY_ENGINE.audit(context, metadata, decision, "denied")
                return cls._envelope(
                    metadata=metadata, status="error", data={}, started_at=started_at,
                    error={"code": "invalid_arguments", "message": "Tool arguments did not match the declared schema."},
                    policy=decision.as_dict(),
                )

            context = bound.arguments.get("tool_context")
            decision = POLICY_ENGINE.evaluate(metadata, context, bound.arguments)
            telemetry.tool_decided(metadata.name, decision.decision, decision.risk_level, decision.request_id)
            if decision.decision == "deny":
                POLICY_ENGINE.audit(context, metadata, decision, "denied")
                return cls._envelope(
                    metadata=metadata, status="error", data={}, started_at=started_at,
                    error={"code": "permission_denied", "message": "The tool request was not permitted by session policy."},
                    policy=decision.as_dict(),
                )
            if decision.decision == "confirmation_required":
                # Nothing runs while the visitor has not answered. The bridge sends the question; the model asks again after.
                POLICY_ENGINE.audit(context, metadata, decision, "awaiting_confirmation")
                sink.put(context.session.id, {"approval_request": {"request_id": decision.request_id, "tool_label": metadata.description[:80]}})
                return cls._envelope(
                    metadata=metadata, status="pending", data={"approval_request_id": decision.request_id}, started_at=started_at,
                    policy=decision.as_dict(),
                )
            state = getattr(context, "state", None)
            previous_policy = state.get("_active_policy_decision") if supports_state(state) else None
            if supports_state(state):
                state["_active_policy_decision"] = decision.as_dict()
            return bound, context, decision, state, previous_policy

        def restore(state: Any, previous_policy: Any) -> None:
            if supports_state(state):
                if previous_policy is None:
                    clear_state_key(state, "_active_policy_decision")
                else:
                    state["_active_policy_decision"] = previous_policy

        def failed(context: Any, decision: Any, started_at: str, exc: BaseException) -> dict[str, Any]:
            # Log only the tool name and exception class; never exception text or arguments.
            logger.error("Registered tool %s raised %s", metadata.name, type(exc).__name__)
            POLICY_ENGINE.audit(context, metadata, decision, "failed")
            return cls._envelope(
                metadata=metadata, status="error", data={}, started_at=started_at,
                error={"code": "tool_execution_error", "message": "The tool could not complete its operation."},
                policy=decision.as_dict(),
            )

        def finish(raw_result: Any, context: Any, decision: Any, started_at: str) -> dict[str, Any]:
            result = raw_result if isinstance(raw_result, dict) else {"value": raw_result}
            failed_result = (
                result.get("ok") is False
                or result.get("accepted") is False
                or "error" in result
            )
            supplied_verification = result.get("verification")
            verification = None
            if isinstance(supplied_verification, dict):
                verification_status = supplied_verification.get("status")
                if verification_status in {"not_required", "pending", "passed", "failed", "not_run"}:
                    verification = {
                        "required": metadata.verification_required,
                        "status": verification_status,
                        "details": supplied_verification.get("details") if isinstance(supplied_verification.get("details"), str) else None,
                    }

            evidence = result.get("evidence") if isinstance(result.get("evidence"), list) else []
            provenance = result.get("provenance") if isinstance(result.get("provenance"), dict) else None
            execution_status = (
                "failed" if failed_result else
                "returned"
            )
            POLICY_ENGINE.audit(context, metadata, decision, execution_status)
            return cls._envelope(
                metadata=metadata,
                status="error" if failed_result else "success",
                # An unreviewed tool's error text may be internal detail; the envelope carries a safe code instead.
                data={k: v for k, v in result.items() if k != "error"} if failed_result and not metadata.model_visible_errors else result,
                started_at=started_at,
                evidence=evidence,
                provenance=provenance,
                verification=verification,
                error=(
                    {"code": "tool_execution_failed", "message": "The tool reported that its operation was not completed."}
                    if failed_result else None
                ),
                policy=decision.as_dict(),
            )

        if is_async:
            @wraps(function)
            async def async_call(*args: Any, **kwargs: Any) -> dict[str, Any]:
                started_at = cls._timestamp()
                prepared = prepare(args, kwargs, started_at)
                if isinstance(prepared, dict):
                    return prepared
                bound, context, decision, state, previous_policy = prepared
                try:
                    raw_result = await asyncio.wait_for(
                        function(*bound.args, **bound.kwargs),
                        timeout=metadata.timeout_seconds,
                    )
                except asyncio.CancelledError:
                    POLICY_ENGINE.audit(context, metadata, decision, "cancelled")
                    raise
                except Exception as exc:
                    return failed(context, decision, started_at, exc)
                finally:
                    restore(state, previous_policy)
                return finish(raw_result, context, decision, started_at)

            async_call.__signature__ = signature  # type: ignore[attr-defined]
            annotations = dict(getattr(async_call, "__annotations__", {}))
            if "tool_context" in signature.parameters:
                annotations["tool_context"] = ToolContext
            async_call.__annotations__ = annotations
            return async_call

        @wraps(function)
        def call(*args: Any, **kwargs: Any) -> dict[str, Any]:
            started_at = cls._timestamp()
            prepared = prepare(args, kwargs, started_at)
            if isinstance(prepared, dict):
                return prepared
            bound, context, decision, state, previous_policy = prepared
            try:
                raw_result = function(*bound.args, **bound.kwargs)
            except Exception as exc:
                return failed(context, decision, started_at, exc)
            finally:
                restore(state, previous_policy)
            return finish(raw_result, context, decision, started_at)

        # ADK derives the function declaration from the callable signature.
        call.__signature__ = signature  # type: ignore[attr-defined]
        annotations = dict(getattr(call, "__annotations__", {}))
        if "tool_context" in signature.parameters:
            annotations["tool_context"] = ToolContext
        call.__annotations__ = annotations
        return call

    def before_tool_callback(self, tool: Any, args: dict[str, Any], tool_context: Any) -> dict[str, Any] | None:
        """ADK `before_tool_callback`: answers a call to a name this registry does not hold (a model-invented tool) with a denial.

        A registered tool returns None and goes on to its own gateway, which runs the full policy check."""
        name = getattr(tool, "name", None)
        if isinstance(name, str) and name in self:
            return None
        decision = POLICY_ENGINE.evaluate_call(name, self, tool_context, args if isinstance(args, dict) else {})
        # The invented name is model output: it is never logged, only counted as "unregistered" (D-38).
        telemetry.tool_decided("unregistered", decision.decision, decision.risk_level, decision.request_id)
        telemetry.tool_finished("unregistered", decision.decision, "denied", decision.request_id)
        logger.warning("Denied a call to an unregistered tool")
        return {
            "status": "error", "data": {}, "policy": decision.as_dict(), "evidence": [], "provenance": {}, "verification": {},
            "error": {"code": "permission_denied", "message": "The tool request was not permitted by session policy."},
        }

    def adk_tools(self) -> tuple[FunctionTool, ...]:
        """Build the ADK adapters from this registry; no parallel tool list exists."""
        return tuple(
            FunctionTool(self._gateway(item.function, item.metadata))
            for item in self._tools.values()
        )
