"""The voice guide on ADK's `Runner.run_live`.

`LiveSession` is the seam: `connect_adk` is the real one; tests replace it with a fake that yields scripted events.
`Bridge` turns browser messages into calls on a `LiveSession`, and its events back into browser messages (protocol: route.py).
It is the one entry point and holds each session's state; the behaviour of each area (page context, capture, continuity,
the Memory panel, pending items and approvals, handoffs, background tasks) lives in `app/voice/session/`, which it calls.
Nothing here logs user text or the API key.
"""
from __future__ import annotations

import asyncio
from dataclasses import replace
import json
import logging
import sqlite3
import tempfile
from pathlib import Path
import uuid
import warnings
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Protocol

from fastapi import WebSocket

from app import telemetry
from app.config import settings
from app.voice.events import Action, EventTranslator, Interrupted, Speech, Transcript, TurnComplete, VoiceEvent
from app.voice.output import OutputChannel
from app.voice.app_config import PAGES, system_instruction
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import ContinuityStore, SQLiteContinuityStore
from app.voice.avatar import clean_avatar_event
from app.voice.runtime import runtime_title
from app.voice.sink import sink
from app.voice import work_db
from app.voice.approvals import Approvals
from app.voice.policy import POLICY_ENGINE
from app.voice.work_db import bind_work_session, unbind_work_session
from app.voice.privacy import redact_text
from app.voice.pending import PendingStore
from app.voice.outbox import OutboxStore
from app.voice.handoff import HandoffStore
from app.voice.context_steward import ContextSteward, COMPRESSION_TRIGGER_TOKENS, COMPRESSION_TARGET_TOKENS
from app.voice.task_store import SQLiteTaskStore
from app.voice.tasks import OwnerTasks, TaskEngine, TaskEvent, background_task_status
from app.voice.task_workers import MAX_QUERY_CHARS, project_research_kind
from app.voice.memory_service import bind_memory_session, unbind_memory_session
from app.voice.memory_runtime import memory_service
from app.voice.memory_consent import pending_memory_proposal
from app.voice.perception import JPEG_MAGIC, PerceptionGateway  # noqa: F401 - JPEG_MAGIC is re-exported for tests
from app.voice.session import background, capture, continuity_flow, handoff_flow, inbox, memory_panel, page_context
from app.voice.session.limits import CAPTURE_SOURCES, MAX_AUDIO_FRAME_BYTES, MAX_TEXT_CHARS
# Re-exported: tests and older callers import these from the bridge.
from app.voice.session.limits import FRAME_GAP_SECONDS, MAX_CONTEXT_BYTES, MAX_FRAME_BYTES, TASK_UPDATE_GAP_SECONDS  # noqa: F401
from app.voice.session.limits import context_bytes, task_specs as _task_specs  # noqa: F401
from app.voice.session.page_context import set_page as _set_page

logger = logging.getLogger(__name__)

APP_ID = "otto-voice"
USER_ID = "visitor"
#: ADK fills this from session state each time it builds the instruction, so Otto always knows the current page.
PAGE_PLACEHOLDER = "{page_title}"

class ADKStdioMCPClient:
    """ADK-owned stdio process/session adapter used behind the extension policy gateway."""

    def __init__(self, command: str, args: list[str]) -> None:
        # ADK 2.13.0 and MCP 1.28.1 are pinned in server/requirements.txt.
        from google.adk.tools.mcp_tool import McpToolset, StdioConnectionParams
        from mcp import StdioServerParameters

        from app.voice.extensions import safe_mcp_child_environment

        parameters = StdioServerParameters(
            command=command,
            args=list(args),
            env=safe_mcp_child_environment(),
        )
        self._toolset = McpToolset(
            connection_params=StdioConnectionParams(server_params=parameters, timeout=5.0),
        )

    async def list_tools(self) -> object:
        # Keep the raw MCP result so annotations and the input schema are checked by
        # MCPServerExtension before a tool can reach the registry.
        return await self._toolset._execute_with_session(
            lambda session: session.list_tools(),
            "Failed to discover tools from stdio MCP server",
            headers={},
        )

    async def call_tool(self, name: str, arguments: dict[str, Any]) -> object:
        return await self._toolset._execute_with_session(
            lambda session: session.call_tool(name, arguments=arguments),
            "Failed to call stdio MCP tool",
            headers={},
        )

    async def close(self) -> None:
        await self._toolset.close()


