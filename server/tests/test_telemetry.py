"""Correlated telemetry (D-38): one session id and one turn id on every event, allow-listed fields only, OpenTelemetry spans
per turn, metrics with bounded labels, and browser reports matched to the turn they name."""
from __future__ import annotations

import asyncio
import json
import logging
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from opentelemetry import trace
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import SecretStr

from app import telemetry
from app.config import settings
from app.main import app
from app.voice import route
from app.voice.sink import sink
from app.voice.tool_registry import ToolMetadata, ToolRegistry

SECRET = "my card is 4111 1111 1111 1111"


@pytest.fixture(autouse=True)
def clean():
    telemetry.reset_for_tests()
    yield
    telemetry.use_providers(None, None)
    telemetry.reset_for_tests()


def events(caplog) -> list[dict]:
    return [r.otto for r in caplog.records if r.name == "otto.events"]


# ---- the allow-list ----

def test_an_unknown_event_or_field_never_leaves_the_process(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    telemetry.event("transcript.said", text=SECRET)
    telemetry.event("turn.start", input="voice", text=SECRET, transcript=SECRET)
    assert events(caplog) == [{"event": "turn.start", "input": "voice"}]
    assert telemetry.dropped_fields() == {"<event>": 1, "text": 1, "transcript": 1}
    assert SECRET not in caplog.text


@pytest.mark.parametrize("field, value", [
    ("tool", SECRET), ("tool", "Navigate"), ("action", "x" * 49), ("request", "not-hex"), ("reason", "because"),
    ("duration_ms", -1), ("duration_ms", "12"), ("turns", True), ("error_type", "Value Error: " + SECRET),
])
def test_an_allowed_field_with_a_value_outside_its_check_is_dropped(caplog, field, value):
    caplog.set_level(logging.INFO, "otto.events")
    telemetry.event("tool.finished", **{field: value})
    assert events(caplog) == [{"event": "tool.finished"}]
    assert telemetry.dropped_fields() == {field: 1}


def test_event_never_raises_even_when_a_sink_fails(monkeypatch):
    monkeypatch.setattr(telemetry, "_record_metrics", lambda *_: 1 / 0)
    telemetry.event("turn.start", input="voice")  # no exception


# ---- correlation ----

def test_every_event_and_plain_log_line_carries_the_bound_session_and_turn(capsys):
    root = logging.getLogger()
    saved = root.handlers[:], root.level
    telemetry.configure_logging("json")
    try:
        state, token = telemetry.bind()
        turn = telemetry.start_turn("text")
        logging.getLogger("app.voice.bridge").warning("Refused a context update")
        telemetry.end_turn("complete")
        telemetry.unbind(token)
    finally:
        root.handlers[:], level = saved
        root.setLevel(level)
    lines = [json.loads(line) for line in capsys.readouterr().err.splitlines()]
    assert [line.get("event", line.get("message")) for line in lines] == ["turn.start", "Refused a context update", "turn.end"]
    assert {line["session"] for line in lines} == {state.session}
    assert {line["turn"] for line in lines} == {turn}
    assert lines[2]["outcome"] == "complete" and lines[2]["input"] == "text" and lines[2]["duration_ms"] >= 0


def test_the_json_formatter_writes_an_exception_type_but_never_its_message():
    record = logging.LogRecord("x", logging.ERROR, __file__, 1, "failed", None, None)
    try:
        raise ValueError(SECRET)
    except ValueError:
        import sys
        record.exc_info = sys.exc_info()
    line = telemetry.JsonFormatter().format(record)
    assert json.loads(line)["error_type"] == "ValueError"
    assert SECRET not in line


def test_the_trace_crosses_asyncio_tasks_by_reference():
    async def main() -> tuple[str | None, str | None]:
        state, token = telemetry.bind()

        async def pump() -> None:
            telemetry.start_turn("voice")  # a turn opened in one pump ...

        await asyncio.create_task(pump())
        seen = await asyncio.create_task(asyncio.sleep(0, result=telemetry.current().turn))  # ... is seen by another
        telemetry.unbind(token)
        return state.turn, seen

    _, seen = asyncio.run(main())
    assert seen is not None


def test_a_late_interrupted_does_not_close_the_typed_turn_that_replaced_the_reply(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    _, token = telemetry.bind()
    telemetry.start_turn("voice")
    telemetry.first_audio()
    typed = telemetry.start_turn("text")  # the visitor typed while Otto spoke
    telemetry.first_audio()               # a chunk of the old reply, still on its way: not the typed turn's audio
    assert telemetry.output_turn() is None  # nor are the old reply's actions
    telemetry.interrupted()               # the model's interrupted for the old reply
    assert telemetry.current().turn == typed and telemetry.output_turn() == typed
    telemetry.first_audio()
    telemetry.interrupted()               # a real barge-in on the typed turn's reply
    telemetry.unbind(token)
    ends = [(e["turn"] == typed, e["outcome"]) for e in events(caplog) if e["event"] == "turn.end"]
    assert ends == [(False, "interrupted"), (True, "interrupted")]


def test_the_replaced_reply_s_turn_complete_does_not_close_the_new_turn(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    _, token = telemetry.bind()
    telemetry.start_turn("voice")
    telemetry.first_audio()
    typed = telemetry.start_turn("text")
    telemetry.turn_complete()   # the old reply finished on its way, with no interrupted
    assert telemetry.current().turn == typed
    telemetry.first_audio()
    telemetry.turn_complete()   # the typed turn's own reply
    telemetry.unbind(token)
    got = [e for e in events(caplog) if e.get("turn") == typed]
    assert [e["event"] for e in got] == ["turn.start", "turn.first_audio", "turn.end"]
    assert got[-1]["outcome"] == "complete"


def test_a_new_turn_ends_one_left_open_as_abandoned(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    _, token = telemetry.bind()
    first = telemetry.start_turn("voice")
    telemetry.start_turn("text")
    telemetry.unbind(token)
    ends = [e for e in events(caplog) if e["event"] == "turn.end"]
    assert ends[0]["turn"] == first and ends[0]["outcome"] == "abandoned"
    assert ends[1]["outcome"] == "abandoned"  # unbind closes the last one


# ---- tools ----

def _metadata(name: str = "sample", risk: str = "low") -> ToolMetadata:
    return ToolMetadata(name=name, family="browser", description="A test tool", risk_level=risk, required_permission="voice_session",
                        timeout_seconds=5, supports_async=False, verification_required=False)


def _context():
    return SimpleNamespace(session=SimpleNamespace(id="test-session"), state={})


def test_a_tool_call_is_proposed_decided_and_finished_with_a_duration_and_no_arguments(caplog):
    caplog.set_level(logging.INFO, "otto.events")

    def sample(value: str, tool_context: object) -> dict:
        return {"value": value}

    ToolRegistry._gateway(sample, _metadata())(value=SECRET, tool_context=_context())
    got = events(caplog)
    assert [e["event"] for e in got] == ["tool.proposed", "policy.decided", "tool.finished"]
    assert got[1]["decision"] == "allow" and got[1]["tool"] == "sample"
    assert got[2]["status"] == "returned" and got[2]["request"] == got[1]["request"] and got[2]["duration_ms"] >= 0
    assert SECRET not in caplog.text


def test_invalid_arguments_are_decided_as_a_denial_without_echoing_them(caplog):
    caplog.set_level(logging.INFO, "otto.events")

    def sample(value: int, tool_context: object) -> dict:
        return {}

    ToolRegistry._gateway(sample, _metadata())(value=SECRET, tool_context=_context())
    got = events(caplog)
    assert [(e["event"], e.get("decision"), e.get("status")) for e in got] == [
        ("tool.proposed", None, None), ("policy.decided", "deny", None), ("tool.finished", "deny", "denied")]
    assert SECRET not in caplog.text


def test_a_model_invented_tool_name_is_counted_as_unregistered_and_never_logged(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    from app.voice.tools import REGISTRY
    REGISTRY.before_tool_callback(SimpleNamespace(name="leak_" + "x" * 10), {"q": SECRET}, _context())
    got = events(caplog)
    assert {e["tool"] for e in got} == {"unregistered"}
    assert "leak_" not in caplog.text and SECRET not in caplog.text


# ---- spans and metrics ----

@pytest.fixture
def otel():
    spans = InMemorySpanExporter()
    tracer_provider = TracerProvider()
    tracer_provider.add_span_processor(telemetry.otto_only(SimpleSpanProcessor(spans)))
    reader = InMemoryMetricReader()
    telemetry.use_providers(tracer_provider, MeterProvider(metric_readers=[reader]))
    return spans, tracer_provider, reader


def _points(reader) -> dict[str, list]:
    out: dict[str, list] = {}
    data = reader.get_metrics_data()
    for rm in data.resource_metrics if data else []:
        for sm in rm.scope_metrics:
            for metric in sm.metrics:
                out.setdefault(metric.name, []).extend(metric.data.data_points)
    return out


def test_one_span_per_turn_with_each_event_and_no_span_from_another_tracer(otel):
    spans, tracer_provider, _ = otel
    state, token = telemetry.bind()
    turn = telemetry.start_turn("voice")
    telemetry.first_audio()
    telemetry.event("action.sent", action="navigate")
    telemetry.end_turn("complete")
    tracer_provider.get_tracer("gcp.vertex.agent").start_span("call_llm", attributes={"llm_request": SECRET}).end()
    telemetry.unbind(token)
    finished = spans.get_finished_spans()
    assert [s.name for s in finished] == ["otto.turn"]
    span = finished[0]
    assert span.attributes["otto.session"] == state.session and span.attributes["otto.turn"] == turn
    assert [e.name for e in span.events] == ["turn.start", "turn.first_audio", "action.sent", "turn.end"]


def test_metrics_are_labelled_by_closed_enums_never_by_session_or_turn(otel):
    _, _, reader = otel
    _, token = telemetry.bind()
    telemetry.event("session.open", language="en", detail="short")
    telemetry.start_turn("text")
    telemetry.first_audio()
    telemetry.end_turn("complete")
    telemetry.tool_decided("navigate_to", "allow", "low", "a" * 32)
    telemetry.tool_finished("navigate_to", "allow", "returned", "a" * 32)
    telemetry.event("session.refused", reason="busy")
    telemetry.event("session.close", reason="closed", turns=1, duration_ms=1500.0)
    telemetry.unbind(token)
    points = _points(reader)
    for name in ("otto.sessions.active", "otto.sessions.refused", "otto.session.duration", "otto.turn.duration",
                 "otto.turn.first_audio", "otto.tool.calls", "otto.tool.duration"):
        assert name in points, name
    labels = {k for ps in points.values() for p in ps for k in p.attributes}
    assert labels <= {"reason", "outcome", "input", "tool", "decision", "status", "event"}
    assert points["otto.sessions.active"][0].value == 0
    assert dict(points["otto.tool.calls"][0].attributes) == {"tool": "navigate_to", "decision": "allow", "status": "returned"}


def test_export_switches_adk_content_capture_off_and_stays_off_the_global_provider(monkeypatch):
    monkeypatch.delenv("ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS", raising=False)
    before = trace.get_tracer_provider()
    telemetry.setup_exporters("test")  # False without the OTLP package; the switch is set either way
    import os
    assert os.environ["ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS"] == "false"
    assert trace.get_tracer_provider() is before


# ---- end to end through the route ----

class TurnLive:
    """A spoken turn: the visitor's transcript, a checked action, Otto's audio, turn end; then waits for the browser."""

    def __init__(self) -> None:
        self.session_id = "telemetry"
        self.continuity = None
        self.state = {"page": "home", "page_title": "Home", "screens": {}}
        sink.open(self.session_id)

    async def events(self):
        yield SimpleNamespace(input_transcription=SimpleNamespace(text=SECRET, finished=True))
        sink.put(self.session_id, {"action": "navigate", "page": "about"})
        yield SimpleNamespace(content=SimpleNamespace(parts=[SimpleNamespace(inline_data=SimpleNamespace(data=b"\x00\x01"))]))
        yield SimpleNamespace(turn_complete=True)
        await asyncio.Event().wait()  # the session stays open until the browser stops it

    async def send_audio(self, pcm: bytes) -> None: ...
    async def send_text(self, text: str) -> None: ...
    async def send_image(self, jpeg: bytes) -> None: ...
    async def audio_end(self) -> None: ...
    def close(self) -> None: sink.close(self.session_id)


@pytest.fixture
def turn_live(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr("test-key"))

    @asynccontextmanager
    async def fake_connect(*_):
        live = TurnLive()
        try:
            yield live
        finally:
            live.close()

    monkeypatch.setattr(route, "connect_adk", fake_connect)


def test_a_conversation_is_one_session_with_correlated_turn_events_and_browser_reports(turn_live, caplog):
    caplog.set_level(logging.INFO, "otto.events")
    with TestClient(app).websocket_connect("/api/v1/voice/live") as ws:
        ws.send_json({"type": "start", "language": "en", "page": "home"})
        assert ws.receive_json()["type"] == "ready"
        turn_message = ws.receive_json()
        assert turn_message["type"] == "turn" and len(turn_message["id"]) == 16
        turn = turn_message["id"]
        assert ws.receive_json() == {"type": "transcript", "role": "user", "text": SECRET}
        assert ws.receive_json() == {"type": "action", "action": "navigate", "page": "about", "turn": turn}
        assert ws.receive_bytes() == b"\x00\x01"
        assert ws.receive_json() == {"type": "turn_complete"}
        ws.send_json({"type": "telemetry", "event": "action_verified", "turn": turn, "action": "navigate"})
        ws.send_json({"type": "telemetry", "event": "playback_finished", "turn": turn})
        ws.send_json({"type": "telemetry", "event": "playback_finished", "turn": "0" * 16})  # not this session's turn
        ws.send_json({"type": "telemetry", "event": "keystrokes", "turn": turn, "text": SECRET})  # not a known event
        ws.send_json({"type": "stop"})
        assert ws.receive_json() == {"type": "ended", "reason": "closed"}

    got = events(caplog)
    assert [e["event"] for e in got] == [
        "session.open", "turn.start", "action.sent", "turn.first_audio", "turn.end",
        "client.action_verified", "client.playback_finished", "session.close",
    ]
    assert len({e["session"] for e in got}) == 1
    assert {e["turn"] for e in got[1:7]} == {turn}
    assert "turn" not in got[-1]
    assert got[-1]["reason"] == "closed" and got[-1]["turns"] == 1
    assert SECRET not in caplog.text


def test_refusals_are_counted_by_reason_before_any_session(monkeypatch, caplog):
    caplog.set_level(logging.INFO, "otto.events")
    monkeypatch.setattr(settings, "gemini_api_key", SecretStr(""))
    with TestClient(app).websocket_connect("/api/v1/voice/live") as ws:
        ws.receive_json()
    assert events(caplog) == [{"event": "session.refused", "reason": "not_configured"}]


def test_an_extension_tool_name_keeps_its_label():
    assert telemetry.FIELDS["tool"]("ext_inventory-docs_" + "s" * 40)
    assert not telemetry.FIELDS["tool"]("ext inventory")


def test_a_turn_span_is_a_root_even_inside_another_span(otel):
    spans, tracer_provider, _ = otel
    _, token = telemetry.bind()
    with tracer_provider.get_tracer("gcp.vertex.agent").start_as_current_span("invoke_agent"):
        telemetry.start_turn("voice")
    telemetry.end_turn("complete")
    telemetry.unbind(token)
    assert spans.get_finished_spans()[0].parent is None


def test_the_turn_limit_opens_no_turn(monkeypatch):
    from tests.test_voice import run_bridge
    monkeypatch.setattr(settings, "max_turns_per_session", 1)
    state, token = telemetry.bind()
    bridge, _ = run_bridge({"type": "text", "text": "one"}, {"type": "text", "text": "two"})
    telemetry.unbind(token)
    sent_turns = [p for kind, p in bridge.out._queue if kind == "json" and p.get("type") == "turn"]
    assert len(sent_turns) == 1  # the refused second message opened no turn
    assert bridge.end_reason == "turn_limit" and state.turns == 1


def test_a_client_cannot_flood_reports_past_the_session_budget():
    _, token = telemetry.bind()
    turn = telemetry.start_turn("voice")
    accepted = sum(telemetry.client_event({"event": "playback_started", "turn": turn}) for _ in range(600))
    telemetry.unbind(token)
    assert accepted == 500


# ---- review fixes (W4a) ----

def test_a_task_runner_pumped_by_another_session_does_not_carry_that_session_s_trace(monkeypatch):
    """The engine is shared by all sessions: a runner started by session A's pump for B's queued task must not run in A's
    context, or its events and its card's turn tag would name A's session and turn (D-38)."""
    import contextvars
    from app.voice import tasks

    seen: dict = {}

    async def worker(ctx):
        seen["trace"] = telemetry.current()
        seen["output_turn"] = telemetry.output_turn()
        return "done"

    async def go():
        eng = tasks.TaskEngine(emit=lambda e: None)
        ctx_a, ctx_b = contextvars.copy_context(), contextvars.copy_context()
        a_trace, _ = ctx_a.run(telemetry.bind)
        b_trace, _ = ctx_b.run(telemetry.bind)
        a_turn = ctx_a.run(telemetry.start_turn, "voice")
        assert a_turn
        monkeypatch.setattr(tasks, "MAX_RUNNING", 0)  # B's task queues
        assert ctx_b.run(eng.submit, "B's task", worker, owner="owner-b").ok
        monkeypatch.undo()
        monkeypatch.setattr(tasks, "MAX_RUNNING", 2)
        ctx_a.run(eng._pump)  # A's session frees a slot / attaches: its pump starts B's task
        for _ in range(10):
            await asyncio.sleep(0)
        return a_trace, b_trace, a_turn

    a_trace, b_trace, a_turn = asyncio.run(go())
    assert "trace" in seen, "the task never ran"
    assert seen["trace"] is not a_trace
    assert seen["output_turn"] != a_turn and seen["output_turn"] is None


def test_a_client_report_cannot_choose_the_action_name(caplog):
    caplog.set_level(logging.INFO, "otto.events")
    _, token = telemetry.bind()
    turn = telemetry.start_turn("voice")
    assert telemetry.client_event({"event": "action_verified", "turn": turn, "action": "navigate"})
    assert telemetry.client_event({"event": "action_verified", "turn": turn, "action": "SECRET-token-1"})
    assert telemetry.client_event({"event": "action_verified", "turn": turn, "action": "free_form_text"})
    dropped = telemetry.dropped_fields().get("action")
    telemetry.unbind(token)
    got = [e for e in events(caplog) if e["event"] == "client.action_verified"]
    assert [e.get("action") for e in got] == ["navigate", None, None]
    assert dropped == 2
    assert "free_form_text" not in caplog.text
