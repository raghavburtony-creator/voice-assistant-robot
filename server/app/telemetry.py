"""Correlated, privacy-safe telemetry for the voice session (D-38): one `session` id and one `turn` id on every event.

What this records, and the one rule: **only identifiers, closed enums, counts and timings.** Never a transcript, a tool
argument, page context, a memory record, a card, a URL or an exception message. That is enforced here, not by convention:

- an event name must be in `EVENTS`, or it is dropped;
- each field must be in `FIELDS` and pass its check (a closed set, a fixed pattern, or a bounded number), or the field is
  dropped and counted in `dropped_fields()`. A string that fits no pattern never gets out, so model text cannot leak by
  accident through a new call site.

Three outputs, all optional, all fed by `event()`:

1. **Logs.** The `otto.events` logger. `JsonFormatter` (LOG_FORMAT=json) writes one JSON object per line; any log line
   written while a session is bound also carries its `session` and `turn`.
2. **Traces.** One OpenTelemetry span per *turn* (not per conversation: a 10-minute span is the wrong shape), with each event
   as a span event and `otto.session` as an attribute. Through the OpenTelemetry API only: with no provider configured
   (the default) every call is a no-op.
3. **Metrics.** OpenTelemetry instruments named `otto.*`. Never labelled by session or turn: labels are closed enums only,
   so the number of series stays bounded.

`setup_exporters()` turns export on (OTEL_ENABLED). Otto's providers are private (never the global ones), so ADK's spans
never reach Otto's exporter; a scope filter guards that again, and ADK's message-content capture is switched off as well,
because ADK records prompts and tool arguments in its spans by default (google-adk 2.13.0, telemetry/context.py).

Correlation crosses asyncio tasks through a mutable `Trace` held in a ContextVar: route binds it before the pumps start, so
every pump task and every task ADK starts inherits the same object.
"""
from __future__ import annotations

import contextvars
import json
import logging
import os
import re
import secrets
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any, Callable

from opentelemetry import context as otel_context, metrics, trace

logger = logging.getLogger("otto.events")
SCOPE = "otto"

#: Every event the server or the browser may record. Browser events arrive as `client.*` (route.py docstring, "telemetry").
EVENTS = frozenset({
    "session.refused", "session.open", "session.close", "session.error",
    "turn.start", "turn.first_audio", "turn.end",
    "tool.proposed", "policy.decided", "tool.finished",
    "action.sent", "lead.section_missing", "lead.section_hidden",
    "client.action_verified", "client.action_rejected", "client.playback_started", "client.playback_finished",
})
CLIENT_EVENTS = frozenset(e.removeprefix("client.") for e in EVENTS if e.startswith("client."))

_ID = re.compile(r"[0-9a-f]{8,32}")
_NAME = re.compile(r"[a-z][a-z0-9_]{0,47}")
#: Extension tools are `ext_<id>_<spec>` (extensions.py): longer, and ids may hold "-".
_TOOL = re.compile(r"[a-z][a-z0-9_-]{0,63}")
_TYPE_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,63}")
_LANGUAGE = re.compile(r"[a-z]{2,3}(-[A-Z]{2})?")


def _one_of(*values: str) -> Callable[[object], bool]:
    allowed = frozenset(values)
    return lambda v: isinstance(v, str) and v in allowed


def _matches(pattern: re.Pattern[str]) -> Callable[[object], bool]:
    return lambda v: isinstance(v, str) and pattern.fullmatch(v) is not None


def _count(limit: int) -> Callable[[object], bool]:
    return lambda v: type(v) is int and 0 <= v <= limit


def _millis(v: object) -> bool:
    return type(v) in (int, float) and 0 <= v <= 86_400_000


