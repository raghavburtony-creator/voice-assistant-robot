"""The durable task engine (TASK-02, #172, D-35): restart recovery, pause and resume, inputs, retention and consent.

Every test drives real asyncio and real SQLite files (tmp_path), with an injected clock where time matters and no wall-clock
waits: a worker blocks on an `asyncio.Event` the test opens.
"""
from __future__ import annotations

import asyncio
import sqlite3
import tempfile
from pathlib import Path

from app.voice import work_db
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice.forget import forget_identity
from app.voice.memory_service import SQLiteMemoryService
from app.voice.task_store import SQLiteTaskStore
from app.voice.outbox import OutboxStore
from app.voice.tasks import MAX_ACTIVE, MAX_RUNNING, MAX_SUBMITTED, TASK_RETENTION, KindSpec, TaskEngine
from tests.test_tasks import Gate, run, settle
from tests.test_voice import FakeLive, ScriptedSocket

OWNER = work_db.owner_key("app", "visitor-one")
OTHER = work_db.owner_key("app", "visitor-two")
CONTINUITY = Path(tempfile.mkdtemp(prefix="otto-durable-")) / "continuity.sqlite3"


class Jobs:
    """A test kind: `{"name": ...}` -> a worker that blocks on `gates[name]`, then returns "done <name>"."""

    def __init__(self, *, resumable: bool = True) -> None:
        self.gates: dict[str, Gate] = {}
        self.runs: list[str] = []
        self.kind = KindSpec(title="Test job", build=self._build, resumable=resumable, spec_keys=frozenset({"name"}), card=True)

    def gate(self, name: str) -> Gate:
        return self.gates.setdefault(name, Gate(f"done {name}"))

    def _build(self, spec: dict):
        name = spec["name"]
        gate = self.gate(name)

        async def work(ctx):
            self.runs.append(name)
            return await gate(ctx)

        return work


def engine(path, jobs: Jobs, **kw) -> TaskEngine:
    store = SQLiteTaskStore(str(path))
    for key in (OWNER, OTHER):  # a durable submit needs the owner's consent row
        store.enable_consent(key)
    return TaskEngine(store=store, kinds={"job": jobs.kind}, **kw)


def rows(path, sql="SELECT id, state, reason, result FROM tasks ORDER BY seq"):
    db = sqlite3.connect(str(path))
    try:
        return db.execute(sql).fetchall()
    finally:
        db.close()


def submit(eng, name, owner=OWNER, durable=True, **kw):
    sub = eng.submit_kind(owner, "job", {"name": name}, durable=durable, **kw)
    assert sub.ok, sub.rejected
    return sub.task_id


# ---- restart recovery ----

