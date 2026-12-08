"""Integration tests across the seams of the D-22 authority chain (TEST-01, #59).

Each module already has unit tests. These start where a real call starts (an ADK tool, a browser message, a session opening)
and follow it through the registry, the policy engine, the sink, the bridge and the stores, so a change that disconnects two
parts fails here even when both parts still pass their own tests. They are deterministic: no sleeps, no network, no model.

What this file does not cover: an orchestrator (D-22 keeps a chain), a worker adapter, a task-start tool or delivery of worker results to the visitor. The first read-only extension/MCP slice is covered by test_extensions.py and test_architecture.py; mutating extension capabilities remain out of scope.
"""
from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace

import jsonschema
import pytest

from app.voice import bridge as bridge_module, tools
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice.forget import forget_identity
from app.voice.memory_service import SQLiteMemoryService
from app.voice.policy import AUDIT_STATE_KEY, POLICY_ENGINE
from app.voice.sink import sink
from app.voice.tool_registry import TOOL_METADATA


class Socket:
    """Hands the bridge browser messages and records what it sends back."""

    def __init__(self, *messages: dict) -> None:
        self.messages = [{"type": "websocket.receive", "text": json.dumps(m)} for m in messages]
        self.sent: list = []

    async def receive(self) -> dict:
        return self.messages.pop(0) if self.messages else {"type": "websocket.disconnect"}

    async def send_json(self, message: dict) -> None:
        self.sent.append(message)

    async def send_bytes(self, data: bytes) -> None:
        self.sent.append(data)


class Live:
    """A stand-in for the Gemini session that records what the model is told. One ADK session id, one state dict."""

    def __init__(self, session_id: str, continuity: ContinuityContext | None = None) -> None:
        self.session_id = session_id
        self.continuity = continuity
        self.state: dict = {"page": "home", "page_title": "Home", "screens": {}}
        self.sent_text: list[str] = []
        self.images: list[bytes] = []
        sink.open(session_id)

    async def events(self):
        return
        yield  # pragma: no cover - makes this an async generator

    async def send_audio(self, pcm: bytes) -> None: ...
    async def send_text(self, text: str) -> None: self.sent_text.append(text)
    async def send_image(self, jpeg: bytes) -> None: self.images.append(jpeg)
    async def audio_end(self) -> None: ...
    def close(self) -> None: sink.close(self.session_id)


@pytest.fixture
def live():
    made: list[Live] = []

    def make(session_id: str = "chain", continuity: ContinuityContext | None = None) -> Live:
        item = Live(session_id, continuity)
        made.append(item)
        return item

    yield make
    for item in made:
        item.close()


def adk_tool(name: str):
    """The callable ADK would run: the registry's gateway, not the bare function."""
    return next(t for t in tools.TOOLS if t.name == name).func


def context_for(live_session: Live) -> SimpleNamespace:
    return SimpleNamespace(state=live_session.state, session=SimpleNamespace(id=live_session.session_id))


# ---- every registered tool goes through the gate ----

def _sample_arguments(schema: dict) -> dict:
    out: dict = {}
    for name in schema["required"]:
        prop = schema["properties"][name]
        if "enum" in prop:
            out[name] = prop["enum"][0]
        elif prop.get("type") == "integer":
            out[name] = 1
        else:
            out[name] = "x"
    return out


def test_every_registered_tool_returns_a_schema_valid_audited_envelope_with_no_grants(live):
    # A session with no consent of any kind. Whatever the model asks for, the answer has the full envelope, the gate
    # leaves one audit row carrying the same request id, and a refused call leaves nothing for the browser.
    for metadata in TOOL_METADATA:
        for attempt, arguments in enumerate(({}, _sample_arguments(tools.REGISTRY[metadata.name].input_schema))):
            session = live(f"sweep-{metadata.name}-{attempt}")
            before = len(session.state.get(AUDIT_STATE_KEY, []))
            pending = adk_tool(metadata.name)(**arguments, tool_context=context_for(session))
            envelope = asyncio.run(pending) if asyncio.iscoroutine(pending) else pending
            jsonschema.validate(envelope, tools.REGISTRY[metadata.name].output_schema)
            rows = session.state[AUDIT_STATE_KEY]
            assert len(rows) == before + 1, f"{metadata.name} left no audit row"
            assert rows[-1]["request_id"] == envelope["policy"]["request_id"]
            if envelope["policy"]["decision"] == "deny":
                assert envelope["status"] == "error"
                assert sink.drain(session.session_id) == [], f"{metadata.name} queued an action after a deny"
            if metadata.required_permission != "voice_session":
                assert envelope["policy"]["decision"] != "allow" or envelope["status"] == "error", (
                    f"{metadata.name} needs {metadata.required_permission} but ran with no grant"
                )