#: The allow-list. A field not named here never leaves the process.
FIELDS: dict[str, Callable[[object], bool]] = {
    "reason": _one_of("origin", "not_configured", "busy", "rate_limited", "bad_start",
                      "closed", "service_ended", "time_limit", "turn_limit", "upstream"),
    "input": _one_of("voice", "text"),
    "outcome": _one_of("complete", "interrupted", "abandoned"),
    "decision": _one_of("allow", "confirmation_required", "deny"),
    "risk": _one_of("low", "medium", "high", "invalid", "none"),
    "status": _one_of("returned", "failed", "denied", "awaiting_confirmation", "cancelled"),
    # Tool names come from the registry, but a pattern still guards them. Action names are the closed set the server emits
    # (tools.py, session/continuity_flow.py) and the browser's messageSchema accepts; a browser report cannot choose another.
    "tool": _matches(_TOOL),
    "action": _one_of("navigate", "command", "guide", "task", "task_move", "task_resume", "card"),
    "request": _matches(_ID),
    "language": _matches(_LANGUAGE),
    "detail": _one_of("short", "detailed"),
    "error_type": _matches(_TYPE_NAME),
    "turns": _count(100_000),
    "duration_ms": _millis,
    "latency_ms": _millis,
}


@dataclass
class Trace:
    """One conversation's correlation state. Mutable and shared by reference across the session's tasks."""
    session: str = field(default_factory=lambda: secrets.token_hex(8))
    turn: str | None = None
    turn_input: str | None = None
    turns: int = 0
    turn_started: float = 0.0
    first_audio_seen: bool = False
    #: A new turn replaced a reply still under way: its late audio, actions, interrupted or turn_complete belong to that reply.
    replaced_reply: bool = False
    span: Any = None
    opened: float = field(default_factory=time.monotonic)
    #: Browser reports left for this session: a client cannot flood the metrics.
    client_budget: int = 500
    #: Turns that ended, so a late client event can still be matched; bounded.
    recent_turns: "OrderedDict[str, None]" = field(default_factory=OrderedDict)


#: Otto's own providers. None: the global (no-op unless a host configured one). Never set as global here.
_tracer_provider: Any = None
_meter_provider: Any = None


def use_providers(tracer_provider: Any = None, meter_provider: Any = None) -> None:
    """Points Otto's spans and metrics at these providers (setup_exporters, or a test's in-memory ones)."""
    global _tracer_provider, _meter_provider, _instruments
    _tracer_provider, _meter_provider, _instruments = tracer_provider, meter_provider, None


def _tracer() -> Any:
    return (_tracer_provider or trace.get_tracer_provider()).get_tracer(SCOPE)


_current: contextvars.ContextVar[Trace | None] = contextvars.ContextVar("otto_trace", default=None)
_dropped: dict[str, int] = {}
#: policy.decided time per tool request id, for tool.finished's duration. Bounded: a request that never finishes is evicted.
_tool_started: "OrderedDict[str, float]" = OrderedDict()
_MAX_TOOL_STARTS = 256
_MAX_RECENT_TURNS = 8


def current() -> Trace | None:
    return _current.get()


def bind(trace_state: Trace | None = None) -> tuple[Trace, contextvars.Token]:
    """Binds a conversation to this context (and every task created from it). Returns the trace and the reset token."""
    state = trace_state or Trace()
    return state, _current.set(state)


def unbind(token: contextvars.Token) -> None:
    end_turn("abandoned")
    _current.reset(token)


def dropped_fields() -> dict[str, int]:
    """Field names that were refused, and how often. For tests and for spotting a call site that tries to leak."""
    return dict(_dropped)


def _clean(fields: dict[str, object]) -> dict[str, object]:
    out: dict[str, object] = {}
    for name, value in fields.items():
        if value is None:
            continue
        check = FIELDS.get(name)
        if check is not None and check(value):
            out[name] = value
        else:
            _dropped[name] = _dropped.get(name, 0) + 1
    return out


# ---- metrics: created lazily against whatever MeterProvider is global when first used ----