def test_a_task_stopped_mid_run_recovers_on_a_new_engine_and_reports(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        a = engine(path, jobs)
        task_id = submit(a, "report")
        await jobs.gate("report").started.wait()
        await a.close()
        interrupted = rows(path)
        events = []
        b = engine(path, jobs)
        b.attach(OWNER, emit=None, on_event=events.append)
        await b.start()
        await jobs.gate("report").started.wait()
        jobs.gate("report").open.set()
        await settle(20)
        await b.close()
        return task_id, interrupted, events, b.get(task_id), rows(path), jobs.runs

    task_id, interrupted, events, snap, final, runs = run(go())
    assert interrupted == [(task_id, "interrupted", "interrupted", None)]  # never "cancelled"
    assert runs == ["report", "report"]  # it ran again
    assert [e.state for e in events if e.id == task_id][-1] == "completed"
    assert snap.state == "completed" and snap.result == "done report"
    assert final == [(task_id, "completed", None, "done report")]


def test_a_crash_with_no_close_leaves_running_and_start_interrupts_then_recovers_it(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        store = SQLiteTaskStore(str(path))
        store.save({"id": "t-crashed", "owner_key": OWNER, "kind": "job", "title": "Test job", "spec": {"name": "x"},
                    "state": "running", "priority": "normal", "progress": 0.4, "attempts": 1})
        jobs.gate("x").open.set()
        b = engine(path, jobs)
        await b.start()
        await settle(20)
        await b.close()
        return b.get("t-crashed")

    snap = run(go())
    assert snap.state == "completed" and snap.attempts == 2  # attempts are kept across the re-run


def test_a_kind_that_is_not_safe_to_run_again_fails_with_the_interrupted_reason(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs(resumable=False)
        a = engine(path, jobs)
        task_id = submit(a, "once")
        await jobs.gate("once").started.wait()
        await a.close()
        b = engine(path, jobs)
        await b.start()
        await settle(10)
        await b.close()
        return task_id, b.get(task_id), jobs.runs

    task_id, snap, runs = run(go())
    assert (snap.state, snap.reason) == ("failed", "interrupted") and runs == ["once"]


# ---- pause and resume ----

def test_pause_frees_the_slot_and_resume_runs_the_task_again(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        ids = [submit(eng, n) for n in ("a", "b", "c")]
        await settle()
        before = [eng.get(i).state for i in ids]
        assert eng.pause(ids[0], owner=OWNER) == "paused"
        await settle()
        after_pause = [eng.get(i).state for i in ids]
        jobs.gate("b").open.set()
        assert eng.resume(ids[0], owner=OWNER) == "resumed"
        assert eng.resume(ids[0], owner=OWNER) == "not_paused"
        jobs.gate("a").open.set()
        jobs.gate("c").open.set()
        await settle(20)
        return before, after_pause, [eng.get(i).state for i in ids], jobs.runs

    before, after_pause, final, runs = run(go())
    assert before == ["running"] * MAX_RUNNING + ["queued"]
    assert after_pause == ["paused", "running", "running"]  # the queued third started in the freed slot
    assert final == ["completed"] * 3 and runs.count("a") == 2  # the paused one ran again from the top


def test_a_task_being_verified_or_one_that_cannot_stop_safely_is_not_pausable(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Jobs())
        release = asyncio.Event()

        async def verify(result):
            await release.wait()
            return True

        async def done(ctx):
            return "x"

        async def hold(ctx):
            await asyncio.Event().wait()

        verifying = eng.submit("V", done, verify=verify, owner=OWNER).task_id
        pinned = eng.submit("P", hold, cancellable=False, owner=OWNER).task_id
        await settle()
        out = (eng.get(verifying).state, eng.pause(verifying, owner=OWNER), eng.pause(pinned, owner=OWNER),
               eng.pause("task-99", owner=OWNER), eng.pause(verifying, owner=OTHER))
        release.set()
        await settle()
        return out + (eng.pause(verifying, owner=OWNER),)

    assert run(go()) == ("verifying", "not_pausable", "not_pausable", "not_found", "not_found", "already_finished")


def test_a_paused_task_survives_a_restart_and_stays_paused(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        a = engine(path, jobs)
        task_id = submit(a, "later")
        await settle()
        a.pause(task_id, owner=OWNER)
        await a.close()
        b = engine(path, jobs)
        await b.start()
        await settle(10)
        paused = b.get(task_id).state
        jobs.gate("later").open.set()
        b.resume(task_id, owner=OWNER)
        await settle(20)
        out = (paused, b.get(task_id).state)
        await b.close()
        return out, jobs.runs

    (paused, final), runs = run(go())
    assert paused == "paused" and final == "completed" and runs == ["later", "later"]


# ---- inputs (the AnyModelBot run_inputs approach) ----

def test_inputs_are_not_delivered_twice_and_an_untaken_one_comes_back_after_a_restart(tmp_path):
    path = tmp_path / "work.sqlite3"
    seen: list[list[int]] = []

    async def go():
        release = asyncio.Event()

        def build(spec):
            async def work(ctx):
                got = []
                while (item := await ctx.next_input()) is not None:
                    got.append(item.payload["n"])
                    if item.payload["n"] == 1:
                        ctx.take(item.id)
                seen.append(got)
                await release.wait()
                return "done"
            return work

        kind = KindSpec(title="Inputs", build=build, spec_keys=frozenset(), card=True)
        a = TaskEngine(store=SQLiteTaskStore(str(path)), kinds={"in": kind})
        a.store.enable_consent(OWNER)
        # Hold the task in the queue's first slot while inputs are added: pause it, add, resume.
        task_id = a.submit_kind(OWNER, "in", {}, durable=True).task_id
        a.pause(task_id, owner=OWNER)
        first = a.add_input(task_id, "note", {"n": 1}, owner=OWNER)
        second = a.add_input(task_id, "note", {"n": 2}, owner=OWNER)
        assert first and second and a.add_input(task_id, "note", {"n": 3}, owner=OTHER) is None
        a.resume(task_id, owner=OWNER)
        await settle(10)
        await a.close()
        taken = rows(path, "SELECT id, delivered_at IS NOT NULL, taken_at IS NOT NULL FROM task_inputs ORDER BY seq")
        b = TaskEngine(store=SQLiteTaskStore(str(path)), kinds={"in": kind})
        await b.start()
        await settle(10)
        release.set()
        await settle(10)
        await b.close()
        return taken, first, second, b.get(task_id).state

    taken, first, second, final = run(go())
    assert seen == [[1, 2], [2]]  # run 1 saw both; run 2 sees only the one never taken
    assert taken == [(first, 1, 1), (second, 1, 0)] and final == "completed"


def test_an_input_is_bounded_and_only_a_delivered_one_can_be_taken(tmp_path):
    store = SQLiteTaskStore(str(tmp_path / "w.sqlite3"))
    store.save({"id": "t-x", "owner_key": OWNER, "kind": "job", "title": "T", "spec": {}, "state": "paused",
                "priority": "normal"})
    assert store.add_input("t-x", OWNER, "note", {"text": "x" * 2000}) is None  # over 1 KB
    ids = [store.add_input("t-x", OWNER, "note", {"n": n}) for n in range(17)]
    assert ids[:16] == [i for i in ids[:16] if i] and ids[16] is None  # at most 16 per task


# ---- owners and caps ----

def test_a_session_owners_tasks_are_never_written_and_close_owner_cancels_them(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        eng = engine(path, jobs)
        mine = work_db.session_owner("s1")
        task_id = submit(eng, "volatile", owner=mine, durable=False)
        await settle()
        assert eng.submit_kind(mine, "job", {"name": "x"}, durable=False).ok
        count = rows(path, "SELECT COUNT(*) FROM tasks")
        await eng.close_owner(mine)
        return count, eng.get(task_id).state, eng.submit_kind(mine, "job", {"name": "y"}).rejected

    count, state, after = run(go())
    assert count == [(0,)] and state == "cancelled" and after == "closed"


def test_each_owner_has_its_own_caps_and_the_rolling_submit_limit_reads_the_store(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        a = [eng.submit_kind(OWNER, "job", {"name": f"a{i}"}, durable=True) for i in range(MAX_ACTIVE + 1)]
        b = [eng.submit_kind(OTHER, "job", {"name": f"b{i}"}, durable=True) for i in range(MAX_ACTIVE)]
        running = sum(1 for t in eng.snapshots() if t.state == "running")
        for t in eng.snapshots():
            eng.cancel(t.id)
        # 100 in a rolling day: the store has the count, so a fresh engine on the same file still refuses
        store = eng.store
        for i in range(MAX_SUBMITTED):
            store.note_submit(OTHER)
        fresh = engine(tmp_path / "w.sqlite3", jobs)
        return [s.rejected for s in a], [s.rejected for s in b], running, fresh.submit_kind(OTHER, "job", {"name": "z"}, durable=True).rejected

    a, b, running, limited = run(go())
    assert a == [None] * MAX_ACTIVE + ["busy"] and b == [None] * MAX_ACTIVE  # one owner's cap does not use the other's
    assert running == MAX_RUNNING * 2 and limited == "limit"


def test_a_spec_may_carry_only_its_kinds_keys_and_a_durable_task_needs_a_store():
    async def go():
        with_store = TaskEngine(store=SQLiteTaskStore(":memory:"), kinds={"job": Jobs().kind})
        no_store = TaskEngine(kinds={"job": Jobs().kind})
        return (with_store.submit_kind(OWNER, "job", {"name": "x", "extra": 1}, durable=True).rejected,
                with_store.submit_kind(OWNER, "nope", {}, durable=True).rejected,
                no_store.submit_kind(OWNER, "job", {"name": "x"}, durable=True).rejected)

    assert run(go()) == ("invalid", "invalid", "invalid")


# ---- retention and consent ----

def test_a_task_and_its_inputs_are_purged_after_thirty_days(tmp_path):
    now = [1_000_000.0]
    store = SQLiteTaskStore(str(tmp_path / "w.sqlite3"), clock=lambda: now[0])
    store.save({"id": "t-old", "owner_key": OWNER, "kind": "job", "title": "T", "spec": {}, "state": "completed", "priority": "normal"})
    store.add_input("t-old", OWNER, "note", {"n": 1})
    store.enable_consent(OWNER)
    now[0] += TASK_RETENTION - 1
    assert store.purge() == 0
    now[0] += 2
    assert store.purge() == 1  # the task (its input goes with it, by cascade); the consent row (a year) stays
    assert store.db.execute("SELECT COUNT(*) FROM tasks").fetchone() == (0,)
    assert store.db.execute("SELECT COUNT(*) FROM task_inputs").fetchone() == (0,)
    assert store.has_consent(OWNER)  # consent lasts a year from the last visit


def test_the_sweeper_drops_expired_tasks_from_memory_and_the_store(tmp_path):
    async def go():
        now = [5_000_000.0]
        jobs = Jobs()
        eng = TaskEngine(store=SQLiteTaskStore(str(tmp_path / "w.sqlite3"), clock=lambda: now[0]), kinds={"job": jobs.kind},
                         clock=lambda: now[0])
        eng.store.enable_consent(OWNER)
        task_id = submit(eng, "slow")
        await settle()
        now[0] += TASK_RETENTION + 1
        eng.sweep()
        await settle()
        return eng.get(task_id), rows(tmp_path / "w.sqlite3", "SELECT COUNT(*) FROM tasks")

    assert run(go()) == (None, [(0,)])


def test_forget_owner_deletes_every_durable_row_for_one_owner_only(tmp_path):
    store = SQLiteTaskStore(str(tmp_path / "w.sqlite3"))
    for key in (OWNER, OTHER):
        store.enable_consent(key)
        store.save({"id": f"t-{key[:4]}", "owner_key": key, "kind": "job", "title": "T", "spec": {}, "state": "queued",
                    "priority": "normal"})
        store.add_input(f"t-{key[:4]}", key, "note", {"n": 1})
    counts = work_db.forget_owner(store.db, OWNER)
    assert counts == {"task_submits": 0, "task_inputs": 1, "tasks": 1, "work_consent": 1}
    assert store.has_consent(OTHER) and not store.has_consent(OWNER)
    assert store.db.execute("SELECT COUNT(*) FROM tasks").fetchone() == (1,)


# ---- the bridge: one process-wide engine, consent, and the wire ----

def bridge_for(eng, *messages, tasks_opt_in=False):
    live = FakeLive()
    live.session_id = f"durable-{id(messages)}"
    live.continuity = ContinuityContext("app", "visitor-one", memory_opt_in=False, tasks_opt_in=tasks_opt_in)
    ws = ScriptedSocket(*messages)
    return Bridge(ws, live, store=SQLiteContinuityStore(str(CONTINUITY)), engine=eng), ws, live  # type: ignore[arg-type]


def sent_of(ws, kind):
    return [m for m in ws.sent if isinstance(m, dict) and m.get("type") == kind]


def test_switching_durable_work_on_keeps_tasks_past_the_session_and_off_deletes_every_row(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        eng = engine(path, jobs)
        bridge, ws, live = bridge_for(eng, {"type": "work_settings", "enabled": True})
        pump = asyncio.create_task(bridge.output_pump())
        await bridge.browser_to_model()
        bridge.tasks.submit_kind("job", {"name": "keep"}, durable=True)
        await settle()
        on_rows = rows(path, "SELECT owner_key, state FROM tasks")
        await bridge.close()  # the session ends; the owner's task goes on
        still = eng.get(on_rows and rows(path, "SELECT id FROM tasks")[0][0]).state
        # a new visitor session of the same owner attaches and sees it
        again, ws2, _ = bridge_for(eng)
        pump2 = asyncio.create_task(again.output_pump())
        listed = again.tasks.snapshots()
        again.ws = ScriptedSocket({"type": "work_settings", "enabled": False})
        await again.browser_to_model()
        await settle()
        off_rows = (rows(path, "SELECT COUNT(*) FROM tasks"), rows(path, f"SELECT COUNT(*) FROM work_consent WHERE owner_key = '{OWNER}'"),
                    rows(path, "SELECT COUNT(*) FROM task_inputs"))
        await again.out.flush()
        pump.cancel()
        pump2.cancel()
        await again.close()
        return on_rows, still, [t.title for t in listed], off_rows, sent_of(ws, "work_state"), sent_of(ws2, "task_list")

    on_rows, still, listed, off_rows, states, lists = run(go())
    assert on_rows == [(OWNER, "running")] and still == "running"
    assert listed == ["Test job"]
    assert off_rows == ([(0,)], [(0,)], [(0,)])
    assert states[-1] == {"type": "work_state", "available": True, "enabled": True}
    assert lists and [set(i) for i in lists[0]["items"]] == [{"id", "title", "state", "progress", "reason"}]


def test_with_the_switch_off_tasks_stay_the_sessions_and_nothing_is_written(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        eng = engine(path, jobs)
        eng.store.db.execute("DELETE FROM work_consent")  # the switch is off
        bridge, ws, live = bridge_for(eng)
        sub = bridge.tasks.submit_kind("job", {"name": "mine"}, durable=bridge.work_key is not None)
        await settle()
        state = bridge.tasks.get(sub.task_id).state
        await bridge.close()
        return state, bridge.tasks.get(sub.task_id).state, rows(path, "SELECT COUNT(*) FROM tasks"), sent_of(ws, "work_state")

    running, closed, count, state_msgs = run(go())
    assert (running, closed, count) == ("running", "cancelled", [(0,)])


def test_the_trusted_proxy_opt_in_stores_consent_and_the_next_attach_finds_it(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        eng = engine(path, Jobs())
        bridge, _, _ = bridge_for(eng, tasks_opt_in=True)
        owner = bridge.work_key
        await bridge.close()
        # a cookie owner (no opt-in) is durable now only because the row exists
        again, _, live = bridge_for(eng, tasks_opt_in=False)
        out = (owner, again.work_key, live.continuity.tasks_opt_in)
        await again.close()
        return out

    owner, found, flag = run(go())
    assert owner == OWNER == found and flag is True


def test_forget_all_reports_and_deletes_the_work_rows(tmp_path):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    continuity = SQLiteContinuityStore(str(tmp_path / "c.sqlite3"))
    store = SQLiteTaskStore(str(tmp_path / "w.sqlite3"))
    store.enable_consent(OWNER)
    store.save({"id": "t-1", "owner_key": OWNER, "kind": "job", "title": "T", "spec": {}, "state": "queued", "priority": "normal"})
    done = forget_identity(memory, continuity, "app", "visitor-one", explicit=True, work_db=store.db)
    assert done["work_rows"] == 2 and store.db.execute("SELECT COUNT(*) FROM tasks").fetchone() == (0,)
    assert "work_rows" not in forget_identity(memory, continuity, "app", "visitor-one", explicit=True)


def test_pause_resume_and_settings_messages_with_bad_ids_or_types_are_ignored(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Jobs())
        eng.store.db.execute("DELETE FROM work_consent")  # no switch on: no task_list is sent
        bridge, ws, live = bridge_for(
            eng, {"type": "pause_task", "id": 7}, {"type": "pause_task", "id": "has space"}, {"type": "resume_task", "id": None},
            {"type": "pause_task", "id": "task-404"}, {"type": "work_settings", "enabled": "yes"}, {"type": "work_settings"},
        )
        pump = asyncio.create_task(bridge.output_pump())
        await bridge.browser_to_model()
        await settle(10)
        await bridge.out.flush()
        pump.cancel()
        await bridge.close()
        return ws.sent, eng.snapshots()

    sent, snapshots = run(go())
    assert snapshots == [] and not sent_of_list(sent, "task_list")
    assert [m for m in sent_of_list(sent, "work_state")][-1] == {"type": "work_state", "available": False, "enabled": False}


def sent_of_list(sent, kind):
    return [m for m in sent if isinstance(m, dict) and m.get("type") == kind]


def test_a_task_list_item_never_carries_a_result_or_a_note(tmp_path):
    from app.voice.tasks import task_list_items

    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        task_id = submit(eng, "secret")
        jobs.gate("secret").open.set()
        await settle(20)
        snap = eng.get(task_id)
        return snap, task_list_items(eng.snapshots())

    snap, items = run(go())
    assert snap.result == "done secret"
    assert items == [{"id": snap.id, "title": "Test job", "state": "completed", "progress": 1.0, "reason": None}]


def test_the_hook_runs_when_a_durable_task_ends_with_nobody_attached(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        seen = []
        eng.set_listener_hook(lambda owner, snap: seen.append((owner, snap.state)))
        submit(eng, "quiet")
        jobs.gate("quiet").open.set()
        await settle(20)
        return seen

    assert run(go()) == [(OWNER, "completed")]


def test_the_app_starts_and_closes_the_engine_in_its_lifespan(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main
    from app.voice import bridge as bridge_module

    calls = []

    class Spy(TaskEngine):
        async def start(self):
            calls.append("start")

        async def close(self, timeout=5.0):
            calls.append("close")

    monkeypatch.setattr(bridge_module, "task_engine", Spy())
    with TestClient(main.app) as client:
        assert client.get("/api/v1/health").status_code == 200
        assert calls == ["start"]
    assert calls == ["start", "close"]


def test_a_project_search_started_by_voice_for_a_durable_owner_stores_only_a_redacted_closed_spec(tmp_path, monkeypatch):
    from types import SimpleNamespace

    from app.voice import bridge as bridge_module, tools
    from app.voice.bridge import WORKER_KINDS

    class Search:
        async def search(self, request):
            return SimpleNamespace(evidence=[SimpleNamespace(evidence=SimpleNamespace(title="README", excerpt="found it", locator="x"))])

    monkeypatch.setattr(tools, "PROJECT_RESEARCH_SERVICE", Search())

    async def go():
        eng = TaskEngine(store=SQLiteTaskStore(str(tmp_path / "w.sqlite3")), kinds=WORKER_KINDS)
        bridge, ws, _ = bridge_for(eng, tasks_opt_in=True)
        bridge._start_task({"kind": "project_research", "query": "how does the engine work? mail me at a@b.example"})
        await settle(30)
        row = rows(tmp_path / "w.sqlite3", "SELECT kind, spec, state, result, card_title FROM tasks")
        await bridge.close()
        return row

    [(kind, spec, state, result, card_title)] = run(go())
    assert kind == "project_research" and state == "completed" and "found it" in result
    assert "a@b.example" not in spec and "a@b.example" not in card_title and spec.startswith('{"query"')


# ---- review fixes: a corrupt store, consent off in another tab, limits ----

def test_the_app_boots_with_a_corrupt_work_store_and_tasks_are_session_only(tmp_path, monkeypatch):
    import importlib

    from fastapi.testclient import TestClient

    garbage = tmp_path / "work.sqlite3"
    garbage.write_bytes(b"this is not a sqlite database" * 100)
    from app.config import settings

    monkeypatch.setattr(settings, "work_store_path", str(garbage))
    from app.voice import bridge as bridge_module

    reloaded = importlib.reload(bridge_module)
    try:
        assert reloaded.task_store is None and not reloaded.task_engine.has_store
        from app import main

        with TestClient(main.app) as client:
            assert client.get("/api/v1/health").status_code == 200
    finally:
        monkeypatch.undo()
        importlib.reload(bridge_module)


def test_consent_off_in_one_tab_stops_the_other_writing_and_nothing_re_runs_after_a_restart(tmp_path):
    path = tmp_path / "work.sqlite3"

    async def go():
        jobs = Jobs()
        eng = engine(path, jobs)
        one, ws1, _ = bridge_for(eng, tasks_opt_in=True)
        other, ws2, live2 = bridge_for(eng, tasks_opt_in=True)
        live2.session_id = "second"
        one.tasks.submit_kind("job", {"name": "before"}, durable=True)
        await settle()
        one.ws = ScriptedSocket({"type": "work_settings", "enabled": False})
        await one.browser_to_model()  # tab one switches it off: rows and consent go
        after_off = rows(path, "SELECT COUNT(*) FROM tasks"), rows(path, f"SELECT COUNT(*) FROM work_consent WHERE owner_key = '{OWNER}'")
        refused = other.tasks.submit_kind("job", {"name": "late"}, durable=True).rejected  # tab two still thinks it is on
        written = rows(path, "SELECT COUNT(*) FROM tasks")
        # a stale row from before the switch (as a crash would leave) must not re-run once consent is gone
        eng.store.save({"id": "t-stale", "owner_key": OWNER, "kind": "job", "title": "T", "spec": {"name": "stale"},
                        "state": "running", "priority": "normal"})
        await one.close()
        await other.close()
        await eng.close()
        fresh = engine(path, jobs)
        fresh.store.db.execute("DELETE FROM work_consent")
        await fresh.start()
        await settle(10)
        out = (after_off, refused, written, fresh.get("t-stale"), rows(path, "SELECT COUNT(*) FROM tasks"))
        await fresh.close()
        return out, jobs.runs

    (after_off, refused, written, stale, left), runs = run(go())
    assert after_off == ([(0,)], [(0,)]) and refused == "invalid" and written == [(0,)]
    assert stale is None and left == [(0,)] and "stale" not in runs


def test_the_rolling_submit_limit_survives_trimming_finished_rows(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        for n in range(MAX_SUBMITTED):
            jobs.gate(f"n{n}").open.set()
            assert eng.submit_kind(OWNER, "job", {"name": f"n{n}"}, durable=True).ok
            await settle(5)
        return eng.submit_kind(OWNER, "job", {"name": "one more"}, durable=True).rejected, rows(tmp_path / "w.sqlite3", "SELECT COUNT(*) FROM tasks")

    rejected, kept = run(go())
    assert rejected == "limit" and kept[0][0] <= 20  # finished rows were trimmed, the count was not


def test_a_task_that_keeps_being_interrupted_fails_instead_of_re_running_forever(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "w.sqlite3", jobs)
        eng.store.save({"id": "t-loop", "owner_key": OWNER, "kind": "job", "title": "T", "spec": {"name": "x"},
                        "state": "running", "priority": "normal", "attempts": 5})
        await eng.start()
        await settle(10)
        out = eng.get("t-loop")
        await eng.close()
        return out, jobs.runs

    snap, runs = run(go())
    assert (snap.state, snap.reason) == ("failed", "interrupted") and runs == []


def test_forget_all_clears_durable_work_even_with_memory_off(tmp_path, monkeypatch):
    from app.voice import bridge as bridge_module

    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(bridge_module, "memory_service", memory)

    async def go():
        eng = engine(tmp_path / "w.sqlite3", Jobs())
        bridge, _, live = bridge_for(eng, tasks_opt_in=True)
        bridge.tasks.submit_kind("job", {"name": "k"}, durable=True)
        await settle()
        result, _, _ = await bridge.forget_panel_memory({"all": True})
        out = result["status"], rows(tmp_path / "w.sqlite3", "SELECT COUNT(*) FROM tasks"), rows(tmp_path / "w.sqlite3", f"SELECT COUNT(*) FROM work_consent WHERE owner_key = '{OWNER}'")
        await bridge.close()
        return out

    assert run(go()) == ("forgotten", [(0,)], [(0,)])


def test_completed_durable_task_is_queued_for_a_later_browser_session(tmp_path):
    async def go():
        jobs = Jobs()
        eng = engine(tmp_path / "outbox.sqlite3", jobs)
        outbox = OutboxStore(eng.store.db)

        def persist_result(owner, snapshot):
            if snapshot.state == "completed" and snapshot.result:
                card = {"title": snapshot.card_title or "Task finished", "body": snapshot.result}
                outbox.enqueue(owner, snapshot.id, card)

        eng.set_listener_hook(persist_result)
        task_id = submit(eng, "offline-result")
        await jobs.gate("offline-result").started.wait()
        jobs.gate("offline-result").open.set()
        await settle(20)
        events = outbox.due(OWNER, force=True)
        await eng.close()
        return task_id, events

    task_id, events = run(go())
    assert len(events) == 1
    assert events[0].card["body"] == "done offline-result"
    assert events[0].id.startswith("o-")
