"""The task engine (TASK-01, #49): long work that runs beside the live voice session, never inside it.

A *worker* is an async function the server (never the model) hands to `TaskEngine.submit`. The engine runs it as its own
asyncio task, so the voice loop keeps turning while it works, and reports how it is going through `emit`, which the bridge
points at `Bridge.avatar` (avatar.py). That is the existing event path: this module adds no event bus, no tool and no
action route (D-19, D-22), and it imports nothing above it in the chain (`test_architecture.py`).

Lifecycle (`TRANSITIONS` is the only way a state changes):

    created -> queued -> running <-> waiting -> verifying -> completed
                  \\<-> paused  \\-> failed        \\-> failed
    any non-terminal state -> cancelled; running, waiting or verifying -> interrupted (a restart) -> queued or failed
    running or waiting -> needs_you (a worker asked the visitor, #174) -> queued (answered), failed (expired) or cancelled

A worker asks with `await ctx.ask(reason, action, ...)`. The first time, the engine opens a pending item (pending.py) and ends
the coroutine, so nothing waits up to 24 hours; the task is `needs_you` and holds no slot. The visitor's answer is stored as an
`answer` input and the task is queued: it re-runs by the same path as a restart (from `ctx.stage`), and `ask` now returns the
answer. An item nobody answers in time is expired by the sweeper, and its task fails with the reason `expired`.

One engine serves the whole process (#172, D-35). A task has an *owner*. A session owner's tasks live in memory and end with
the session (`close_owner`). A durable owner's tasks are written through to a store on every step; on a restart the engine
marks the ones that were running as `interrupted`, and `start` re-runs the resumable ones, delivering only the inputs a worker
never took. Without a store the engine is the in-memory one it always was.

Bounds, per owner: `MAX_ACTIVE` unfinished tasks (more are `Rejected("busy")`),
`MAX_RUNNING` at once (the rest wait in a queue, in order; `MAX_RUNNING_TOTAL` across owners), `MAX_RETRIES`, `MAX_TIMEOUT`, and `MAX_KEPT` finished tasks
(their results are dropped after that). A timeout is final and never retried, so a stuck worker cannot loop. A task whose
`verify` does not return exactly `True` is `failed` ("verification_failed"), never `completed` (POL-02's rule: a failed
check is a failure). An exception's text is never stored or sent: it can carry anything.

Priority (`low`, `normal`, `high`): a free slot goes to the highest first; only `high` preempts (`submit`). At most
`MAX_SUBMITTED` tasks per session (a durable owner: per 24 hours). Each step is a `TaskEvent` for one listener, the bridge (`on_event`), beside `emit`,
which carries the same steps to Otto's face; neither is a bus, and both go quiet when the engine closes.

Pure asyncio: no FastAPI, no ADK. The only I/O is the store it is handed (`task_store.py`), which it knows by shape, not by import.
"""
from __future__ import annotations

import asyncio
import contextvars
import json
import logging
import math
import sqlite3
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Awaitable, Callable, Literal, Mapping

from app.voice.runtime import is_runtime_id, runtime_title

logger = logging.getLogger(__name__)

State = Literal[
    "created", "queued", "running", "waiting", "verifying", "paused", "interrupted", "needs_you", "completed", "failed", "cancelled",
]
Reason = Literal["error", "timeout", "verification_failed", "cancelled", "preempted", "interrupted", "expired"]
Priority = Literal["low", "normal", "high"]
CancelOutcome = Literal["cancelled", "not_found", "already_finished", "not_cancellable"]

TRANSITIONS: dict[str, frozenset[str]] = {
    "created": frozenset({"queued", "cancelled"}),
    "queued": frozenset({"running", "paused", "cancelled"}),
    "running": frozenset({"waiting", "verifying", "completed", "failed", "cancelled", "paused", "interrupted", "needs_you"}),
    "waiting": frozenset({"running", "failed", "cancelled", "paused", "interrupted", "needs_you"}),
    "verifying": frozenset({"completed", "failed", "cancelled", "interrupted"}),
    "paused": frozenset({"queued", "cancelled"}),
    "interrupted": frozenset({"queued", "failed", "cancelled"}),
    "needs_you": frozenset({"queued", "failed", "cancelled"}),
    "completed": frozenset(),
    "failed": frozenset(),
    "cancelled": frozenset(),
}
STATES = frozenset(TRANSITIONS)
TERMINAL = frozenset({"completed", "failed", "cancelled"})
REASONS = frozenset({"error", "timeout", "verification_failed", "cancelled", "preempted", "interrupted", "expired"})
#: Higher wins a free slot first; only "high" may push out lower-priority work (see `submit`).
RANK: dict[str, int] = {"low": 0, "normal": 1, "high": 2}
#: States that hold a running slot. `paused` and `interrupted` do not.
_RUNNING = frozenset({"running", "waiting", "verifying"})

MAX_ACTIVE = 4
MAX_RUNNING = 2
#: Running tasks across every owner: the process is one machine.
MAX_RUNNING_TOTAL = 8
MAX_KEPT = 20
#: Tasks one session may ever submit: a bound on churn, since a session is billed by the minute (D-04). A durable owner gets
#: the same count over a rolling day, read from the store.
MAX_SUBMITTED = 100
SUBMITTED_WINDOW = 24 * 3600
MAX_RETRIES = 2
#: A task that keeps being interrupted (a crash loop) is failed after this many runs instead of re-run again.
MAX_RERUNS = 5
DEFAULT_TIMEOUT = 30.0
MAX_TIMEOUT = 300.0
MAX_BACKOFF = 10.0
#: How long `close` waits for cancelled workers before it gives up on one that will not stop.
CLOSE_TIMEOUT = 5.0
RESULT_CHARS = 500
NOTE_CHARS = 140
CARD_TITLE_CHARS = 80
MAX_SPEC_BYTES = 1024
#: A durable task and its inputs are kept 30 days (Q-14, D-35).
TASK_RETENTION = 30 * 86400
SWEEP_SECONDS = 60.0
#: The most tasks `task_list_items` sends to the browser.
MAX_LISTED = 20

#: What Otto shows when a task ends badly. Fixed text: nothing a worker or an exception says reaches the visitor.
_FAILURE_MESSAGES = {
    "error": "Something went wrong.",
    "timeout": "It took too long.",
    "verification_failed": "I could not confirm it worked.",
    "cancelled": "Cancelled.",
    "preempted": "Stopped to make room.",
    "interrupted": "Stopped when the server restarted.",
    "expired": "No answer in time.",
}