class _Instruments:
    def __init__(self) -> None:
        meter = (_meter_provider or metrics.get_meter_provider()).get_meter(SCOPE)
        self.active = meter.create_up_down_counter("otto.sessions.active", description="Open voice sessions (D-04 max_sessions)")
        self.refused = meter.create_counter("otto.sessions.refused", description="Sessions refused before the model, by reason")
        self.session_seconds = meter.create_histogram("otto.session.duration", unit="s", description="Billed live-audio time per session (D-04)")
        self.turn_ms = meter.create_histogram("otto.turn.duration", unit="ms", description="Visitor turn to model turn end")
        self.first_audio_ms = meter.create_histogram("otto.turn.first_audio", unit="ms", description="Visitor turn start to Otto's first speech chunk")
        self.tool_calls = meter.create_counter("otto.tool.calls", description="Tool calls by tool, policy decision and result")
        self.tool_ms = meter.create_histogram("otto.tool.duration", unit="ms", description="Policy decision to tool result")
        self.lead_missing = meter.create_counter("otto.lead.section_missing", description="lead_to opened a page but could not show the section, by why (D-45)")
        self.client = meter.create_counter("otto.client.events", description="Browser-reported verification and playback events")


_instruments: _Instruments | None = None


def _metrics() -> _Instruments:
    global _instruments
    if _instruments is None:
        _instruments = _Instruments()
    return _instruments


def reset_for_tests() -> None:
    """Drops cached instruments and counters."""
    global _instruments
    _instruments = None
    _dropped.clear()
    _tool_started.clear()


def _record_metrics(name: str, f: dict[str, object]) -> None:
    m = _metrics()
    if name == "session.open":
        m.active.add(1)
    elif name == "session.close":
        m.active.add(-1)
        if "duration_ms" in f:
            m.session_seconds.record(float(f["duration_ms"]) / 1000, {"reason": f.get("reason", "closed")})
    elif name == "session.refused":
        m.refused.add(1, {"reason": f.get("reason", "closed")})
    elif name == "turn.end" and "duration_ms" in f:
        m.turn_ms.record(float(f["duration_ms"]), {"outcome": f.get("outcome", "complete"), "input": f.get("input", "voice")})
    elif name == "turn.first_audio" and "latency_ms" in f:
        m.first_audio_ms.record(float(f["latency_ms"]), {"input": f.get("input", "voice")})
    elif name == "tool.finished":
        attrs = {k: f[k] for k in ("tool", "decision", "status") if k in f}
        m.tool_calls.add(1, attrs)
        if "duration_ms" in f:
            m.tool_ms.record(float(f["duration_ms"]), {"tool": f.get("tool", "unknown")})
    elif name in ("lead.section_missing", "lead.section_hidden"):
        m.lead_missing.add(1, {"why": name.removeprefix("lead.section_")})
    elif name.startswith("client."):
        m.client.add(1, {"event": name.removeprefix("client.")})


# ---- the one entry point ----

def event(name: str, **fields: object) -> None:
    """Records one event, correlated with the bound session and turn. Never raises: telemetry must not end a session."""
    try:
        if name not in EVENTS:
            _dropped["<event>"] = _dropped.get("<event>", 0) + 1
            return
        clean = _clean(fields)
        state = _current.get()
        record: dict[str, object] = {"event": name}
        if state is not None:
            record["session"] = state.session
            if state.turn is not None:
                record["turn"] = state.turn
        record.update(clean)
        logger.info(name, extra={"otto": record})
        if state is not None and state.span is not None:
            state.span.add_event(name, {k: v for k, v in clean.items()})
        _record_metrics(name, clean)
    except Exception:  # noqa: BLE001 - observability is never a reason to fail a conversation
        logging.getLogger(__name__).debug("telemetry event failed", exc_info=True)


# ---- turns ----

def start_turn(kind: str) -> str | None:
    """Opens a turn (one visitor utterance or text message, through to the model's reply). Ends one left open."""
    state = _current.get()
    if state is None:
        return None
    if state.turn is not None:
        had_audio = state.first_audio_seen
        end_turn("interrupted" if had_audio else "abandoned")  # cut off mid-reply, or never answered
        # The replaced reply keeps arriving until the model's interrupted or turn_complete for it.
        state.replaced_reply = state.replaced_reply or had_audio
    state.turn = secrets.token_hex(8)
    state.turns += 1
    state.turn_input = kind if kind in ("voice", "text") else "voice"
    state.turn_started = time.monotonic()
    state.first_audio_seen = False
    try:
        # A root span: ADK's own span may be current in the model pump, and it is never exported (D-38).
        state.span = _tracer().start_span(
            "otto.turn", context=otel_context.Context(), attributes={"otto.session": state.session, "otto.turn": state.turn, "otto.input": state.turn_input},
        )
    except Exception:  # noqa: BLE001
        state.span = None
    event("turn.start", input=state.turn_input)
    return state.turn