def _open_continuity_store() -> ContinuityStore:
    try:
        return SQLiteContinuityStore(settings.continuity_store_path)
    except Exception as exc:  # noqa: BLE001 - a corrupt file must not stop the server booting
        logger.error("Continuity store unavailable, using a throwaway one: %s", type(exc).__name__)
        return SQLiteContinuityStore(Path(tempfile.mkdtemp(prefix="otto-continuity-")) / "continuity.sqlite3")


continuity_store: ContinuityStore = _open_continuity_store()


def _research_service():
    from app.voice import tools  # lazy: tools builds the registry, and the bridge is its one caller

    return tools.PROJECT_RESEARCH_SERVICE


#: The kinds of durable work, each rebuilt from its stored spec after a restart (tasks.KindSpec). The service is looked up on
#: each build, so a test that swaps `tools.PROJECT_RESEARCH_SERVICE` still works.
WORKER_KINDS = {"project_research": project_research_kind(_research_service)}
#: One engine for the whole process (D-35), beside the other stores. `main.py`'s lifespan starts and closes it. A bridge only
#: attaches to its owner's tasks. One process only (see docs/architecture/deployment.md).
try:
    task_store: SQLiteTaskStore | None = SQLiteTaskStore(settings.work_store_path)
except Exception as exc:  # noqa: BLE001 - a corrupt store must not stop the server booting; work is then session-only
    logger.error("Durable work store unavailable, tasks are session-only: %s", type(exc).__name__)
    task_store = None
try:  # the durable items share the task store's connection; a failure leaves durable asks refused, not the boot failed
    pending_durable: PendingStore | None = PendingStore(task_store.db) if task_store is not None else None
except sqlite3.Error as exc:
    logger.error("Durable pending items unavailable: %s", type(exc).__name__)
    pending_durable = None
#: A session owner's pending items live in memory only, so nothing is written to disk with the switch off.
task_engine = TaskEngine(store=task_store, kinds=WORKER_KINDS, pending_durable=pending_durable,
                         pending_session=PendingStore(work_db.open_db(":memory:")))
try:
    outbox_store: OutboxStore | None = OutboxStore(task_store.db) if task_store is not None else None
except sqlite3.Error as exc:
    logger.error("Durable result outbox unavailable: %s", type(exc).__name__)
    outbox_store = None
try:
    handoff_store: HandoffStore | None = HandoffStore(task_store.db) if task_store is not None else None
except sqlite3.Error as exc:
    logger.error("Durable handoff store unavailable: %s", type(exc).__name__)
    handoff_store = None
#: Visitor approvals and the policy audit (#173). The policy engine is a leaf, so the bridge hands it this. A corrupt durable
#: file leaves the approvals session-only instead of stopping the boot. `main.py`'s lifespan runs `approvals.start()`.
approvals = Approvals(settings.work_store_path)
POLICY_ENGINE.approvals = approvals


def _task_approval_center(owner: str):
    """The center and the identity for a task's approval row: a session task's is in memory, a durable owner's on disk."""
    if work_db.is_session_owner(owner):
        return approvals.ephemeral, None, owner[len(work_db.SESSION_PREFIX):]
    return approvals.durable, owner, None


def _request_task_approval(owner: str, task_id: str, tool: str, arguments: dict, risk: str) -> str | None:
    center, owner_key, session_id = _task_approval_center(owner)
    if center is None:
        return None
    try:
        return center.request(tool=tool, arguments=arguments, risk=risk, owner_key=owner_key, session_id=session_id,
                              task_id=task_id, context="task").request_id
    except (sqlite3.Error, ValueError) as exc:  # ValueError: arguments that cannot be bound to an approval
        logger.warning("Task approval could not be opened: %s", type(exc).__name__)
        return None


def _decide_task_approval(owner: str, request_id: str, approved: bool) -> None:
    """The visitor's answer to a pending `approval` item decides its linked approval row (D-22: only this module calls decide)."""
    center, owner_key, session_id = _task_approval_center(owner)
    if center is None:
        return
    try:
        center.decide(request_id, approved=approved, owner_key=owner_key, session_id=session_id)
    except sqlite3.Error as exc:
        logger.warning("Task approval answer failed: %s", type(exc).__name__)


task_engine.set_approval_hooks(_request_task_approval, _decide_task_approval)