def _unix_now() -> float:
    return datetime.now().timestamp()


class RetryableError(Exception):
    """A worker raises this for a failure worth another attempt (at most `retries`, itself capped at MAX_RETRIES)."""


@dataclass(frozen=True)
class TaskSnapshot:
    """What anyone outside the engine may see of a task. Immutable, so nothing can change a task through it."""
    id: str
    title: str
    state: State
    progress: float
    note: str | None
    result: str | None
    reason: Reason | None
    attempts: int
    priority: Priority = "normal"
    owner: str = ""
    card_title: str | None = None


@dataclass(frozen=True)
class TaskEvent:
    """One typed step in a task's life, for whoever owns the engine (the bridge). Nothing a worker wrote (its result or
    note) travels in an event. The state, reason and priority are closed values; the title is server-set text and is the
    one free-text field, so whoever shows it to the model must label it untrusted."""
    id: str
    title: str
    state: State
    reason: Reason | None
    progress: float
    priority: Priority
    started: bool  # it held a slot at some point, so an ending is news


@dataclass(frozen=True)
class Submission:
    """The result of `submit`: a task id, or why there is none. Never an exception for an expected refusal."""
    task_id: str | None = None
    rejected: Literal["busy", "closed", "invalid", "limit"] | None = None

    @property
    def ok(self) -> bool:
        return self.task_id is not None


@dataclass(frozen=True)
class TaskInput:
    """One later input for a running task (a visitor's answer, say). Read with `TaskContext.next_input`, acknowledged with `take`."""
    id: str
    kind: str
    payload: dict


#: What a worker may ask the visitor (pending.REASONS) and how risky the thing is. The engine checks them itself: it is a leaf.
ASK_REASONS = frozenset({"approval", "input", "confirmation", "retry"})
ASK_RISKS = frozenset({"low", "medium", "high"})
ANSWER_TEXT_CHARS = 200
AnswerOutcome = Literal["ok", "not_found", "bad_token", "already_answered", "expired", "bad_answer"]


class _NeedsYou(BaseException):
    """Raised by `TaskContext.ask` to end the coroutine while the visitor decides. A BaseException, so a worker's own
    `except Exception` cannot swallow it; `_run` is the only place that catches it."""


Worker = Callable[["TaskContext"], Awaitable["str | None"]]
Verifier = Callable[["str | None"], Awaitable[bool]]


@dataclass(frozen=True)
class KindSpec:
    """A kind of durable work: how to rebuild its worker from the stored spec after a restart. A durable task is never a
    closure, because a closure cannot be stored."""
    title: str  # the server-set label; never built from model text
    build: Callable[[dict], Worker]
    verify: Verifier | None = None
    timeout: float = DEFAULT_TIMEOUT
    #: True when running the worker again is safe (a read-only search). False: a restart fails the task instead.
    resumable: bool = True
    #: The only keys a spec may carry.
    spec_keys: frozenset[str] = frozenset()
    #: Whether the task's result is kept (500 characters) for a card. Otherwise it is never stored.
    card: bool = False


class TaskContext:
    """What a worker may do to its own task: report progress, say it is waiting, keep a stage, read its inputs. Nothing else."""

    def __init__(self, engine: "TaskEngine", record: "_Record") -> None:
        self._engine = engine
        self._record = record

    def progress(self, fraction: float, note: str | None = None) -> None:
        """0 to 1 (clamped; a non-number is ignored). Moves a waiting task back to running."""
        self._engine._progress(self._record, fraction, note)

    def waiting(self, note: str | None = None) -> None:
        """The task is waiting on something outside itself (a person, a service). It still holds its slot."""
        self._engine._wait_on(self._record, note)

    @property
    def stage(self) -> str | None:
        """The last stage this task saved, so a re-run after a restart can skip work already finished."""
        return self._record.stage

    def set_stage(self, stage: str) -> None:
        """Saves a stage (a runtime id). Anything else is ignored."""
        self._engine._set_stage(self._record, stage)

    async def next_input(self) -> TaskInput | None:
        """The oldest input not yet taken, or None. Never waits. Marks it delivered; it is delivered again after a restart
        until `take` acknowledges it."""
        return self._engine._next_input(self._record)

    def take(self, input_id: str) -> None:
        """Acknowledges an input this run was given: it is never delivered again."""
        self._engine._take(self._record, input_id)

    async def ask(self, reason: str, action: str, risk: str = "low", expires_in: float = 24 * 3600,
                  *, tool: str | None = None, arguments: dict | None = None) -> dict:
        """Asks the visitor and returns the answer, a closed dict by reason: `approval` {"approved": bool}, `confirmation`
        {"confirmed": bool}, `retry` {"retry": bool}, `input` {"text": str}. The first call ends this run (the task is
        `needs_you`); the answer re-runs the worker from its stage, and this call then returns it. Do the work that must not
        repeat before `set_stage`, and call `ask` again at the same point on the re-run. `action` is a server label, never
        model text. For `approval` with a `tool` and `arguments`, an approval row is opened too: the worker calls
        `ApprovalCenter.consume` with the same tool and arguments before it acts."""
        return await self._engine._ask(self._record, reason, action, risk, expires_in, tool, arguments)


@dataclass
class _Record:
    id: str
    title: str
    worker: Worker | None
    verify: Verifier | None
    timeout: float
    retries: int
    backoff: float
    cancellable: bool
    priority: Priority = "normal"
    seq: int = 0
    state: State = "created"
    progress: float = 0.0
    note: str | None = None
    result: str | None = None
    reason: Reason | None = None
    attempts: int = 0
    runner: asyncio.Task | None = None
    started: bool = False  # it has held a slot, so `working` was sent and an ending must be sent too
    owner: str = ""
    kind: str | None = None  # set for a task rebuilt from a spec (`submit_kind`); None for a closure from `submit`
    spec: dict = field(default_factory=dict)
    durable: bool = False  # written through to the store
    stage: str | None = None
    card_title: str | None = None
    created_at: int = 0
    expires_at: int = 0
    delivered: set = field(default_factory=set)  # input ids given to the current run
    answers: list = field(default_factory=list)  # (id, payload) of a session task's answers not yet taken (never stored)

    def snapshot(self) -> TaskSnapshot:
        return TaskSnapshot(self.id, self.title, self.state, self.progress, self.note, self.result, self.reason, self.attempts,
                            self.priority, self.owner, self.card_title)


def _clip(value: object, limit: int) -> str | None:
    """Plain single-line text, capped; None when nothing is left (D-18: a result is text, never markup)."""
    if not isinstance(value, str):
        return None
    return " ".join(value.split())[:limit].strip() or None