def first_audio() -> None:
    """Otto's first speech chunk of the current turn went out: the latency the visitor feels."""
    state = _current.get()
    if state is None or state.turn is None or state.first_audio_seen or state.replaced_reply:
        return
    state.first_audio_seen = True
    event("turn.first_audio", input=state.turn_input, latency_ms=round((time.monotonic() - state.turn_started) * 1000, 1))


def interrupted() -> None:
    """The model reports the visitor cut Otto off. When a new turn already replaced the reply under way (the visitor typed
    or spoke over it), this `interrupted` belongs to that reply and only closes it out. Otherwise it ends the current turn,
    once that turn has played audio."""
    state = _current.get()
    if state is None:
        return
    if state.replaced_reply:
        state.replaced_reply = False
    elif state.turn is not None and state.first_audio_seen:
        end_turn("interrupted")


def turn_complete() -> None:
    """The model finished a reply: the current turn's, or (see `interrupted`) the one a new turn replaced."""
    state = _current.get()
    if state is None:
        return
    if state.replaced_reply:
        state.replaced_reply = False
    else:
        end_turn("complete")


def output_turn() -> str | None:
    """The turn to tag outgoing actions with: none while a replaced reply is still arriving (its actions are not this turn's)."""
    state = _current.get()
    return None if state is None or state.replaced_reply else state.turn


def end_turn(outcome: str) -> None:
    state = _current.get()
    if state is None or state.turn is None:
        return
    event("turn.end", outcome=outcome, input=state.turn_input,
          duration_ms=round((time.monotonic() - state.turn_started) * 1000, 1))
    if state.span is not None:
        try:
            if outcome != "complete":
                state.span.set_attribute("otto.outcome", outcome)
            state.span.end()
        except Exception:  # noqa: BLE001
            pass
    state.recent_turns[state.turn] = None
    while len(state.recent_turns) > _MAX_RECENT_TURNS:
        state.recent_turns.popitem(last=False)
    state.turn, state.span = None, None


def known_turn(turn_id: object) -> bool:
    """True when `turn_id` is this session's current or a recent turn (a browser report must name one)."""
    state = _current.get()
    return state is not None and isinstance(turn_id, str) and (turn_id == state.turn or turn_id in state.recent_turns)


# ---- tools: policy.decided starts the clock, tool.finished stops it ----

def tool_decided(tool: str, decision: str, risk: str, request: str | None) -> None:
    if isinstance(request, str) and _ID.fullmatch(request):
        _tool_started[request] = time.monotonic()
        while len(_tool_started) > _MAX_TOOL_STARTS:
            _tool_started.popitem(last=False)
    event("policy.decided", tool=tool, decision=decision, risk=risk or "none", request=request)


def tool_finished(tool: str, decision: str, status: str, request: str | None) -> None:
    started = _tool_started.pop(request, None) if isinstance(request, str) else None
    duration = round((time.monotonic() - started) * 1000, 1) if started is not None else None
    event("tool.finished", tool=tool, decision=decision, status=status, request=request, duration_ms=duration)


# ---- browser reports (phase 3) ----

def client_event(payload: object) -> bool:
    """A `{"type":"telemetry","event":...,"turn":...,"action"?:...}` message from the browser. Counted only when the event is
    known and the turn is this session's; everything else in the message is ignored. Returns whether it was recorded."""
    if not isinstance(payload, dict):
        return False
    kind, turn_id = payload.get("event"), payload.get("turn")
    if not isinstance(kind, str) or kind not in CLIENT_EVENTS or not known_turn(turn_id):
        return False
    state = _current.get()
    assert state is not None  # known_turn checked it
    if state.client_budget <= 0:
        return False
    state.client_budget -= 1
    saved = state.turn
    state.turn = turn_id  # correlate a late report with the turn it names, not the one now open
    try:
        event("client." + kind, action=payload.get("action"))
    finally:
        state.turn = saved
    return True