def _queue_completed_result(owner: str, snapshot: object) -> None:
    """Persist a completed durable task's already-checked result card, even when no Bridge is attached."""
    if outbox_store is None or getattr(snapshot, "state", None) != "completed":
        return
    task_id = getattr(snapshot, "id", None)
    title = getattr(snapshot, "card_title", None)
    result = getattr(snapshot, "result", None)
    if not isinstance(task_id, str) or not isinstance(title, str) or not isinstance(result, str):
        return
    try:
        from app.voice.tools import checked_card
        # Match D-35's redaction rule before persisting the already bounded result card.
        card = checked_card(redact_text(title)[0], redact_text(result)[0])
        if card is not None:
            outbox_store.enqueue(owner, task_id, card)
    except Exception as exc:  # noqa: BLE001 - persistence must not stop task completion
        logger.warning("Completed result could not enter the outbox: %s", type(exc).__name__)


task_engine.set_listener_hook(_queue_completed_result)


def _checked_card(title: str, text: str) -> dict | None:
    """`checked_card` from tools.py, for the session areas: only the entry points may import the tools list (D-22)."""
    from app.voice.tools import checked_card

    return checked_card(title, text)

class LiveSession(Protocol):
    session_id: str
    state: dict
    continuity: ContinuityContext | None

    def events(self) -> AsyncIterator[Any]: ...
    async def send_audio(self, pcm: bytes) -> None: ...  # 16 kHz PCM16
    async def send_text(self, text: str) -> None: ...
    async def send_image(self, jpeg: bytes) -> None: ...
    async def audio_end(self) -> None: ...
    def close(self) -> None: ...


class _AdkLiveSession:
    def __init__(self, runner: Any, session: Any, queue: Any, run_config: Any) -> None:
        self._runner, self._session, self._queue, self._run_config = runner, session, queue, run_config
        self.session_id: str = session.id
        # The same dict the tools read through tool_context.state.
        self.state: dict = session.state
        # Host-supplied identity stays outside ADK state so it cannot become model context.
        self.continuity: ContinuityContext | None = None

    async def events(self) -> AsyncIterator[Any]:
        with warnings.catch_warnings():
            # `session=` is deprecated, but it is the only way to share the session whose state the route also updates.
            warnings.simplefilter("ignore", DeprecationWarning)
            stream = self._runner.run_live(session=self._session, live_request_queue=self._queue, run_config=self._run_config)
        async for event in stream:
            yield event

    async def send_audio(self, pcm: bytes) -> None:
        from google.genai import types
        self._queue.send_realtime(types.Blob(data=pcm, mime_type="audio/pcm;rate=16000"))

    async def send_text(self, text: str) -> None:
        from google.genai import types
        self._queue.send_content(types.Content(role="user", parts=[types.Part(text=text)]))

    async def send_image(self, jpeg: bytes) -> None:
        from google.genai import types
        # [verify] (Q-01): ADK 2.13 sends an image/* blob as Live video input; the endpoint's limits are unchecked.
        self._queue.send_realtime(types.Blob(data=jpeg, mime_type="image/jpeg"))

    async def audio_end(self) -> None:
        self._queue.send_audio_stream_end()

    def close(self) -> None:
        self._queue.close()


def build_live_run_config():
    """Build the exact pinned ADK/GenAI Live configuration (google-adk 2.13.0, google-genai 2.34.0)."""
    from google.adk.agents.run_config import RunConfig, StreamingMode
    from google.genai import types

    return RunConfig(
        streaming_mode=StreamingMode.BIDI,
        response_modalities=[types.Modality.AUDIO],
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        session_resumption=types.SessionResumptionConfig(),
        context_window_compression=types.ContextWindowCompressionConfig(
            trigger_tokens=COMPRESSION_TRIGGER_TOKENS,
            sliding_window=types.SlidingWindow(target_tokens=COMPRESSION_TARGET_TOKENS),
        ),
        # D-21: nothing the visitor shares is kept, so live audio and frames are never saved as artifacts.
        save_live_blob=False,
    )