class TaskEngine:
    def __init__(
        self,
        emit: Callable[[dict], Any] | None = None,
        *,
        on_event: Callable[[TaskEvent], Any] | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        store: Any = None,
        kinds: Mapping[str, KindSpec] | None = None,
        clock: Callable[[], float] = _unix_now,
        pending_durable: Any = None,
        pending_session: Any = None,
    ) -> None:
        """`emit` and `on_event` listen to the default owner `""`, as they always did. A bridge instead `attach`es to its
        own owner. `store` is a `SQLiteTaskStore` (or anything shaped like one): without it nothing is durable."""
        self._store = store
        self._kinds: Mapping[str, KindSpec] = kinds or {}
        self._clock = clock
        self._sleep = sleep
        self._listeners: dict[str, list[tuple[Callable | None, Callable | None]]] = {}
        if emit is not None or on_event is not None:
            self._listeners[""] = [(emit, on_event)]
        self._hook: Callable[[str, TaskSnapshot], Any] | None = None
        #: `PendingStore`s by shape (this module imports none): a durable owner's lives beside its tasks, a session owner's in memory.
        self._pending_durable = pending_durable
        self._pending_session = pending_session
        self._tokens: dict[str, str] = {}  # item id -> the raw resume token, kept in memory only
        self._approval_hooks: tuple[Callable[..., Any], Callable[..., Any]] | None = None
        self._records: dict[str, _Record] = {}
        self._queue: list[str] = []
        self._count = 0
        self._seq = 0
        self._submitted: dict[str, int] = {}
        self._closed = False
        self._closed_owners: set[str] = set()
        self._sweeper: asyncio.Task | None = None
        self._runners: set[asyncio.Task] = set()  # kept apart from the records, so eviction cannot hide one from `close`

    @property
    def has_store(self) -> bool:
        return self._store is not None

    @property
    def store(self) -> Any:
        return self._store

    # ---- owners and listeners ----

    def attach(self, owner: str, *, emit: Callable[[dict], Any] | None, on_event: Callable[[TaskEvent], Any] | None) -> Callable[[], None]:
        """Sends one owner's task events to `emit` and `on_event`. Several sessions of one owner may attach. Returns the detach."""
        entry = (emit, on_event)
        self._listeners.setdefault(owner, []).append(entry)

        def detach() -> None:
            try:
                self._listeners.get(owner, []).remove(entry)
            except ValueError:
                pass

        return detach

    def for_owner(self, owners: Callable[[], tuple[str, ...]]) -> "OwnerTasks":
        """A view of this engine for a session (the bridge's `tasks`); see `OwnerTasks`."""
        return OwnerTasks(self, owners)

    def set_listener_hook(self, hook: Callable[[str, TaskSnapshot], Any]) -> None:
        """`hook(owner, snapshot)` runs when a durable task ends, whether or not anyone is attached (the outbox, #175)."""
        self._hook = hook

    def set_approval_hooks(self, request: Callable[..., Any], decide: Callable[..., Any]) -> None:
        """How an `approval` item reaches the approval center (the bridge owns it, D-22). `request(owner, task_id, tool,
        arguments, risk)` returns a request id or None; `decide(owner, request_id, approved)` records the visitor's answer."""
        self._approval_hooks = (request, decide)

    # ---- starting and stopping ----

    def submit(
        self,
        title: str,
        worker: Worker,
        *,
        verify: Verifier | None = None,
        timeout: float = DEFAULT_TIMEOUT,
        retries: int = 0,
        backoff: float = 1.0,
        cancellable: bool = True,
        priority: Priority = "normal",
        owner: str = "",
    ) -> Submission:
        """Queues `worker` and returns at once; it never waits for the work. Call from the running event loop.

        A `high` task that finds its owner full (every slot, or every unfinished-task place, taken) cancels the lowest
        lower-priority running task that may be cancelled, with the reason "preempted", rather than waiting behind it or being
        refused. Nothing else preempts: `normal` and `low` wait their turn. A closure cannot be stored, so this is in-memory
        only; a durable task goes through `submit_kind`."""
        if (not callable(worker) or (verify is not None and not callable(verify)) or not self._number(timeout)
                or not self._number(backoff) or priority not in RANK):
            return Submission(rejected="invalid")
        refused = self._admit(owner, priority, durable=False)
        if refused is not None:
            return refused
        self._count += 1
        record = _Record(
            id=f"task-{self._count}",
            title=runtime_title(title, "Task"),
            worker=worker,
            verify=verify,
            timeout=min(max(float(timeout), 0.001), MAX_TIMEOUT),
            retries=retries if type(retries) is int and retries > 0 else 0,
            backoff=min(max(float(backoff), 0.0), MAX_BACKOFF),
            cancellable=bool(cancellable),
            priority=priority,
            owner=owner,
        )
        record.retries = min(record.retries, MAX_RETRIES)
        return self._enqueue(record)

    def submit_kind(
        self,
        owner: str,
        kind: str,
        spec: dict,
        *,
        priority: Priority = "normal",
        durable: bool = False,
        card_title: str | None = None,
    ) -> Submission:
        """Queues a task of a registered kind, rebuilt from `spec` whenever it runs. With `durable` it is stored, so it
        survives a restart; that needs a store and a durable owner. `spec` may carry only the kind's own keys."""
        info = self._kinds.get(kind)
        if (info is None or priority not in RANK or not isinstance(spec, dict) or not set(spec) <= info.spec_keys
                or (durable and self._store is None)):
            return Submission(rejected="invalid")
        if durable and not self._store.has_consent(owner):  # switched off elsewhere (another tab): nothing may be written
            return Submission(rejected="invalid")
        try:
            if len(json.dumps(spec)) > MAX_SPEC_BYTES:
                return Submission(rejected="invalid")
        except (TypeError, ValueError):
            return Submission(rejected="invalid")
        refused = self._admit(owner, priority, durable=durable)
        if refused is not None:
            return refused
        if durable:
            task_id = self._store.new_id()
            self._store.note_submit(owner)
        else:
            self._count += 1
            task_id = f"task-{self._count}"
        record = _Record(
            id=task_id,
            title=runtime_title(info.title, "Task"),
            worker=None,
            verify=info.verify,
            timeout=min(max(float(info.timeout), 0.001), MAX_TIMEOUT),
            retries=0,
            backoff=1.0,
            cancellable=True,
            priority=priority,
            owner=owner,
            kind=kind,
            spec=dict(spec),
            durable=durable,
            card_title=_clip(card_title, CARD_TITLE_CHARS) if info.card else None,
        )
        return self._enqueue(record)

    def _admit(self, owner: str, priority: str, *, durable: bool) -> Submission | None:
        """The checks every new task passes: not closed, under the owner's count, and a place (made by preempting for `high`)."""
        if self._closed or owner in self._closed_owners:
            return Submission(rejected="closed")
        if durable:
            if self._store.count_since(owner, int(self._clock()) - SUBMITTED_WINDOW) >= MAX_SUBMITTED:
                return Submission(rejected="limit")
        elif self._submitted.get(owner, 0) >= MAX_SUBMITTED:
            return Submission(rejected="limit")
        if self._active(owner) >= MAX_ACTIVE:
            # More unfinished tasks than slots means every slot is taken, so the one victim must be a running task: it
            # frees a place and a slot together.
            if RANK[priority] < RANK["high"] or not self._preempt(RANK[priority], owner):
                return Submission(rejected="busy")
        return None

    def _enqueue(self, record: _Record) -> Submission:
        self._seq += 1
        record.seq = self._seq
        record.created_at = int(self._clock())
        record.expires_at = record.created_at + TASK_RETENTION
        if not record.durable:
            self._submitted[record.owner] = self._submitted.get(record.owner, 0) + 1
        self._records[record.id] = record
        self._transition(record, "queued")
        self._queue.append(record.id)
        if RANK[record.priority] == RANK["high"] and self._free_slots(record.owner) == 0:
            self._preempt(RANK["high"], record.owner)
        self._pump()
        return Submission(task_id=record.id)

    def cancel(self, task_id: str, *, owner: str | None = None) -> CancelOutcome:
        """Stops a task now. A running task that was submitted `cancellable=False` is refused; a queued one never is.
        With `owner`, a task of another owner is `not_found`."""
        record = self._records.get(task_id)
        if record is None or (owner is not None and record.owner != owner):
            return "not_found"
        if record.state in TERMINAL:
            return "already_finished"
        if record.state != "queued" and not record.cancellable:
            return "not_cancellable"
        self._cancel(record)
        self._pump()
        return "cancelled"

    def pause(self, task_id: str, *, owner: str) -> Literal["paused", "not_found", "not_pausable", "already_finished"]:
        """Stops a queued, running or waiting task and frees its slot; `resume` queues it again. A task being verified, or
        one that cannot be stopped safely, is refused. A paused task stays paused across a restart."""
        record = self._records.get(task_id)
        if record is None or record.owner != owner:
            return "not_found"
        if record.state in TERMINAL:
            return "already_finished"
        if record.state == "paused":
            return "paused"
        if record.state not in ("queued", "running", "waiting") or not record.cancellable:
            return "not_pausable"
        self._detach_runner(record)
        if record.id in self._queue:
            self._queue.remove(record.id)
        self._transition(record, "paused")
        self._pump()
        return "paused"

    def resume(self, task_id: str, *, owner: str) -> Literal["resumed", "not_found", "not_paused"]:
        """Queues a paused task again. It re-runs from its saved stage, and only untaken inputs are delivered."""
        record = self._records.get(task_id)
        if record is None or record.owner != owner:
            return "not_found"
        if record.state != "paused":
            return "not_paused"
        self._transition(record, "queued")
        self._queue.append(record.id)
        self._pump()
        return "resumed"

    def add_input(self, task_id: str, kind: str, payload: dict, *, owner: str) -> str | None:
        """Stores a later input for a durable task, for its worker's `next_input`. None when it cannot be stored."""
        record = self._records.get(task_id)
        if record is None or record.owner != owner or not record.durable or record.state in TERMINAL or self._store is None:
            return None
        if not isinstance(kind, str) or not isinstance(payload, dict):
            return None
        return self._store.add_input(task_id, owner, kind, payload)

    # ---- pending items: work that needs the visitor (#174) ----

    def _store_for(self, record: _Record) -> Any:
        return self._pending_durable if record.durable else self._pending_session

    def pending_items(self, owner: str) -> list[dict]:
        """The owner's open items for the page: closed fields and the resume token. At most `pending.MAX_OPEN`. A store that
        fails is an empty list, not an error: the page just shows nothing."""
        out: list[dict] = []
        for store in (self._pending_durable, self._pending_session):
            if store is None:
                continue
            try:
                for item in store.list_open(owner):
                    record = self._records.get(item.task_id)
                    if record is None or record.state != "needs_you":
                        continue
                    token = self._tokens.get(item.id) or store.reissue(item.id)  # after a restart only the hash is stored
                    if token is None:
                        continue
                    self._tokens[item.id] = token
                    out.append({"id": item.id, "task_id": item.task_id, "reason": item.reason, "action": item.action,
                                "risk": item.risk, "expires_at": item.expires_at, "token": token})
            except sqlite3.Error as exc:
                logger.warning("Pending items unavailable: %s", type(exc).__name__)
        return out

    def answer(self, item_id: str, token: str, answer: object, *, owner: str) -> AnswerOutcome:
        """The visitor's answer to an item: checked against the item's reason, then the task is queued and re-runs with it.
        A wrong token, a second answer, an expired item or a wrong-shaped answer changes nothing. `retry: false` ends the
        task (`error`). Only the bridge calls this, for the browser's `pending_answer` (D-22)."""
        for store in (self._pending_durable, self._pending_session):
            if store is None:
                continue
            try:
                item = store.get(item_id, owner)
                if item is None:
                    continue
                clean = self._clean_answer(item.reason, answer)
                if clean is None:
                    return "bad_answer"
                record = self._records.get(item.task_id)
                if record is None or record.state != "needs_you":
                    return "not_found"
                status = store.check(item_id, token, owner=owner)
                if status != "ok":
                    return status
                if not self._store_answer(record, clean):
                    return "not_found"
                store.answer(item_id, token, owner=owner)
            except sqlite3.Error as exc:
                logger.warning("Pending answer failed: %s", type(exc).__name__)
                return "not_found"
            self._tokens.pop(item_id, None)
            if item.reason == "approval" and item.approval_request_id and self._approval_hooks is not None:
                self._approval_hooks[1](owner, item.approval_request_id, clean["approved"])
            if item.reason == "retry" and clean["retry"] is False:
                self._fail(record, "error")
            else:
                self._transition(record, "queued")
                self._queue.append(record.id)
            self._pump()
            return "ok"
        return "not_found"

    @staticmethod
    def _clean_answer(reason: str, answer: object) -> dict | None:
        """The closed answer for a reason, or None when it does not fit. A boolean is a real boolean, never a string."""
        if not isinstance(answer, dict):
            return None
        key = {"approval": "approved", "confirmation": "confirmed", "retry": "retry"}.get(reason)
        if key is not None:
            return {key: answer[key]} if set(answer) == {key} and type(answer[key]) is bool else None
        text = answer.get("text")
        if reason == "input" and set(answer) == {"text"} and isinstance(text, str):
            return {"text": " ".join(text.split())[:ANSWER_TEXT_CHARS]}
        return None

    def _store_answer(self, record: _Record, payload: dict) -> bool:
        """Keeps the answer for the re-run: in the store for a durable task (so a restart still has it), else in memory."""
        if record.durable:
            return self._store is not None and self._store.add_input(record.id, record.owner, "answer", payload) is not None
        record.answers.append(("i-" + str(len(record.answers) + record.attempts), payload))
        return True

    def _untaken_answer(self, record: _Record) -> dict | None:
        """The oldest answer this task has not taken, marked taken, or None."""
        if record.durable:
            if self._store is None:
                return None
            for input_id, kind, payload in self._store.untaken(record.id):
                if kind == "answer" and isinstance(payload, dict):
                    self._store.mark_taken(input_id)
                    return payload
            return None
        return record.answers.pop(0)[1] if record.answers else None

    async def _ask(self, record: _Record, reason: object, action: object, risk: object, expires_in: object,
                   tool: object, arguments: object) -> dict:
        answer = self._untaken_answer(record)
        if answer is not None:
            return answer
        if reason not in ASK_REASONS or risk not in ASK_RISKS or not isinstance(action, str) or record.state not in ("running", "waiting"):
            raise ValueError("A worker may ask only for approval, input, confirmation or retry, with a label and a known risk.")
        store = self._store_for(record)
        if store is None:
            raise RuntimeError("No pending store for this task.")
        try:
            if record.durable and not self._store.has_consent(record.owner):  # switched off in another tab: write nothing
                raise RuntimeError("Durable work is switched off for this owner.")
        except sqlite3.Error as exc:
            logger.warning("Consent check failed: %s", type(exc).__name__)
            raise RuntimeError("The pending item could not be stored.") from exc
        approval_id: str | None = None
        if reason == "approval" and isinstance(tool, str) and isinstance(arguments, dict):
            if self._approval_hooks is None:
                raise RuntimeError("No approval center for this task.")
            approval_id = self._approval_hooks[0](record.owner, record.id, tool, arguments, risk)
            if not isinstance(approval_id, str):
                raise RuntimeError("The approval could not be opened.")
        try:
            opened = store.open(owner=record.owner, task_id=record.id, reason=reason, action=runtime_title(action, "Needs you"),
                                risk=risk, expires_in=expires_in, approval_request_id=approval_id)  # type: ignore[arg-type]
        except sqlite3.Error as exc:
            logger.warning("Pending item could not be stored: %s", type(exc).__name__)
            raise RuntimeError("The pending item could not be stored.") from exc
        if opened is None:
            raise RuntimeError("Too many items are waiting for the visitor.")
        self._tokens[opened[0].id] = opened[1]
        raise _NeedsYou()

    async def start(self) -> None:
        """Brings durable work back after a restart, then starts the sweeper. A task left running by a crash is marked
        interrupted first; each interrupted task of a resumable kind goes back in the queue, and any other fails with the
        reason `interrupted`. A paused task stays paused. A no-op without a store."""
        if self._closed or (self._store is None and self._pending_session is None):
            return
        consent: dict[str, bool] = {}
        for row in self._store.load_live() if self._store is not None else []:
            owner = row["owner_key"]
            if owner not in consent:
                consent[owner] = self._store.has_consent(owner)
            if not consent[owner]:  # the owner switched durable work off (or it lapsed): their rows go, nothing re-runs
                self._store.delete_task(row["id"])
                continue
            self._adopt(row)
        self._pump()
        if self._sweeper is None:
            # An empty context: the sweeper outlives the session that first started it, so it must not carry its telemetry ids.
            self._sweeper = asyncio.get_running_loop().create_task(self._sweep_loop(), name="task-sweeper", context=contextvars.Context())

    def _adopt(self, row: dict) -> None:
        if row["id"] in self._records:
            return
        self._seq += 1
        record = _Record(
            id=row["id"], title=row["title"], worker=None, verify=None, timeout=DEFAULT_TIMEOUT, retries=0, backoff=1.0,
            cancellable=bool(row["cancellable"]), priority=row["priority"] if row["priority"] in RANK else "normal",
            seq=self._seq, state=row["state"] if row["state"] in STATES else "failed", progress=float(row["progress"]),
            result=row["result"], reason=row["reason"] if row["reason"] in REASONS else None, attempts=int(row["attempts"]),
            started=int(row["attempts"]) > 0, owner=row["owner_key"], kind=row["kind"],
            spec=row["spec"] if isinstance(row["spec"], dict) else {}, durable=True, stage=row["stage"],
            card_title=row["card_title"], created_at=int(row["created_at"]), expires_at=int(row["expires_at"]),
        )
        info = self._kinds.get(record.kind or "")
        if info is not None:
            record.verify, record.timeout = info.verify, min(max(float(info.timeout), 0.001), MAX_TIMEOUT)
        self._records[record.id] = record
        if record.state in TERMINAL or record.state == "paused":
            return
        if record.state == "needs_you":
            # The item survives the restart. A crash between storing the answer and queueing the task is finished here; a task
            # whose item is gone (swept, or the store was reset) cannot be answered, so it fails instead of waiting for ever.
            try:
                answered = any(kind == "answer" for _, kind, _ in self._store.untaken(record.id))
                has_item = self._pending_durable is not None and self._pending_durable.open_for_task(record.id) is not None
            except sqlite3.Error as exc:
                logger.warning("Pending recovery failed: %s", type(exc).__name__)
                answered, has_item = False, False
            if answered:
                self._transition(record, "queued")
                self._queue.append(record.id)
            elif not has_item:
                self._fail(record, "expired")
            return
        if record.state in _RUNNING:  # a crash: no `close` ran
            record.state = "interrupted"
            record.reason = "interrupted"
        if record.state == "queued" or record.state == "created":
            record.state = "queued"
            self._queue.append(record.id)
            return
        # interrupted: re-run it when that is safe, else fail it
        if info is not None and info.resumable and record.attempts < MAX_RERUNS:
            record.reason = None
            self._transition(record, "queued")
            self._queue.append(record.id)
        else:
            self._fail(record, "interrupted")

    async def close(self, timeout: float = CLOSE_TIMEOUT) -> None:
        """Ends the engine: an in-memory task is cancelled and awaited, and nothing more is sent or accepted. A durable
        task that was running is stored as `interrupted` (never `cancelled`), so `start` can bring it back; one still
        queued or paused stays as it is.

        Bounded: a worker that swallows its cancellation is left behind after `timeout` seconds, so it cannot hold the
        session (and its D-04 slot) open. Its task is already marked and can no longer tell Otto anything."""
        self._closed = True
        if self._sweeper is not None:
            self._sweeper.cancel()
            self._sweeper = None
        for record in list(self._records.values()):
            if record.state in TERMINAL:
                continue
            if record.durable and record.state in _RUNNING:
                self._detach_runner(record)
                record.reason = "interrupted"
                self._transition(record, "interrupted")
            elif not record.durable:
                self._cancel(record)
        self._queue.clear()
        if self._runners:
            await asyncio.wait(set(self._runners), timeout=timeout)

    async def close_owner(self, owner: str, timeout: float = CLOSE_TIMEOUT) -> None:
        """Ends one owner's work now: the owner's unfinished tasks are cancelled and awaited, and it accepts no more. This
        is the end of a session owner's tasks (they are never stored). The cancelled records stay readable until the next
        owner closes, so the last word on each can still be asked for; then they are dropped, which keeps memory bounded."""
        for stale in [o for o in self._closed_owners if o != owner]:
            for task_id in [r.id for r in self._records.values() if r.owner == stale and not r.durable]:
                del self._records[task_id]
            self._closed_owners.discard(stale)
            self._submitted.pop(stale, None)
        self._closed_owners.add(owner)
        runners = []
        for record in list(self._records.values()):
            if record.owner == owner and record.state not in TERMINAL:
                if record.runner is not None:
                    runners.append(record.runner)
                self._cancel(record)
        if runners:
            await asyncio.wait(set(runners), timeout=timeout)
        self._pump()

    async def drop_owner(self, owner: str, timeout: float = CLOSE_TIMEOUT) -> None:
        """Stops a durable owner's work and forgets it in memory, for when the visitor switches durable work off. Nothing is
        stored or handed to the hook on the way (the caller deletes the rows), and the owner may start again later."""
        runners = []
        for record in [r for r in self._records.values() if r.owner == owner]:
            record.durable = False
            if record.runner is not None:
                runners.append(record.runner)
            self._cancel(record)
            self._records.pop(record.id, None)
        if runners:
            await asyncio.wait(set(runners), timeout=timeout)
        self._pump()

    # ---- reading ----

    def get(self, task_id: str) -> TaskSnapshot | None:
        record = self._records.get(task_id)
        return record.snapshot() if record else None

    def snapshots(self, owner: str | None = None) -> list[TaskSnapshot]:
        return [r.snapshot() for r in self._records.values() if owner is None or r.owner == owner]

    # ---- the sweeper ----

    async def _sweep_loop(self) -> None:
        while True:
            await asyncio.sleep(SWEEP_SECONDS)  # real time: the injected `sleep` is for retry backoff
            try:
                self.sweep()
            except Exception:  # noqa: BLE001 - a store hiccup must not end the loop
                pass

    def sweep(self) -> int:
        """Deletes what is past its retention (every durable table) and drops the matching tasks from memory. Returns the rows deleted."""
        now = int(self._clock())
        self._expire_pending(now)  # first: a task whose item expired is failed before its rows can be purged
        if self._store is None:
            return 0
        for record in [r for r in self._records.values() if r.durable and r.expires_at <= now]:
            if record.state not in TERMINAL:
                self._cancel(record)
            self._records.pop(record.id, None)
        for owner in {r.owner for r in self._records.values() if r.durable}:
            self._forget_old(owner)  # rows read back at start may already be past MAX_KEPT
        return self._store.purge()

    def _expire_pending(self, now: float) -> None:
        """An item past its time is `expired` and its task fails with the reason `expired` ("No answer in time.")."""
        for store in (self._pending_durable, self._pending_session):
            if store is None:
                continue
            try:
                due = store.expire_due(now)
                if store is not self._pending_durable:
                    store.purge(now)  # the in-memory store is not part of `work_db.purge_expired`
            except sqlite3.Error as exc:
                logger.warning("Pending expiry failed: %s", type(exc).__name__)
                continue
            for item in due:
                self._tokens.pop(item.id, None)
                record = self._records.get(item.task_id)
                if record is not None and record.state == "needs_you":
                    self._fail(record, "expired")

    # ---- the run ----

    def _active(self, owner: str) -> int:
        return sum(1 for r in self._records.values() if r.owner == owner and r.state not in TERMINAL)

    def _running(self, owner: str | None = None) -> int:
        return sum(1 for r in self._records.values() if r.state in _RUNNING and (owner is None or r.owner == owner))

    def _free_slots(self, owner: str) -> int:
        return min(MAX_RUNNING - self._running(owner), MAX_RUNNING_TOTAL - self._running())

    def _pump(self) -> None:
        """Starts queued tasks, oldest first, while there is a free slot."""
        if self._closed:
            return
        while True:
            ready = [task_id for task_id in self._queue if self._free_slots(self._records[task_id].owner) > 0]
            if not ready:
                return
            # Highest priority first, oldest first within a priority.
            best = max(ready, key=lambda task_id: (RANK[self._records[task_id].priority], -self._records[task_id].seq))
            self._queue.remove(best)
            record = self._records[best]
            if record.state != "queued":
                continue
            # Take the slot now, not when the task first runs, or two pumps in a row would start too many.
            self._transition(record, "running")
            # An empty context, like the sweeper: whichever session called _pump must not lend its telemetry trace to a task that
            # may belong to another owner and outlive it (D-38). Events delivered to a session are untagged here (output_turn() is None).
            record.runner = asyncio.get_running_loop().create_task(self._run(record), name=record.id, context=contextvars.Context())
            self._runners.add(record.runner)
            record.runner.add_done_callback(self._runners.discard)

    def _preempt(self, rank: int, owner: str) -> bool:
        """Cancels one running task of `owner` below `rank` to free a slot: the lowest priority, then the newest (it has done the
        least work). A task submitted `cancellable=False` is never chosen, and neither is one already `verifying`, whose
        work is done. True when one was cancelled.

        A slot is held by a task's state, not its coroutine: a worker that swallows its cancellation frees its slot at
        once but may keep running until `close`, which is bounded."""
        candidates = [
            r for r in self._records.values()
            if r.owner == owner and r.state in ("running", "waiting") and RANK[r.priority] < rank and r.cancellable
        ]
        if not candidates:
            return False
        victim = min(candidates, key=lambda r: (RANK[r.priority], -r.seq))
        self._cancel(victim, "preempted")
        return True

    def _detach_runner(self, record: _Record) -> None:
        """Stops the coroutine without ending the task (pause, restart). The record forgets it first, so the coroutine's own
        cancellation, and anything it does after, is recognised as stale and changes nothing."""
        runner, record.runner = record.runner, None
        if runner is not None and not runner.done():
            runner.cancel()

    async def _run(self, record: _Record) -> None:
        me = asyncio.current_task()

        def fail(reason: Reason) -> None:
            if record.runner is me:
                self._fail(record, reason)

        try:
            record.delivered.clear()
            try:
                worker = record.worker or self._kinds[record.kind or ""].build(dict(record.spec))
            except Exception:  # noqa: BLE001 - an unknown kind or a spec the builder refuses
                return fail("error")
            result: str | None = None
            tries = 0
            while True:
                tries += 1
                record.attempts += 1
                try:
                    async with asyncio.timeout(record.timeout):
                        result = await worker(TaskContext(self, record))
                    break
                except RetryableError:
                    if tries > record.retries:
                        return fail("error")
                    self._resume(record)
                    await self._sleep(record.backoff)
                except TimeoutError:  # a worker's own timeout (a socket, say) counts too: it is not retried either
                    return fail("timeout")
                except Exception:  # noqa: BLE001 - a worker may raise anything; its text is never kept
                    return fail("error")
            if record.state in TERMINAL or record.runner is not me:  # cancelled or paused while the worker ignored it
                return
            self._resume(record)
            if record.verify is not None:
                self._transition(record, "verifying")
                try:
                    async with asyncio.timeout(record.timeout):
                        verified = await record.verify(result)
                except Exception:  # noqa: BLE001 - a check that cannot finish confirms nothing
                    verified = False
                if record.state in TERMINAL or record.runner is not me:
                    return
                if verified is not True:
                    return fail("verification_failed")
            info = self._kinds.get(record.kind or "")
            record.result = _clip(result, RESULT_CHARS) if info is None or info.card else None
            record.progress = 1.0
            self._transition(record, "completed")
        except _NeedsYou:
            if record.runner is me and record.state in ("running", "waiting"):
                record.runner = None  # the coroutine ends here; the answer queues a fresh run
                self._transition(record, "needs_you")
        except asyncio.CancelledError:
            if record.runner is me:  # not one `pause` or a restart detached on purpose
                self._cancel(record)  # a no-op when cancel() or close() already marked it
            raise
        finally:
            self._pump()

    # ---- state ----

    def _transition(self, record: _Record, new: State) -> None:
        if new not in TRANSITIONS[record.state]:
            raise ValueError(f"task {record.id}: {record.state} -> {new} is not allowed")
        first = new == "running" and not record.started
        record.state = new
        if new == "running":
            record.started = True
        self._save(record)
        if new in TERMINAL:
            # Persist the durable result before listeners publish the completion event to a live Bridge.
            self._end_pending(record)
            self._ended(record)
        self._announce(record, first)
        self._notify(record)
        if new in TERMINAL:
            self._forget_old(record.owner)

    def _fail(self, record: _Record, reason: Reason) -> None:
        if record.state in TERMINAL:
            return
        record.reason = reason
        self._transition(record, "failed")

    def _cancel(self, record: _Record, reason: Reason = "cancelled") -> None:
        if record.state in TERMINAL:
            return
        record.reason = reason
        if record.id in self._queue:
            self._queue.remove(record.id)
        self._transition(record, "cancelled")
        # A task that has not started its coroutine never reaches its own `except CancelledError`, so the state is set above.
        if record.runner is not None and not record.runner.done():
            record.runner.cancel()

    def _resume(self, record: _Record) -> None:
        if record.state == "waiting":
            self._transition(record, "running")

    def _progress(self, record: _Record, fraction: object, note: object) -> None:
        if record.state in TERMINAL:
            return
        if self._number(fraction):
            record.progress = min(1.0, max(0.0, float(fraction)))
        record.note = _clip(note, NOTE_CHARS) if note is not None else record.note
        self._resume(record)
        self._notify(record)

    def _wait_on(self, record: _Record, note: object) -> None:
        if record.state not in ("running", "waiting"):
            return
        record.note = _clip(note, NOTE_CHARS) if note is not None else record.note
        if record.state == "running":
            self._transition(record, "waiting")

    def _set_stage(self, record: _Record, stage: object) -> None:
        if record.state in TERMINAL or not is_runtime_id(stage):
            return
        record.stage = stage
        self._save(record)

    def _next_input(self, record: _Record) -> TaskInput | None:
        if not record.durable or self._store is None:
            return None
        for input_id, kind, payload in self._store.untaken(record.id):
            if input_id in record.delivered:
                continue
            record.delivered.add(input_id)
            self._store.mark_delivered(input_id)
            return TaskInput(input_id, kind, payload if isinstance(payload, dict) else {})
        return None

    def _take(self, record: _Record, input_id: object) -> None:
        if record.durable and self._store is not None and input_id in record.delivered:
            self._store.mark_taken(input_id)

    def _save(self, record: _Record) -> None:
        """Writes a durable task through to the store. A store that fails must not stop the work: the task still runs."""
        if not record.durable or self._store is None:
            return
        try:
            self._store.save({
                "id": record.id, "owner_key": record.owner, "kind": record.kind, "title": record.title,
                "card_title": record.card_title, "spec": record.spec, "state": record.state, "reason": record.reason,
                "priority": record.priority, "progress": record.progress, "attempts": record.attempts,
                "stage": record.stage, "result": record.result, "cancellable": record.cancellable,
                "created_at": record.created_at, "expires_at": record.expires_at,
            })
        except Exception as exc:  # noqa: BLE001
            logger.warning("Task store write failed: %s", type(exc).__name__)  # the type only: no task text in a log

    def _end_pending(self, record: _Record) -> None:
        store = self._store_for(record)
        if store is None:
            return
        try:
            store.cancel_for_task(record.id)
        except sqlite3.Error as exc:
            logger.warning("Pending cleanup failed: %s", type(exc).__name__)

    def _ended(self, record: _Record) -> None:
        if record.durable and self._hook is not None and not self._closed:
            try:
                self._hook(record.owner, record.snapshot())
            except Exception:  # noqa: BLE001 - the outbox can fail; the task has still ended
                pass

    def _forget_old(self, owner: str) -> None:
        """Drops an owner's oldest finished tasks past MAX_KEPT, so results do not pile up for a long session."""
        finished = [r.id for r in self._records.values() if r.owner == owner and r.state in TERMINAL]
        for task_id in finished[:-MAX_KEPT] if len(finished) > MAX_KEPT else []:
            record = self._records.pop(task_id)
            if record.durable and self._store is not None:
                try:
                    self._store.delete_task(task_id)
                except Exception as exc:  # noqa: BLE001
                    logger.warning("Task store delete failed: %s", type(exc).__name__)

    @staticmethod
    def _number(value: object) -> bool:
        return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)

    # ---- telling Otto (the existing avatar path) ----

    def _announce(self, record: _Record, first: bool) -> None:
        """`working` when it starts, and `success` or `failure` when it ends. Progress and waiting stay readable through
        `get`; the avatar vocabulary has no progress, and a bare `waiting` has no task id."""
        if self._closed:
            return
        topic = record.title
        if first:
            event: dict | None = {"kind": "working", "id": record.id, "topic": topic}
        elif record.state == "completed":
            event = {"kind": "success", "id": record.id, "topic": topic}
        elif record.state in ("failed", "cancelled") and record.started:
            event = {"kind": "failure", "id": record.id, "topic": topic, "message": _FAILURE_MESSAGES[record.reason or "error"]}
        else:
            event = None
        if event is None:
            return
        for emit, _ in list(self._listeners.get(record.owner, ())):
            if emit is None:
                continue
            try:
                emit(event)
            except Exception:  # noqa: BLE001 - telling Otto must never be able to stop the work
                pass

    def _notify(self, record: _Record) -> None:
        """The typed step, for the owner's listeners. Never able to stop the work, and silent once the engine is closed."""
        if self._closed:
            return
        event = TaskEvent(record.id, record.title, record.state, record.reason, record.progress, record.priority, record.started)
        for _, on_event in list(self._listeners.get(record.owner, ())):
            if on_event is None:
                continue
            try:
                on_event(event)
            except Exception:  # noqa: BLE001
                pass