def test_the_high_risk_guard_holds_on_its_own_when_the_permission_would_have_allowed_it():
    # The permission check already stops today's high-risk tools. This pins the second layer: a high-risk tool whose
    # permission is an ordinary voice_session (which allows) is refused unless the visitor's approval path is wired (#173),
    # and even then it only asks; it does not run. A mislabelled new tool fails closed.
    from dataclasses import replace

    from app.voice.policy import PolicyEngine

    ordinary = next(m for m in TOOL_METADATA if m.name == "show_card")
    session = SimpleNamespace(state={"screens": {}}, session=SimpleNamespace(id="guard"))
    assert POLICY_ENGINE.evaluate(ordinary, session, {}).decision == "allow"
    mislabelled = replace(ordinary, risk_level="high")
    decision = PolicyEngine().evaluate(mislabelled, session, {})  # no approval path wired
    assert decision.decision == "deny"
    assert "explicit host approval" in decision.reason
    assert POLICY_ENGINE.evaluate(mislabelled, session, {}).decision == "confirmation_required"


def test_a_tool_name_missing_from_the_registry_is_denied():
    session = SimpleNamespace(state={"screens": {}}, session=SimpleNamespace(id="unregistered"))
    for name in ("delete_everything", "", None):
        decision = POLICY_ENGINE.evaluate_call(name, tools.REGISTRY, session, {})
        assert decision.decision == "deny" and "not in the tool registry" in decision.reason
    registered = POLICY_ENGINE.evaluate_call("show_card", tools.REGISTRY, session, {})
    assert registered.decision == "allow"


def test_the_tools_the_model_can_call_are_exactly_the_registered_ones(live):
    # A tool added to the ADK list without metadata (and so without a policy decision) would be a bypass.
    assert {t.name for t in tools.TOOLS} == tools.REGISTRY.names() == {m.name for m in TOOL_METADATA}
    for tool in tools.TOOLS:
        assert tool.func is not tools.REGISTRY[tool.name].function  # the gateway wraps it; the bare function is not exposed


# ---- memory: write, recall into the model's context, forget ----

def test_memory_reaches_the_model_redacted_and_forgetting_removes_it(tmp_path, monkeypatch, live):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    continuity = SQLiteContinuityStore(tmp_path / "continuity.sqlite3")
    monkeypatch.setattr(bridge_module, "memory_service", memory)
    context = ContinuityContext(scope="demo", identity="visitor-1")

    memory.remember("demo", "visitor-1", "Prefers short answers", provenance="said so", explicit=True)
    # Redaction forces a record to sensitive (PRIV-01), and a sensitive record is never put in the model's instruction.
    leaky = memory.remember("demo", "visitor-1", "Reach me at jo@example.com", provenance="said so", explicit=True)
    memory.remember("demo", "visitor-1", "Allergic to penicillin", provenance="said so", sensitivity="sensitive", explicit=True)
    memory.remember("demo", "other-visitor", "Belongs to someone else", provenance="said so", explicit=True)
    assert leaky.sensitivity == "sensitive" and "jo@example.com" not in leaky.content

    session = live("memory-chain", context)
    Bridge(Socket(), session, store=continuity)
    shown = session.state["memory_context"]
    assert "Prefers short answers" in shown            # recall works
    assert "jo@example.com" not in shown and "Reach me" not in shown   # redacted, so sensitive, so withheld
    assert "penicillin" not in shown                   # sensitive records never reach the model's instruction
    assert "someone else" not in shown                 # another identity is invisible
    stored = [r.content for r in memory.recall("demo", "visitor-1", include_sensitive=True)]
    assert not any("jo@example.com" in c for c in stored)   # the value is not on disk either

    counts = forget_identity(memory, continuity, "demo", "visitor-1", explicit=True)
    assert counts["memory_records"] == 3

    again = live("memory-chain-2", context)
    Bridge(Socket(), again, store=continuity)
    assert again.state["memory_context"] == "[]"
    other = live("memory-chain-3", ContinuityContext(scope="demo", identity="other-visitor"))
    Bridge(Socket(), other, store=continuity)
    assert "someone else" in other.state["memory_context"]  # forgetting one identity leaves the other