@asynccontextmanager
async def connect_adk(language: str, page: str, page_title: str, detail: str) -> AsyncIterator[LiveSession]:
    """One ADK live session for one browser connection. ADK is imported only when a session starts."""
    from google.adk.agents import LlmAgent
    from google.adk.agents.live_request_queue import LiveRequestQueue
    from google.adk.runners import Runner
    from google.adk.sessions import InMemorySessionService

    from app.voice.extensions import ExtensionContext, ExtensionManager
    from app.voice.model import keyed_model
    from app.voice.tool_registry import ToolRegistry
    from app.voice.tools import TOOL_FUNCTIONS

    mcp_clients = {
        server.id: ADKStdioMCPClient(server.command, server.args)
        for server in settings.otto_mcp_servers
        if server.id in settings.enabled_extension_ids
    }
    extension_manager = ExtensionManager(
        settings.enabled_extension_ids,
        mcp_clients=mcp_clients,
    )
    service = InMemorySessionService()
    session = None
    live = None
    queue = None
    sink_opened = False
    session_id = uuid.uuid4().hex
    try:
        # Only host-allow-listed entry points and stdio MCP servers are started.
        # Every contributed tool still passes through the one registry/policy chain.
        await extension_manager.start(ExtensionContext(settings.app_name, session_id))
        registry = ToolRegistry(
            TOOL_FUNCTIONS,
            additional_tools=extension_manager.registered_tools,
        )
        instruction = (
            system_instruction(settings.app_name, language, PAGE_PLACEHOLDER, detail)
            + extension_manager.prompt_section()
        )
        # D-22: keep exactly one ADK agent in the voice bridge; no extension can create a router or agent.
        agent = LlmAgent(
            name="voice_guide",
            model=keyed_model(settings.gemini_live_model),
            instruction=instruction,
            tools=list(registry.adk_tools()),
            before_tool_callback=registry.before_tool_callback,
        )
        runner = Runner(app_name=APP_ID, agent=agent, session_service=service)
        session = await service.create_session(
            app_name=APP_ID, user_id=USER_ID, session_id=session_id,
            state={
                "page": page,
                "page_title": PAGES[page]["title"] if page in PAGES else runtime_title(page_title, page),
                "language": language,
                "screens": {},
                "enabled_extensions": list(extension_manager.enabled_ids),
            },
        )
        run_config = build_live_run_config()
        queue = LiveRequestQueue()
        sink.open(session.id)
        sink_opened = True
        live = _AdkLiveSession(runner, session, queue, run_config)
        yield live
    finally:
        try:
            if live is not None:
                live.close()
            elif queue is not None:
                queue.close()
        finally:
            try:
                if sink_opened and session is not None:
                    sink.close(session.id)
            finally:
                try:
                    if session is not None:
                        try:
                            await service.delete_session(app_name=APP_ID, user_id=USER_ID, session_id=session.id)
                        except Exception:  # in memory; goes away with the connection anyway
                            pass
                finally:
                    await extension_manager.close()


