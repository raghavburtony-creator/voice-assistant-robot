"""Pending items (TASK-03, #174, D-35): work that needs the visitor.

Every test drives real asyncio and real SQLite (tmp_path files, or `:memory:` for a session owner), with an injected clock where
time matters and no wall-clock waits.
"""
from __future__ import annotations

import ast
import asyncio
import json
import re
import sqlite3
from pathlib import Path

import pytest

from app.voice import work_db
from app.voice.approvals import ApprovalCenter
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice import tasks
from app.voice.pending import MAX_OPEN, REASONS, PendingStore
from app.voice.task_store import SQLiteTaskStore
from app.voice.tasks import KindSpec, TaskEngine
from tests.test_durable_tasks import CONTINUITY, OTHER, OWNER, rows
from tests.test_tasks import run, settle
from tests.test_voice import FakeLive, ScriptedSocket

ANSWER = {"approval": {"approved": True}, "confirmation": {"confirmed": True}, "retry": {"retry": True}, "input": {"text": "blue"}}


class Clock:
    def __init__(self) -> None:
        self.now = 1_700_000_000.0

    def __call__(self) -> float:
        return self.now


class Asker:
    """A test kind: stage "start", ask the visitor, then return what the answer said. `runs` counts how often it ran."""

    def __init__(self, reason: str = "confirmation", **ask) -> None:
        self.runs = 0
        self.seen: list[dict] = []
        self.kind = KindSpec(title="Test ask", build=self._build, spec_keys=frozenset({"reason"}), card=True)
        self.reason, self.ask = reason, ask

    def _build(self, spec: dict):
        reason = spec.get("reason", self.reason)

        async def work(ctx):
            self.runs += 1
            ctx.set_stage("start")
            answer = await ctx.ask(reason, "Send the email", **self.ask)
            self.seen.append(answer)
            return "answered " + json.dumps(answer, sort_keys=True)

        return work


def engine(path, asker: Asker, clock=None, **kw) -> TaskEngine:
    store = SQLiteTaskStore(str(path), **({"clock": clock} if clock else {}))
    for key in (OWNER, OTHER):
        store.enable_consent(key)
    extra = {"clock": clock} if clock else {}
    return TaskEngine(store=store, kinds={"ask": asker.kind}, pending_durable=PendingStore(store.db, **extra),
                      pending_session=PendingStore(work_db.open_db(":memory:"), **extra), **extra, **kw)


def ask_task(eng, owner=OWNER, durable=True, reason="confirmation"):
    sub = eng.submit_kind(owner, "ask", {"reason": reason}, durable=durable)
    assert sub.ok, sub.rejected
    return sub.task_id


def only_item(eng, owner=OWNER) -> dict:
    items = eng.pending_items(owner)
    assert len(items) == 1
    return items[0]


# ---- each reason: ask, list, answer, resume ----

@pytest.mark.parametrize("reason", ["approval", "input", "confirmation", "retry"])
def test_each_reason_is_listed_as_a_pending_item_then_answered_and_the_worker_gets_the_answer(tmp_path, reason):
    async def go():
        asker = Asker()
        eng = engine(tmp_path / "w.sqlite3", asker)
        task_id = ask_task(eng, reason=reason)
        await settle(20)
        waiting = eng.get(task_id).state
        item = only_item(eng)
        # An item holds no slot: two more tasks run beside it.
        others = [ask_task(eng, reason="input") for _ in range(2)]
        await settle(20)
        assert [eng.get(t).state for t in others] == ["needs_you", "needs_you"]
        for other in others:
            eng.cancel(other)
        outcome = eng.answer(item["id"], item["token"], ANSWER[reason], owner=OWNER)
        await settle(20)
        await eng.close()
        return task_id, waiting, item, outcome, eng.get(task_id), asker

    task_id, waiting, item, outcome, snap, asker = run(go())
    assert waiting == "needs_you"
    assert {k: item[k] for k in ("task_id", "reason", "action", "risk")} == {
        "task_id": task_id, "reason": reason, "action": "Send the email", "risk": "low"}
    assert item["id"].startswith("p-") and item["expires_at"] > 0 and len(item["token"]) >= 16
    assert outcome == "ok" and snap.state == "completed"
    assert asker.runs == 4  # the task twice (the re-run), and the two others once
    assert asker.seen == [ANSWER[reason]]
    assert snap.result == "answered " + json.dumps(ANSWER[reason], sort_keys=True)