# ---- log formatting ----

class _CorrelationFilter(logging.Filter):
    """Adds the bound session and turn to every log record, so plain `logger.warning(...)` lines are correlated too."""

    def filter(self, record: logging.LogRecord) -> bool:
        state = _current.get()
        record.otto_session = state.session if state else None
        record.otto_turn = state.turn if state else None
        return True


class JsonFormatter(logging.Formatter):
    """One JSON object per line. Telemetry events put their checked fields at the top level."""

    def format(self, record: logging.LogRecord) -> str:
        out: dict[str, object] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S") + f".{int(record.msecs):03d}Z",
            "level": record.levelname,
            "logger": record.name,
        }
        otto = getattr(record, "otto", None)
        if isinstance(otto, dict):
            out.update(otto)
        else:
            out["message"] = record.getMessage()
            if getattr(record, "otto_session", None):
                out["session"] = record.otto_session
            if getattr(record, "otto_turn", None):
                out["turn"] = record.otto_turn
        if record.exc_info and record.exc_info[0] is not None:
            out["error_type"] = record.exc_info[0].__name__  # the type only: a traceback can hold user text
        return json.dumps(out, separators=(",", ":"), default=str)


class TextFormatter(logging.Formatter):
    """The default human format, with `session=… turn=…` appended while a session is bound."""

    def __init__(self) -> None:
        super().__init__("%(asctime)s | %(levelname)s | %(name)s | %(message)s")

    def format(self, record: logging.LogRecord) -> str:
        line = super().format(record)
        otto = getattr(record, "otto", None)
        if isinstance(otto, dict):
            extra = " ".join(f"{k}={v}" for k, v in otto.items() if k != "event")
            return f"{line} {extra}" if extra else line
        session, turn = getattr(record, "otto_session", None), getattr(record, "otto_turn", None)
        if session:
            line += f" session={session}" + (f" turn={turn}" if turn else "")
        return line


def configure_logging(fmt: str = "text", level: int = logging.INFO) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter() if fmt == "json" else TextFormatter())
    handler.addFilter(_CorrelationFilter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)


# ---- export (phase 2): off unless OTEL_ENABLED ----

def otto_only(processor: Any) -> Any:
    """Wraps a span processor so it sees only spans from Otto's own tracer. ADK's spans can carry prompts and tool arguments."""
    from opentelemetry.sdk.trace import SpanProcessor

    class OttoOnly(SpanProcessor):
        def on_start(self, span: Any, parent_context: Any = None) -> None:
            if _is_otto(span):
                processor.on_start(span, parent_context)

        def on_end(self, span: Any) -> None:
            if _is_otto(span):
                processor.on_end(span)

        def shutdown(self) -> None:
            processor.shutdown()

        def force_flush(self, timeout_millis: int = 30000) -> bool:
            return processor.force_flush(timeout_millis)

    return OttoOnly()


def _is_otto(span: Any) -> bool:
    scope = getattr(span, "instrumentation_scope", None)
    return scope is not None and scope.name == SCOPE


def setup_exporters(service_name: str) -> bool:
    """Installs OTLP trace and metric export (standard OTEL_EXPORTER_OTLP_* variables pick the endpoint). Returns False, with
    a warning, when the exporter package is missing. Needs `pip install opentelemetry-exporter-otlp-proto-http`."""
    # ADK reads this per run and defaults it on; with export enabled its spans would hold prompts. Never let it be on.
    os.environ["ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS"] = "false"
    os.environ["OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT"] = "false"
    try:
        from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.sdk.metrics import MeterProvider
        from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
    except ImportError:
        logging.getLogger(__name__).warning(
            "OTEL_ENABLED is set but opentelemetry-exporter-otlp-proto-http is not installed; telemetry stays in the logs")
        return False
    resource = Resource.create({"service.name": service_name})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(otto_only(BatchSpanProcessor(OTLPSpanExporter())))
    # Private, not global: ADK traces through the global provider, so its spans (which can hold prompts) never get here.
    use_providers(provider, MeterProvider(resource=resource, metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())]))
    return True