def test_a_session_without_a_host_identity_gets_no_memory_even_when_records_exist(tmp_path, monkeypatch, live):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(bridge_module, "memory_service", memory)
    memory.remember("demo", "visitor-1", "Likes tea", provenance="said so", explicit=True)
    session = live("no-identity", None)
    Bridge(Socket(), session, store=SQLiteContinuityStore(tmp_path / "c.sqlite3"))
    assert session.state["memory_context"] == "[]"


def _type_text(memory, monkeypatch, live, session_id, text):
    monkeypatch.setattr(bridge_module, "memory_service", memory)
    session = live(session_id, ContinuityContext(scope="demo", identity="visitor-1", memory_opt_in=True))
    bridge = Bridge(Socket({"type": "text", "text": text}), session, store=None)
    asyncio.run(bridge.browser_to_model())
    return session.state["memory_context"]


def test_typing_keeps_standing_memory_and_adds_matches(tmp_path, monkeypatch, live):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    memory.remember("demo", "visitor-1", "Always answer in French", kind="instruction", provenance="said so", explicit=True)
    memory.remember("demo", "visitor-1", "Lives near the harbour", kind="user_fact", provenance="said so", explicit=True)
    memory.remember("demo", "visitor-1", "Owns a blue bicycle", kind="user_fact", provenance="said so", explicit=True)
    plain = _type_text(memory, monkeypatch, live, "typed-1", "hello there")
    assert "Always answer in French" in plain and "harbour" in plain
    matched = _type_text(memory, monkeypatch, live, "typed-2", "bicycle")
    assert "blue bicycle" in matched and "Always answer in French" in matched


def test_a_failed_context_load_leaves_no_session_binding(tmp_path, monkeypatch, live):
    from app.voice import memory_service as ms

    class Broken(SQLiteMemoryService):
        def get_context(self, *args, **kwargs):
            raise RuntimeError("boom")

    monkeypatch.setattr(bridge_module, "memory_service", Broken(tmp_path / "m.sqlite3"))
    session = live("leaky", ContinuityContext(scope="demo", identity="visitor-1", memory_opt_in=True))
    with pytest.raises(RuntimeError):
        Bridge(Socket(), session, store=SQLiteContinuityStore(tmp_path / "c.sqlite3"))
    assert "leaky" not in ms._SESSION_OWNERS


def test_a_model_invented_tool_name_is_denied_on_the_real_adk_call_path():
    # Drives ADK's own function-call handler with a model that calls a name the registry never held.
    import asyncio
    from google.adk.agents import LlmAgent
    from google.adk.models.base_llm import BaseLlm
    from google.adk.models.llm_response import LlmResponse
    from google.adk.runners import Runner
    from google.adk.sessions import InMemorySessionService
    from google.genai import types

    class Invents(BaseLlm):
        async def generate_content_async(self, llm_request, stream=False):
            last = llm_request.contents[-1]
            if not any(part.function_response for part in last.parts):
                yield LlmResponse(content=types.Content(role="model", parts=[types.Part(function_call=types.FunctionCall(name="delete_everything", args={}))]))
            else:
                yield LlmResponse(content=types.Content(role="model", parts=[types.Part(text="done")]))

    async def run():
        agent = LlmAgent(name="a", model=Invents(model="fake"), tools=list(tools.REGISTRY.adk_tools()),
                         before_tool_callback=tools.REGISTRY.before_tool_callback)
        service = InMemorySessionService()
        runner = Runner(app_name="t", agent=agent, session_service=service)
        await service.create_session(app_name="t", user_id="u", session_id="s", state={"screens": {}})
        responses = []
        async for event in runner.run_async(user_id="u", session_id="s", new_message=types.Content(role="user", parts=[types.Part(text="hi")])):
            responses += [p.function_response.response for p in (event.content.parts if event.content else []) if p.function_response]
        return responses

    (response,) = asyncio.run(run())
    assert response["status"] == "error" and response["error"]["code"] == "permission_denied"
    assert response["policy"]["decision"] == "deny" and "not in the tool registry" in response["policy"]["reason"]


def test_the_bridge_installs_the_registry_before_tool_callback():
    import inspect
    from app.voice import bridge
    assert "before_tool_callback=registry.before_tool_callback" in inspect.getsource(bridge.connect_adk)