class OwnerTasks:
    """A session's view of the engine: what `Bridge.tasks` is. `owners` names who it submits as (the first) and whose tasks
    it can see, so a session reaches its own tasks and its owner's, and never anyone else's."""

    def __init__(self, engine: TaskEngine, owners: Callable[[], tuple[str, ...]]) -> None:
        self._engine = engine
        self._owners = owners

    def submit(self, *args: Any, **kwargs: Any) -> Submission:
        return self._engine.submit(*args, owner=self._owners()[0], **kwargs)

    def submit_kind(self, kind: str, spec: dict, **kwargs: Any) -> Submission:
        return self._engine.submit_kind(self._owners()[0], kind, spec, **kwargs)

    def _owner_of(self, task_id: str) -> str | None:
        snapshot = self._engine.get(task_id)
        return snapshot.owner if snapshot is not None and snapshot.owner in self._owners() else None

    def cancel(self, task_id: str) -> CancelOutcome:
        owner = self._owner_of(task_id)
        return self._engine.cancel(task_id, owner=owner) if owner is not None else "not_found"

    def pause(self, task_id: str) -> str:
        owner = self._owner_of(task_id)
        return self._engine.pause(task_id, owner=owner) if owner is not None else "not_found"

    def resume(self, task_id: str) -> str:
        owner = self._owner_of(task_id)
        return self._engine.resume(task_id, owner=owner) if owner is not None else "not_found"

    def get(self, task_id: str) -> TaskSnapshot | None:
        return self._engine.get(task_id) if self._owner_of(task_id) is not None else None

    def pending_items(self) -> list[dict]:
        return [item for owner in self._owners() for item in self._engine.pending_items(owner)]

    def answer(self, item_id: str, token: str, answer: object) -> AnswerOutcome:
        """The visitor's answer, tried against each owner this session may see (an item belongs to exactly one)."""
        outcome: AnswerOutcome = "not_found"
        for owner in self._owners():
            outcome = self._engine.answer(item_id, token, answer, owner=owner)
            if outcome != "not_found":
                break
        return outcome

    def snapshots(self) -> list[TaskSnapshot]:
        return [t for t in self._engine.snapshots() if t.owner in self._owners()]

    async def close(self) -> None:
        """Ends the session's own tasks (the last owner). A durable owner's tasks go on."""
        await self._engine.close_owner(self._owners()[-1])