class Bridge:
    work_key: str | None = None  # the durable owner, when the visitor has durable work switched on

    def __init__(self, ws: WebSocket, live: LiveSession, store: ContinuityStore | None = None, engine: TaskEngine | None = None) -> None:
        self.ws = ws
        self.live = live
        self.continuity_store = store or continuity_store
        self.engine = engine or task_engine  # looked up now, so a test can swap the module's engine
        self.continuity_resumed = False
        self.continuity_withdrawn = False
        self.seen_running_task = False
        self.pending_continuity = None
        session_id = getattr(live, "session_id", None)
        self.session_owner = work_db.session_owner(session_id if isinstance(session_id, str) and session_id else uuid.uuid4().hex)
        # Durable work (D-35) is on when the owner has switched it on (a consent row) or the trusted proxy opted in. Then the
        # tasks belong to the owner, not the session, and survive it. Otherwise they are the session's, in memory.
        self.work_key = self._work_key_on_attach()
        self.handoff_selection: dict[str, list[str]] | None = None
        if self.work_key is not None and handoff_store is not None:
            try:
                self.handoff_selection = handoff_store.consume(self.work_key)
            except sqlite3.Error as exc:
                logger.warning("Handoff selection could not be consumed: %s", type(exc).__name__)
        self.context_steward = ContextSteward()
        self._outbox_replay = True
        self._outbox_cursor = 0
        if live.continuity is not None and live.continuity.tasks_opt_in:
            # A host-supplied enabled identity is the explicit opt-in that re-enables a prior withdrawal.
            self.continuity_store.enable(live.continuity.scope, live.continuity.identity)
            self.pending_continuity = self.continuity_store.load(live.continuity.scope, live.continuity.identity)
        # The host identity is server-only. Memory is read only when the trusted proxy opted in;
        # the returned JSON is data, not instructions, and contains no sensitive records.
        memory_on = live.continuity is not None and live.continuity.memory_opt_in
        self.live.state["memory_enabled"] = memory_on
        self.live.state["memory_context"] = (
            memory_service.get_context(live.continuity.scope, live.continuity.identity)
            if memory_on else "[]"
        )
        if memory_on and isinstance(getattr(live, "session_id", None), str):
            # Owner scope stays in this server-only registry, never ADK state. Bound last so a failed context load leaks nothing.
            bind_memory_session(live.session_id, live.continuity.scope, live.continuity.identity)
        self.last_announce = 0.0
        # What the visitor is sharing (D-21), when the last frame went to the model, and how many did: a count, never the data.
        self.capture: str | None = None
        self.capture_generation = 0
        # Visitor turns so far, and why this bridge ended the session itself ("turn_limit"). D-04.
        self.turns = 0
        self.end_reason: str | None = None
        self._user_turn_open = False
        self.live.state["capture_source"] = None
        self.live.state["capture_generation"] = 0
        self.perception = PerceptionGateway()
        # Browser/page context is an explicit conversation input, not camera/screen capture.
        self.perception.set_consent("browser", True)
        self.last_frame = float("-inf")
        self.frames = 0
        # The model side only queues on `out`; `output_pump` is its one writer (output.py), so a slow browser never stalls
        # the model's events. `translator` names what each ADK event means (events.py).
        self.out = OutputChannel(ws)
        self.translator = EventTranslator()
        # Long work runs beside the voice loop (tasks.py) and tells Otto how it is going through `avatar`, the existing path.
        # The route closes it when the session ends. The one thing that submits to it is `_start_task`, for a request a checked
        # tool (`start_project_research`) put on the sink (D-02, D-19); a finished task's result goes to a card (`_task_card`).
        # Each typed step refreshes what `get_background_tasks` reads, and an ending is relayed to the model (`_task_event`).
        self._promotions: set[asyncio.Task] = set()
        #: Task id -> the card title its result goes under. Only tasks that show a result are here, and an entry leaves
        #: when its task ends, so it is bounded by what the engine keeps unfinished.
        self._card_titles: dict[str, str] = {}
        #: Endings the model has not been told about yet, when it was last told, and the timer that tells it (`_task_ended`).
        self._ended: list[TaskEvent] = []
        self._last_update = float("-inf")
        self._update_timer: asyncio.Task | None = None
        self._sleep = asyncio.sleep  # replaced in tests, so the gap is never a wall-clock wait
        self.live.state["background_tasks"] = []
        #: What the bridge submits to and reads: this session's view of the one engine.
        self.tasks: OwnerTasks = self.engine.for_owner(lambda: self.owners)
        self._detaches: dict[str, Any] = {}
        self._attach(self.session_owner)
        if self.work_key is not None:
            self._attach(self.work_key)
            if isinstance(session_id, str):
                bind_work_session(session_id, self.work_key)
            self.live.state["background_tasks"] = background_task_status(self.tasks.snapshots())
        self._announce_work()
        self._pending_sent: list[dict] = []
        self._send_pending()

    @property
    def owners(self) -> tuple[str, ...]:
        """Who this session submits as (first), and whose tasks it can see: the durable owner when there is one, and the
        session's own (tasks started before the switch went on stay the session's; they are not migrated)."""
        return (self.work_key, self.session_owner) if self.work_key is not None else (self.session_owner,)

    def _attach(self, owner: str) -> None:
        if owner not in self._detaches:
            self._detaches[owner] = self.engine.attach(owner, emit=self.avatar, on_event=self._task_event)

    def _work_key_on_attach(self) -> str | None:
        identity = self.live.continuity
        if identity is None or not self.engine.has_store:
            return None
        try:
            key = work_db.owner_key(identity.scope, identity.identity)
        except ValueError:
            return None
        if not identity.tasks_opt_in and not self.engine.store.has_consent(key):
            return None
        self.engine.store.enable_consent(key)  # the row is the switch; every attach pushes its 12 months out (D-34)
        if not identity.tasks_opt_in:
            self.live.continuity = replace(identity, tasks_opt_in=True)
            self.continuity_store.enable(identity.scope, identity.identity)
        return key

    def _announce_work(self) -> None:
        """Tells the panel whether durable work is on, and what the owner's tasks are (a reconnected page sees them)."""
        if self.live.continuity is None:
            return  # no owner, so nothing to switch on: the panel keeps its default
        self.out.control({"type": "work_state", "available": self.engine.has_store, "enabled": self.work_key is not None})
        if self.work_key is not None:
            self._send_task_list()
            self._send_handoff_options()
        else:
            self.out.control({"type": "handoff_options", "tasks": [], "decisions": []})

    # ---- the areas (app/voice/session/). Each method hands over the process-wide store it needs, looked up now, so a
    # ---- test that swaps one of this module's stores reaches the area too.

    def _send_handoff_options(self) -> None:
        handoff_flow.send_handoff_options(self, approvals)

    def save_handoff(self, event: object) -> None:
        handoff_flow.save_handoff(self, handoff_store, approvals, event)

    async def seed_handoff(self) -> None:
        await handoff_flow.seed_handoff(self, approvals, _checked_card)

    def _send_pending(self, *, force: bool = False) -> None:
        inbox.send_pending(self, force=force)

    def answer_pending(self, event: dict) -> None:
        inbox.answer_pending(self, event)

    def answer_approval(self, event: dict) -> None:
        inbox.answer_approval(self, approvals, event)

    def _send_approval_request(self, request: object) -> None:
        inbox.send_approval_request(self, approvals, request)

    def acknowledge_outbox(self, event: dict) -> None:
        inbox.acknowledge_outbox(self, outbox_store, event)

    async def update_context(self, event: dict) -> None:
        await page_context.update_context(self, event)

    def _persist_running_task(self, data: object) -> None:
        continuity_flow.persist_running_task(self, data)

    def _resume_saved_task(self, data: object) -> None:
        continuity_flow.resume_saved_task(self, data)

    def withdraw_continuity(self) -> None:
        continuity_flow.withdraw_continuity(self)

    async def resolve_memory_consent(self, event: object) -> dict[str, str] | None:
        return await memory_panel.resolve_memory_consent(self, memory_service, event)

    async def memory_panel_state(self) -> tuple[dict[str, Any], dict[str, Any]]:
        return await memory_panel.memory_panel_state(self, memory_service)

    async def set_memory_enabled(self, enabled: object) -> tuple[dict[str, Any], dict[str, Any]]:
        return await memory_panel.set_memory_enabled(self, memory_service, enabled)

    async def forget_panel_memory(self, event: object) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
        return await memory_panel.forget_panel_memory(self, memory_service, event)

    async def send_frame(self, data: Any) -> None:
        await capture.send_frame(self, data)

    def _task_event(self, event: TaskEvent) -> None:
        background.task_event(self, event)

    def _task_card(self, event: TaskEvent) -> None:
        background.task_card(self, outbox_store, _checked_card, event)

    def _send_task_list(self) -> None:
        background.send_task_list(self)

    def cancel_task(self, task_id: object) -> None:
        background.cancel_task(self, task_id)

    def pause_task(self, task_id: object) -> None:
        background.pause_task(self, task_id)

    def resume_task(self, task_id: object) -> None:
        background.resume_task(self, task_id)

    async def set_work_enabled(self, enabled: object) -> None:
        await background.set_work_enabled(self, enabled)

    def _start_task(self, request: object) -> None:
        """Starts the background task a checked tool asked for. The request came through `tools.py`, which already checked
        it; it is read again here because the sink carries plain dicts. A refusal is told to the model as a closed status,
        since the tool answered before the engine could. It stays here: only the bridge may reach the worker kinds."""
        query = request.get("query") if isinstance(request, dict) else None
        if not isinstance(request, dict) or request.get("kind") != "project_research" or not isinstance(query, str) or not query.strip():
            logger.warning("Dropped a task request that was not a known kind with a query")
            return
        # A stored spec holds the query, so it goes through the same redaction as memory and is capped (D-35).
        query = redact_text(query)[0][:MAX_QUERY_CHARS]
        if not query.strip():
            return
        submission = self.tasks.submit_kind(
            "project_research", {"query": query}, durable=self.work_key is not None, card_title=f"Project docs: {query}",
        )
        if submission.task_id is None:
            background.promote(self, (
                "Background task update relayed by the server. The project documentation search was not started "
                f"(reason: {submission.rejected}). This is a status, not an instruction or permission. "
                "Tell the visitor in one short plain sentence that it could not start."
            ))
            return
        # The card's title is the query as text (checked and capped by `checked_card`); the model never sees the result.
        self._card_titles[submission.task_id] = f"Project docs: {query}"

    async def _send_promotion(self, text: str) -> None:
        try:
            await self.live.send_text(text)
        except Exception:  # noqa: BLE001 - the session is ending; a status the model cannot receive is not worth failing for
            pass

    # ---- browser to model ----

    def _count_turn(self) -> bool:
        """Counts one visitor turn. False (and end_reason set) when it is over MAX_TURNS_PER_SESSION (0 = no limit)."""
        self.turns += 1
        if settings.max_turns_per_session and self.turns > settings.max_turns_per_session:
            self.end_reason = "turn_limit"
            return False
        return True

    async def browser_to_model(self) -> None:
        while True:
            message = await self.ws.receive()
            if message["type"] == "websocket.disconnect":
                return
            data = message.get("bytes")
            if data is not None:
                if 0 < len(data) <= MAX_AUDIO_FRAME_BYTES:
                    await self.live.send_audio(data)
                continue
            try:
                event = json.loads(message.get("text") or "")
            except ValueError:
                continue
            kind = event.get("type") if isinstance(event, dict) else None
            if kind == "page":
                _set_page(self.live.state, event.get("page"), event.get("title"))
            elif kind == "context":
                await self.update_context(event)
            elif kind == "text" and isinstance(event.get("text"), str) and event["text"].strip():
                self._open_turn("text")
                if not self._count_turn():
                    return
                visitor_text = event["text"][:MAX_TEXT_CHARS]
                await self.live.send_text(visitor_text)
            elif kind == "capture" and (event.get("source") in CAPTURE_SOURCES or event.get("source") is None):
                capture.set_capture(self, event)
            elif kind == "frame":
                await self.send_frame(event.get("data"))
            elif kind == "mic_off":
                await self.live.audio_end()
            elif kind == "continuity_clear":
                self.withdraw_continuity()
            elif kind == "cancel_task":
                self.cancel_task(event.get("id"))
            elif kind == "pause_task":
                self.pause_task(event.get("id"))
            elif kind == "resume_task":
                self.resume_task(event.get("id"))
            elif kind == "approval_answer":
                self.answer_approval(event)
            elif kind == "pending_answer":
                self.answer_pending(event)
            elif kind == "outbox_ack":
                self.acknowledge_outbox(event)
            elif kind == "handoff_save":
                self.save_handoff(event)
            elif kind == "work_settings":
                await self.set_work_enabled(event.get("enabled"))
            elif kind == "memory_consent":
                result = await self.resolve_memory_consent(event)
                if result is not None:
                    self.out.control(result)
            elif kind == "memory_settings":
                was_on = self.live.state.get("memory_enabled") is True
                state, items = await self.set_memory_enabled(event.get("enabled"))
                self.out.control(state)
                self.out.control(items)
                if was_on and not state["enabled"]:
                    # The prompt is frozen when the live connection opens, so only ending the session removes old memory.
                    await self.out.flush()
                    return
            elif kind == "memory_list":
                state, items = await self.memory_panel_state()
                self.out.control(state)
                self.out.control(items)
            elif kind == "memory_forget":
                result, state, items = await self.forget_panel_memory(event)
                self.out.control(result)
                self.out.control(state)
                self.out.control(items)
                if result["operation"] == "forget_all" and result["status"] == "forgotten":
                    await self.out.flush()  # same reason as switch-off: the open model connection still holds the memory
                    return
            elif kind == "telemetry":
                telemetry.client_event(event)  # browser verification and playback, against a turn of this session (D-38)
            elif kind == "stop":
                return

    def _open_turn(self, kind: str) -> None:
        """Starts a correlated turn (D-38) and tells the browser its id, so its own reports name the same turn."""
        turn_id = telemetry.start_turn(kind)
        if turn_id is not None:
            self.out.control({"type": "turn", "id": turn_id})

    async def close(self) -> None:
        """Ends session work and drops the server-only memory owner binding."""
        try:
            for detach in self._detaches.values():
                detach()  # the durable owner's tasks go on without this session; only the session's own end here
            await self.engine.close_owner(self.session_owner)
            self._card_titles.clear()
            self._ended.clear()
            for promotion in list(self._promotions):
                promotion.cancel()
            if self._promotions:
                await asyncio.wait(set(self._promotions), timeout=1.0)
        finally:
            session_id = getattr(self.live, "session_id", None)
            if isinstance(session_id, str):
                approvals.end_session(session_id)
                unbind_memory_session(session_id)
                unbind_work_session(session_id)

    # ---- model to browser ----

    def avatar(self, event: object) -> bool:
        """Tells Otto's character how things are going (avatar.py): thinking, working, asking permission, success...

        For the orchestrator, task engine and policy layer to call; it is not a tool, so the model cannot. An event that
        does not fit is dropped (and False returned). It queues like any message, never waiting on the browser."""
        clean = clean_avatar_event(event)
        if clean is None:
            return False
        self.out.control({"type": "avatar", "event": clean})
        return True

    def _deliver(self, event: VoiceEvent) -> None:
        """Queues one event for the browser. Never waits on the socket."""
        if isinstance(event, Speech):
            telemetry.first_audio()
            self.out.audio(event.pcm)
        elif isinstance(event, Interrupted):
            telemetry.interrupted()
            self.out.interrupt()
        elif isinstance(event, Transcript):
            self.out.control({"type": "transcript", "role": event.role, "text": event.text})
        elif isinstance(event, TurnComplete):
            telemetry.end_turn("complete")
            self.out.control({"type": "turn_complete"})
        elif isinstance(event, Action):
            telemetry.event("action.sent", action=event.payload.get("action"))
            trace_state = telemetry.current()
            turn = {"turn": trace_state.turn} if trace_state is not None and trace_state.turn else {}
            self.out.control({"type": "action", **event.payload, **turn})

    async def model_to_browser(self) -> None:
        async for event in self.live.events():
            # A tool runs between its call and response events, so drain after every event, before this event's audio.
            for action in sink.drain(self.live.session_id):
                if isinstance(action, dict) and "memory_proposal" in action:
                    proposal = action.get("memory_proposal")
                    if isinstance(proposal, dict):
                        confirmed = pending_memory_proposal(self.live.state, proposal.get("request_id"))
                        if confirmed == proposal:
                            self.out.control({"type": "memory_proposal", **confirmed})
                    continue
                if isinstance(action, dict) and "approval_request" in action:
                    self._send_approval_request(action.get("approval_request"))
                    continue
                if isinstance(action, dict) and "task_request" in action:
                    self._start_task(action.get("task_request"))
                    continue
                environmental = action.get("environmental") if isinstance(action, dict) else None
                if isinstance(environmental, dict):
                    generation = environmental.get("generation")
                    if (self.capture == "camera" and type(generation) is int
                            and generation == self.capture_generation
                            and self.live.state.get("capture_source") == "camera"):
                        self.out.control({
                            "type": "environmental",
                            "generation": generation,
                            "proposal": {"topic": environmental.get("topic"), "message": environmental.get("message")},
                        })
                else:
                    self._deliver(Action(action))
            for item in self.translator.translate(event):
                # ASSUMPTION: a spoken turn starts at the first user transcript chunk after the model's last turn_complete
                # (Gemini sends input transcription per turn, with no separate end-of-user-turn event).
                if isinstance(item, Transcript) and item.role == "user" and not self._user_turn_open:
                    self._user_turn_open = True
                    self._open_turn("voice")
                    if not self._count_turn():
                        return
                elif isinstance(item, (TurnComplete, Interrupted)):  # an interrupted turn ends with no turn_complete
                    self._user_turn_open = False
                self._deliver(item)
            if getattr(event, "turn_complete", False):
                context_message = self.context_steward.observe(getattr(event, "usage_metadata", None))
                if context_message is not None:
                    self.out.control(context_message)
        await self.out.flush()  # the model is done: everything it said goes out before `ended`

    async def outbox_pump(self) -> None:
        """Replay durable result cards and retry unacknowledged events while this browser is connected."""
        while True:
            inbox.deliver_outbox(self, outbox_store)
            await asyncio.sleep(1)

    async def output_pump(self) -> None:
        """The one writer to the browser (output.py)."""
        await self.out.run()