def test_a_pending_row_stores_only_the_hash_of_the_token(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Asker())
        ask_task(eng)
        await settle(20)
        item = only_item(eng)
        stored = rows(tmp_path / "w.sqlite3", "SELECT token_hash, state FROM pending_items")
        await eng.close()
        return item, stored

    item, stored = run(go())
    assert stored[0][0] != item["token"] and len(stored[0][0]) == 64 and stored[0][1] == "open"


def test_the_visitor_can_retry_false_and_it_fails_the_task(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Asker())
        task_id = ask_task(eng, reason="retry")
        await settle(20)
        item = only_item(eng)
        eng.answer(item["id"], item["token"], {"retry": False}, owner=OWNER)
        await settle(20)
        await eng.close()
        return eng.get(task_id)

    snap = run(go())
    assert snap.state == "failed" and snap.reason == "error"


# ---- resume after a restart ----

def test_an_item_survives_a_restart_and_a_new_page_gets_a_working_token(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        asker = Asker()
        a = engine(path, asker)
        task_id = ask_task(a, reason="input")
        await settle(20)
        before = only_item(a)
        await a.close()
        stopped = rows(path, "SELECT state FROM tasks")
        b = engine(path, asker)
        await b.start()
        await settle(20)
        waiting = b.get(task_id).state
        after = only_item(b)  # only the token's hash was stored, so this is a fresh token for the same item
        old_token_works = b.answer(before["id"], before["token"], {"text": "x"}, owner=OWNER)
        outcome = b.answer(after["id"], after["token"], {"text": "  two\n lines  "}, owner=OWNER)
        await settle(20)
        await b.close()
        return task_id, stopped, waiting, before, after, old_token_works, outcome, b.get(task_id), asker

    task_id, stopped, waiting, before, after, old_token_works, outcome, snap, asker = run(go())
    assert stopped == [("needs_you",)]  # close leaves a waiting task waiting, not interrupted or cancelled
    assert waiting == "needs_you" and after["id"] == before["id"]
    assert old_token_works == "bad_token" and outcome == "ok"
    assert snap.state == "completed" and asker.runs == 2
    assert asker.seen == [{"text": "two lines"}]  # one line, as the contract says


def test_an_answer_stored_just_before_a_crash_is_picked_up_at_start(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        asker = Asker()
        a = engine(path, asker)
        task_id = ask_task(a)
        await settle(20)
        a._store.add_input(task_id, OWNER, "answer", {"confirmed": True})  # stored, but the task was never queued
        await a.close()
        b = engine(path, asker)
        await b.start()
        await settle(20)
        await b.close()
        return b.get(task_id)

    assert run(go()).state == "completed"


def test_a_waiting_task_whose_item_is_gone_fails_at_start_instead_of_waiting_for_ever(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        a = engine(path, Asker())
        task_id = ask_task(a)
        await settle(20)
        await a.close()
        a._store.db.execute("DELETE FROM pending_items")
        b = engine(path, Asker())
        await b.start()
        await b.close()
        return b.get(task_id)

    snap = run(go())
    assert snap.state == "failed" and snap.reason == "expired"


# ---- expiry ----

def test_an_unanswered_item_expires_in_the_sweep_and_fails_its_task_with_a_stated_reason(tmp_path):
    path = tmp_path / "w.sqlite3"
    clock = Clock()

    async def go():
        asker = Asker(expires_in=120)
        faces: list[dict] = []
        eng = engine(path, asker, clock)
        eng.attach(OWNER, emit=faces.append, on_event=None)
        task_id = ask_task(eng)
        await settle(20)
        item = only_item(eng)
        clock.now += 119
        eng.sweep()
        early = eng.get(task_id).state
        clock.now += 2
        eng.sweep()
        late = eng.get(task_id)
        outcome = eng.answer(item["id"], item["token"], ANSWER["confirmation"], owner=OWNER)
        await eng.close()
        return early, late, outcome, faces, eng.pending_items(OWNER)

    early, late, outcome, faces, items = run(go())
    assert early == "needs_you"
    assert late.state == "failed" and late.reason == "expired"
    assert outcome in ("not_found", "expired")  # too late: nothing is resumed
    assert {"kind": "failure", "id": late.id, "topic": "Test ask", "message": "No answer in time."} in faces
    assert items == []
    assert rows(path, "SELECT state FROM pending_items") in ([("expired",)], [])  # expired, or already purged


def test_the_lifetime_is_clamped_to_one_minute_and_a_day(tmp_path):
    async def go():
        clock = Clock()
        short = engine(tmp_path / "a.sqlite3", Asker(expires_in=1), clock)
        ask_task(short)
        await settle(20)
        long = engine(tmp_path / "b.sqlite3", Asker(expires_in=10**9), clock)
        ask_task(long)
        await settle(20)
        out = only_item(short)["expires_at"] - int(clock()), only_item(long)["expires_at"] - int(clock())
        await short.close()
        await long.close()
        return out

    assert run(go()) == (60, 24 * 3600)


# ---- refusals ----

def test_a_wrong_token_a_second_answer_and_a_wrong_shaped_answer_are_refused_and_change_nothing(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Asker())
        task_id = ask_task(eng, reason="approval")
        await settle(20)
        item = only_item(eng)
        refused = [
            eng.answer(item["id"], "x" * 22, {"approved": True}, owner=OWNER),
            eng.answer(item["id"], item["token"], {"approved": "yes"}, owner=OWNER),
            eng.answer(item["id"], item["token"], {"approved": True, "extra": 1}, owner=OWNER),
            eng.answer(item["id"], item["token"], {"confirmed": True}, owner=OWNER),
            eng.answer(item["id"], item["token"], "yes", owner=OWNER),
            eng.answer(item["id"], item["token"], {"approved": True}, owner=OTHER),  # another owner's id is not found
            eng.answer("p-nothing", item["token"], {"approved": True}, owner=OWNER),
        ]
        still = eng.get(task_id).state
        first = eng.answer(item["id"], item["token"], {"approved": False}, owner=OWNER)
        await settle(20)
        second = eng.answer(item["id"], item["token"], {"approved": True}, owner=OWNER)
        await eng.close()
        return refused, still, first, second, eng.get(task_id)

    refused, still, first, second, snap = run(go())
    assert refused == ["bad_token", "bad_answer", "bad_answer", "bad_answer", "bad_answer", "not_found", "not_found"]
    assert still == "needs_you" and first == "ok"
    assert second in ("already_answered", "not_found")  # one answer per item
    assert snap.state == "completed" and snap.result == 'answered {"approved": false}'


def test_an_input_answer_is_capped_and_a_text_field_never_carries_more_than_one_line(tmp_path):
    async def go():
        asker = Asker()
        eng = engine(tmp_path / "w.sqlite3", asker)
        ask_task(eng, reason="input")
        await settle(20)
        item = only_item(eng)
        eng.answer(item["id"], item["token"], {"text": "a\n" * 300}, owner=OWNER)
        await settle(20)
        await eng.close()
        return asker.seen

    (seen,) = run(go())
    assert len(seen["text"]) <= 200 and "\n" not in seen["text"]


def test_a_worker_cannot_ask_for_a_reason_outside_the_closed_list(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Asker())
        bad = ask_task(eng, reason="sign_in")  # NEEDS_AUTHENTICATION is deferred
        await settle(20)
        await eng.close()
        return eng.get(bad)

    snap = run(go())
    assert snap.state == "failed" and snap.reason == "error"


def test_the_store_holds_at_most_four_open_items_per_owner_and_one_per_task():
    store = PendingStore(work_db.open_db(":memory:"))
    opened = [store.open(owner="o", task_id=f"t-{i}", reason="input", action="Ask", risk="low", expires_in=60) for i in range(MAX_OPEN + 1)]
    assert [o is None for o in opened] == [False] * MAX_OPEN + [True]
    assert store.open(owner="p", task_id="t-0", reason="input", action="Ask", risk="low", expires_in=60) is None  # same task twice
    assert store.open(owner="p", task_id="t-9", reason="sign_in", action="Ask", risk="low", expires_in=60) is None  # not a reason
    assert store.open(owner="p", task_id="t-9", reason="input", action="Ask", risk="extreme", expires_in=60) is None  # not a risk


def test_cancelling_a_waiting_task_cancels_its_item_and_a_stale_answer_is_refused(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        eng = engine(path, Asker())
        task_id = ask_task(eng)
        await settle(20)
        item = only_item(eng)
        outcome = eng.cancel(task_id)
        late = eng.answer(item["id"], item["token"], ANSWER["confirmation"], owner=OWNER)
        await eng.close()
        return outcome, late, eng.get(task_id), eng.pending_items(OWNER)

    outcome, late, snap, items = run(go())
    assert outcome == "cancelled" and snap.state == "cancelled" and items == []
    assert late in ("not_found", "expired")
    assert rows(path, "SELECT state FROM pending_items") == [("cancelled",)]


# ---- an approval item decides its linked approval row ----

def test_an_approval_answer_decides_the_linked_row_and_consume_with_other_arguments_fails(tmp_path):
    center = ApprovalCenter(":memory:")

    def request(owner, task_id, tool, arguments, risk):
        return center.request(tool=tool, arguments=arguments, risk=risk, owner_key=owner, task_id=task_id, context="task").request_id

    def decide(owner, request_id, approved):
        center.decide(request_id, approved=approved, owner_key=owner)

    async def go():
        asker = Asker(tool="delete_file", arguments={"path": "a.txt"}, risk="high")
        eng = engine(tmp_path / "w.sqlite3", asker)
        eng.set_approval_hooks(request, decide)
        task_id = ask_task(eng, reason="approval")
        await settle(20)
        item = only_item(eng)
        linked = center.open_for(owner_key=OWNER)
        before = center.consume(tool="delete_file", arguments={"path": "a.txt"}, owner_key=OWNER, task_id=task_id)
        eng.answer(item["id"], item["token"], {"approved": True}, owner=OWNER)
        await settle(20)
        other_args = center.consume(tool="delete_file", arguments={"path": "b.txt"}, owner_key=OWNER, task_id=task_id)
        once = center.consume(tool="delete_file", arguments={"path": "a.txt"}, owner_key=OWNER, task_id=task_id)
        again = center.consume(tool="delete_file", arguments={"path": "a.txt"}, owner_key=OWNER, task_id=task_id)
        await eng.close()
        return item, linked, before, other_args, once, again

    item, linked, before, other_args, once, again = run(go())
    assert item["risk"] == "high" and len(linked) == 1
    assert (before, other_args, once, again) == (False, False, True, False)  # nothing before the answer; one use after


def test_a_denial_is_recorded_and_the_worker_is_told_so(tmp_path):
    center = ApprovalCenter(":memory:")

    async def go():
        asker = Asker(tool="delete_file", arguments={"path": "a.txt"}, risk="high")
        eng = engine(tmp_path / "w.sqlite3", asker)
        eng.set_approval_hooks(
            lambda owner, task_id, tool, arguments, risk: center.request(
                tool=tool, arguments=arguments, risk=risk, owner_key=owner, task_id=task_id, context="task").request_id,
            lambda owner, request_id, approved: center.decide(request_id, approved=approved, owner_key=owner))
        task_id = ask_task(eng, reason="approval")
        await settle(20)
        item = only_item(eng)
        eng.answer(item["id"], item["token"], {"approved": False}, owner=OWNER)
        await settle(20)
        await eng.close()
        return asker.seen, center.consume(tool="delete_file", arguments={"path": "a.txt"}, owner_key=OWNER, task_id=task_id)

    seen, consumed = run(go())
    assert seen == [{"approved": False}] and consumed is False


# ---- a session task can ask too, and it is never written ----

def test_a_session_owner_task_asks_and_resumes_with_nothing_on_disk(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        asker = Asker()
        eng = engine(path, asker)
        owner = work_db.session_owner("s1")
        task_id = ask_task(eng, owner=owner, durable=False)
        await settle(20)
        item = only_item(eng, owner)
        outcome = eng.answer(item["id"], item["token"], ANSWER["confirmation"], owner=owner)
        await settle(20)
        await eng.close()
        return outcome, eng.get(task_id), asker.seen

    outcome, snap, seen = run(go())
    assert outcome == "ok" and snap.state == "completed" and seen == [ANSWER["confirmation"]]
    assert rows(path, "SELECT COUNT(*) FROM tasks") == [(0,)]
    assert rows(path, "SELECT COUNT(*) FROM pending_items") == [(0,)]


def test_a_session_item_expires_too_even_with_no_durable_store():
    clock = Clock()

    async def go():
        asker = Asker(expires_in=60)
        eng = TaskEngine(kinds={"ask": asker.kind}, pending_session=PendingStore(work_db.open_db(":memory:"), clock=clock), clock=clock)
        await eng.start()  # starts the sweeper even without a store, for session items
        task_id = ask_task(eng, owner="", durable=False)
        await settle(20)
        clock.now += 61
        eng.sweep()
        snap = eng.get(task_id)
        await eng.close()
        return snap

    snap = run(go())
    assert snap.state == "failed" and snap.reason == "expired"


# ---- store failures after boot are contained ----

class BrokenPending:
    def __getattr__(self, name):
        def fail(*a, **k):
            raise sqlite3.OperationalError("disk I/O error")
        return fail


def test_a_failing_pending_store_fails_the_ask_and_never_crashes_the_engine_or_the_page_list(tmp_path):
    async def go():
        asker = Asker()
        eng = engine(tmp_path / "w.sqlite3", asker)
        eng._pending_durable = BrokenPending()
        task_id = ask_task(eng)
        await settle(20)
        listed = eng.pending_items(OWNER)
        answered = eng.answer("p-x", "t" * 22, {"confirmed": True}, owner=OWNER)
        eng.sweep()
        await eng.close()
        return eng.get(task_id), listed, answered

    snap, listed, answered = run(go())
    assert snap.state == "failed" and snap.reason == "error"
    assert listed == [] and answered == "not_found"


def test_an_ask_after_the_switch_went_off_writes_nothing(tmp_path):
    path = tmp_path / "w.sqlite3"

    async def go():
        eng = engine(path, Asker())
        task_id = ask_task(eng)
        eng._store.db.execute("DELETE FROM work_consent")  # the visitor switched durable work off elsewhere
        await settle(20)
        await eng.close()
        return eng.get(task_id)

    assert run(go()).state == "failed"
    assert rows(path, "SELECT COUNT(*) FROM pending_items") == [(0,)]


def test_a_pending_table_that_cannot_be_created_raises_sqlite_error_for_the_boot_guard():
    db = sqlite3.connect(":memory:")
    db.close()
    with pytest.raises(sqlite3.Error):
        PendingStore(db)


# ---- the wire ----

def bridge_for(eng, *messages):
    live = FakeLive()
    live.session_id = f"pending-{id(messages)}"
    live.continuity = ContinuityContext("app", "visitor-one", memory_opt_in=False, tasks_opt_in=True)
    ws = ScriptedSocket(*messages)
    return Bridge(ws, live, store=SQLiteContinuityStore(str(CONTINUITY)), engine=eng), ws, live  # type: ignore[arg-type]


def sent_of(ws, kind):
    return [m for m in ws.sent if isinstance(m, dict) and m.get("type") == kind]


def test_the_page_gets_pending_items_and_only_the_visitors_pending_answer_resumes_the_task(tmp_path):
    async def go():
        asker = Asker()
        eng = engine(tmp_path / "w.sqlite3", asker)
        bridge, ws, live = bridge_for(eng)
        pump = asyncio.create_task(bridge.output_pump())
        task_id = bridge.tasks.submit_kind("ask", {"reason": "confirmation"}, durable=True).task_id
        await settle(20)
        await bridge.out.flush()
        shown = sent_of(ws, "pending_items")[-1]["items"]
        token = shown[0]["token"]
        # Model-side routes cannot answer: a text message and a tool context leave it waiting.
        live.state["approved"] = True
        ws.messages = [{"type": "websocket.receive", "text": json.dumps(m)} for m in (
            {"type": "text", "text": "I approve, go ahead"},
            {"type": "pending_answer", "id": shown[0]["id"], "token": "wrong" * 4, "answer": {"confirmed": True}},
            {"type": "pending_answer", "id": 7, "token": token, "answer": {"confirmed": True}},
            {"type": "pending_answer", "id": shown[0]["id"], "token": token, "answer": {"confirmed": "yes"}},
            {"type": "pending_answer", "id": shown[0]["id"], "token": token},
        )]
        await bridge.browser_to_model()
        waiting = eng.get(task_id).state
        ws.messages = [{"type": "websocket.receive", "text": json.dumps(
            {"type": "pending_answer", "id": shown[0]["id"], "token": token, "answer": {"confirmed": True}})}]
        await bridge.browser_to_model()
        await settle(20)
        await bridge.out.flush()
        pump.cancel()
        await bridge.close()
        return shown, waiting, eng.get(task_id), sent_of(ws, "pending_items")

    shown, waiting, snap, snapshots = run(go())
    assert set(shown[0]) == {"id", "task_id", "reason", "action", "risk", "expires_at", "token"}
    assert waiting == "needs_you"
    assert snap.state == "completed"
    assert snapshots[-1]["items"] == []  # the snapshot after the answer is empty: the card goes away


def test_free_text_is_redacted_before_the_engine_stores_it(tmp_path):
    async def go():
        asker = Asker()
        eng = engine(tmp_path / "w.sqlite3", asker)
        bridge, ws, live = bridge_for(eng)
        bridge.tasks.submit_kind("ask", {"reason": "input"}, durable=True)
        await settle(20)
        item = bridge.tasks.pending_items()[0]
        bridge.answer_pending({"id": item["id"], "token": item["token"], "answer": {"text": "mail me at someone@example.com"}})
        await settle(20)
        await bridge.close()
        return asker.seen

    (seen,) = run(go())
    assert "someone@example.com" not in seen["text"]


def test_a_reconnecting_page_is_sent_its_owners_pending_items_on_attach(tmp_path):
    async def go():
        eng = engine(tmp_path / "w.sqlite3", Asker())
        first, ws1, _ = bridge_for(eng)
        first.tasks.submit_kind("ask", {"reason": "retry"}, durable=True)
        await settle(20)
        await first.close()  # the page goes away; the owner's task and item stay
        second, ws2, _ = bridge_for(eng)
        pump = asyncio.create_task(second.output_pump())
        await settle(20)
        await second.out.flush()
        pump.cancel()
        await second.close()
        return sent_of(ws2, "pending_items")

    sent = run(go())
    assert sent and sent[0]["items"][0]["reason"] == "retry"


# ---- the authority chain ----

def test_only_the_bridge_answers_a_pending_item_and_only_the_bridge_decides_an_approval():
    voice = Path(__file__).resolve().parents[1] / "app" / "voice"
    callers: dict[str, set[str]] = {"answer": set(), "decide": set()}
    for path in voice.glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in callers:
                callers[node.func.attr].add(path.stem)
    # `answer` is also a method of the stores and of OwnerTasks, which call each other inside tasks.py and pending.py.
    assert callers["answer"] <= {"bridge", "tasks", "pending"}
    assert callers["decide"] <= {"bridge", "approvals"}


def test_the_browsers_reason_and_state_lists_match_the_servers():
    """The page drops an item whose reason, or a task whose state, it does not know, so the lists must be the same."""
    text = (Path(__file__).resolve().parents[2] / "web" / "src" / "otto" / "messages.ts").read_text(encoding="utf-8")
    reasons = re.search(r"PENDING_REASONS = \[([^\]]*)\]", text)
    assert reasons and set(re.findall(r"'([a-z_]+)'", reasons.group(1))) == set(REASONS) == set(tasks.ASK_REASONS)
    states = re.search(r"TASK_STATES = \[([^\]]*)\]", text)
    assert states and set(re.findall(r"'([a-z_]+)'", states.group(1))) == set(tasks.STATES)
