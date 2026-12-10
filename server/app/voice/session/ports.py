"""What the session modules may touch on a `Bridge`. The bridge satisfies it; tests may pass any object that does."""
from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable, Protocol

from app.voice.continuity_store import ContinuityStore
from app.voice.events import VoiceEvent
from app.voice.output import OutputChannel
from app.voice.perception import PerceptionGateway
from app.voice.tasks import OwnerTasks, TaskEngine, TaskEvent


class SessionHost(Protocol):
    # The live session, the one writer to the browser, and this session's view of the task engine.
    live: Any
    out: OutputChannel
    engine: TaskEngine
    tasks: OwnerTasks
    session_owner: str
    work_key: str | None
    # Continuity (D-20).
    continuity_store: ContinuityStore
    continuity_resumed: bool
    continuity_withdrawn: bool
    seen_running_task: bool
    pending_continuity: Any
    # Page context and capture (D-21, D-23).
    perception: PerceptionGateway
    last_announce: float
    capture: str | None
    capture_generation: int
    last_frame: float
    frames: int
    # Handoff, pending items and the outbox (D-35).
    handoff_selection: dict[str, list[str]] | None
    _pending_sent: list[dict]
    _outbox_replay: bool
    _outbox_cursor: int
    # Background tasks.
    _detaches: dict[str, Any]
    _card_titles: dict[str, str]
    _ended: list[TaskEvent]
    _last_update: float
    _update_timer: asyncio.Task | None
    _promotions: set[asyncio.Task]
    _sleep: Callable[[float], Awaitable[Any]]

    # The bridge's methods other areas call (each injects the stores it owns).
    def avatar(self, event: object) -> bool: ...
    def _deliver(self, event: VoiceEvent) -> None: ...
    def _attach(self, owner: str) -> None: ...
    def _announce_work(self) -> None: ...
    def _send_task_list(self) -> None: ...
    def _send_handoff_options(self) -> None: ...
    def _send_pending(self, *, force: bool = False) -> None: ...
    def _task_card(self, event: TaskEvent) -> None: ...
    def _persist_running_task(self, data: object) -> None: ...
    def _resume_saved_task(self, data: object) -> None: ...
    def withdraw_continuity(self) -> None: ...
    async def _send_promotion(self, text: str) -> None: ...