def clean_task_status(item: object) -> dict | None:
    """One task as the model may read it: closed fields only, each checked, never a worker's result or note.

    Used on both sides of the session state (the bridge writes it, the tool re-reads it), so a bad entry is dropped either way."""
    if not isinstance(item, dict):
        return None
    task_id, state, reason, priority, progress = item.get("id"), item.get("state"), item.get("reason"), item.get("priority"), item.get("progress")
    if not is_runtime_id(task_id) or state not in STATES or priority not in RANK:
        return None
    if reason is not None and reason not in REASONS:
        return None
    if not TaskEngine._number(progress):
        return None
    return {
        "id": task_id,
        "title": runtime_title(item.get("title"), "Task"),
        "state": state,
        "progress": round(min(1.0, max(0.0, float(progress))), 2),
        "reason": reason,
        "priority": priority,
    }


def background_task_status(snapshots: list[TaskSnapshot]) -> list[dict]:
    """What the bridge mirrors into session state for the `get_background_tasks` tool."""
    shown = [clean_task_status({"id": t.id, "title": t.title, "state": t.state, "progress": t.progress,
                                "reason": t.reason, "priority": t.priority}) for t in snapshots]
    return [item for item in shown if item is not None]


def task_list_items(snapshots: list[TaskSnapshot]) -> list[dict]:
    """The `task_list` wire items: closed fields, at most MAX_LISTED, the unfinished ones first, never a result or a note."""
    ordered = sorted(snapshots, key=lambda t: t.state in TERMINAL)
    items = []
    for task in ordered:
        item = clean_task_status({"id": task.id, "title": task.title, "state": task.state, "progress": task.progress,
                                  "reason": task.reason, "priority": task.priority})
        if item is not None:
            items.append({key: item[key] for key in ("id", "title", "state", "progress", "reason")})
    return items[:MAX_LISTED]
