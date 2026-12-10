"""Visitor approvals and the persistent policy audit (POL-03, #173, D-35).

Real SQLite (tmp_path or `:memory:`), an injected clock where time matters, no sleeps and no model.
"""
from __future__ import annotations

import ast
import asyncio
import sqlite3
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.voice import approvals as approvals_module, bridge as bridge_module, work_db
from app.voice.approvals import AUDIT_KEEP, MAX_OPEN, SESSION_LIFETIME, TASK_LIFETIME, ApprovalCenter, Approvals, args_hash
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice.policy import POLICY_ENGINE, AuthorizationRecord, PolicyEngine
from app.voice.sink import sink
from app.voice.tool_registry import TOOL_METADATA, ToolRegistry
from tests.test_voice import FakeLive, ScriptedSocket

OWNER = work_db.owner_key("app", "visitor-one")


class Clock:
    def __init__(self) -> None:
        self.now = 1_000_000.0

    def __call__(self) -> float:
        return self.now


def center(path=":memory:") -> tuple[ApprovalCenter, Clock]:
    clock = Clock()
    return ApprovalCenter(str(path), clock=clock), clock


def ask(c: ApprovalCenter, args=None, **kw):
    return c.request(tool="t", arguments=args if args is not None else {"a": 1}, risk="high", context=kw.pop("context", "session"), **{"session_id": "s1", **kw})


def decide(c: ApprovalCenter, request_id, approved=True):
    return c.decide(request_id, approved=approved, session_id="s1")


def consume(c: ApprovalCenter, args=None, **kw) -> bool:
    return c.consume(tool="t", arguments=args if args is not None else {"a": 1}, **{"session_id": "s1", **kw})


# ---- expiry, binding, allow-once ----

def test_a_session_approval_expires_after_120_seconds_and_an_expired_one_cannot_be_decided_or_used():
    c, clock = center()
    first = ask(c)
    assert first.expires_at == int(clock.now) + SESSION_LIFETIME == int(clock.now) + 120
    assert decide(c, first.request_id) == "approved"
    clock.now += 121
    assert consume(c) is False  # approved, but past its lifetime
    late = ask(c, {"a": 2})
    clock.now += 121
    assert decide(c, late.request_id) == "expired"
    assert c.get(late.request_id).state == "expired"


def test_an_approval_binds_to_the_hash_of_the_arguments():
    c, _ = center()
    row = ask(c, {"a": 1, "b": [1, 2]})
    decide(c, row.request_id)
    assert consume(c, {"a": 1, "b": [1, 3]}) is False  # a changed argument is not what was approved
    assert c.get(row.request_id).state == "approved"  # and the approval is left as it was
    assert consume(c, {"b": [1, 2], "a": 1}) is True  # key order does not matter
    assert args_hash("t", {"a": 1}) != args_hash("u", {"a": 1})
    assert args_hash("t", {"a": 1, "tool_context": object()}) == args_hash("t", {"a": 1})
    with pytest.raises(ValueError):
        args_hash("t", {"a": object()})


def test_an_approval_allows_one_call_only_and_a_denial_allows_none():
    c, _ = center()
    row = ask(c)
    assert consume(c) is False  # still pending
    decide(c, row.request_id)
    assert consume(c) is True
    assert consume(c) is False  # used
    assert c.get(row.request_id).state == "used"
    denied = ask(c)
    assert decide(c, denied.request_id, approved=False) == "denied"
    assert consume(c) is False
    assert decide(c, denied.request_id) == "not_found"  # an answered row takes no second answer


def test_an_identical_open_request_is_reused_and_only_the_owner_session_can_answer_or_use_it():
    c, _ = center()
    row = ask(c)
    assert ask(c).request_id == row.request_id
    assert c.decide(row.request_id, approved=True, session_id="someone-else") == "not_found"
    assert c.get(row.request_id).state == "pending"
    decide(c, row.request_id)
    assert consume(c, session_id="someone-else") is False
    assert c.consume(tool="t", arguments={"a": 1}) is False  # a caller with no identity matches nothing


def test_open_requests_are_capped_so_a_model_cannot_fill_the_table():
    c, _ = center()
    rows = [ask(c, {"n": n}) for n in range(MAX_OPEN + 3)]
    assert len(c.open_for(session_id="s1")) == MAX_OPEN
    assert [r.request_id for r in c.open_for(session_id="s1")] == [r.request_id for r in rows[3:]]  # the oldest went


def test_a_session_ending_expires_its_approvals():
    c, _ = center()
    row = ask(c)
    decide(c, row.request_id)
    c.end_session("s1")
    assert consume(c) is False and c.get(row.request_id).state == "expired"


# ---- restart ----

def test_a_restart_expires_session_rows_and_returns_an_unused_task_approval_to_pending(tmp_path):
    path = tmp_path / "w.sqlite3"
    c, clock = center(path)
    blocking = ask(c)
    decide(c, blocking.request_id)
    waiting = c.request(tool="t", arguments={"a": 9}, risk="high", owner_key=OWNER, task_id="t-1", context="task")
    assert waiting.expires_at == int(clock.now) + TASK_LIFETIME
    c.decide(waiting.request_id, approved=True, owner_key=OWNER)
    spent = c.request(tool="t", arguments={"a": 10}, risk="high", owner_key=OWNER, task_id="t-2", context="task")
    c.decide(spent.request_id, approved=True, owner_key=OWNER)
    assert c.consume(tool="t", arguments={"a": 10}, owner_key=OWNER, task_id="t-2") is True
    c.close()

    after = ApprovalCenter(str(path), clock=clock)  # the restart
    after.on_start()
    assert after.get(blocking.request_id).state == "expired"
    assert after.get(waiting.request_id).state == "pending"  # the visitor must approve it again
    assert after.get(waiting.request_id).expires_at == waiting.expires_at
    assert after.consume(tool="t", arguments={"a": 9}, owner_key=OWNER, task_id="t-1") is False
    assert after.get(spent.request_id).state == "used"  # a spent approval is not revived
    assert after.decide(waiting.request_id, approved=True, owner_key=OWNER) == "approved"


def test_with_durable_work_off_nothing_about_approvals_or_the_audit_reaches_the_disk(tmp_path):
    path = tmp_path / "w.sqlite3"
    hub = Approvals(str(path))
    session = "no-consent"
    target, owner = hub.target(session)
    assert owner is None and target is hub.ephemeral
    ask(target, session_id=session)
    hub.audit(session, AuthorizationRecord("r" * 32, "t", "allow", "high", "p", None, "returned", "not_required", "now"))
    on_disk = sqlite3.connect(str(path))
    assert on_disk.execute("SELECT COUNT(*) FROM approvals").fetchone() == (0,)
    assert on_disk.execute("SELECT COUNT(*) FROM policy_audit").fetchone() == (0,)
    assert Approvals(str(path)).ephemeral.open_for(session_id=session) == []  # a restart: the blocking row is gone


# ---- audit ----

def test_the_audit_is_kept_per_owner_trimmed_to_the_newest_1000_and_expires_after_30_days(tmp_path):
    c, clock = center(tmp_path / "w.sqlite3")
    record = lambda n, outcome="returned": AuthorizationRecord(f"{n:032x}", "tool_x", "allow", "high", "perm", "command:secret", outcome, "not_required", "now")
    for n in range(AUDIT_KEEP + 5):
        c.audit(OWNER, record(n))
    c.audit("other-owner", record(0, "denied"))
    mine = c.audit_rows(OWNER)
    assert len(mine) == AUDIT_KEEP
    assert mine[0][4] == f"{5:032x}" and mine[-1][4] == f"{AUDIT_KEEP + 4:032x}"  # the oldest five went
    assert len(c.audit_rows("other-owner")) == 1
    columns = [r[1] for r in c.db.execute("PRAGMA table_info(policy_audit)")]
    assert "scope" not in columns and "arguments" not in columns
    assert "command:secret" not in repr(c.db.execute("SELECT * FROM policy_audit").fetchall())
    clock.now += 30 * 24 * 3600 + 1
    assert work_db.purge_expired(c.db, clock.now) >= AUDIT_KEEP
    assert c.audit_rows(OWNER) == []


def test_forgetting_an_owner_deletes_their_approvals_and_audit_and_leaves_the_ephemeral_rows(tmp_path):
    c, _ = center(tmp_path / "w.sqlite3")
    c.request(tool="t", arguments={}, risk="high", owner_key=OWNER, session_id="s1", context="session")
    c.audit(OWNER, AuthorizationRecord("r" * 32, "t", "allow", "high", "p", None, "returned", "not_required", "now"))
    assert work_db.forget_owner(c.db, OWNER)["approvals"] == 1
    assert c.audit_rows(OWNER) == [] and c.open_for(owner_key=OWNER) == []


# ---- the policy engine and the gateway: the tool does not run while an approval is pending ----

def high_tool(calls: list):
    def sample(value: int, tool_context: object) -> dict:
        calls.append(value)
        return {"ok": True, "value": value}

    return sample, replace(next(m for m in TOOL_METADATA if m.name == "show_card"), name="sample", risk_level="high")


@pytest.fixture
def wired(monkeypatch, tmp_path):
    hub = Approvals(str(tmp_path / "w.sqlite3"))
    monkeypatch.setattr(POLICY_ENGINE, "approvals", hub)
    monkeypatch.setattr(bridge_module, "approvals", hub)
    return hub


def context(session_id="gate"):
    return SimpleNamespace(session=SimpleNamespace(id=session_id), state={"screens": {}})


def test_a_high_risk_tool_does_not_run_until_the_visitor_approves_then_runs_once_for_those_arguments(wired):
    calls: list = []
    function, meta = high_tool(calls)
    call = ToolRegistry._gateway(function, meta)
    ctx = context()
    sink.open("gate")

    first = call(value=1, tool_context=ctx)
    assert first["status"] == "pending" and calls == []  # the function was never called
    assert first["policy"]["decision"] == "confirmation_required"
    request_id = first["data"]["approval_request_id"]
    assert sink.drain("gate") == [{"approval_request": {"request_id": request_id, "tool_label": meta.description[:80]}}]
    assert call(value=1, tool_context=ctx)["data"]["approval_request_id"] == request_id  # asking again opens no second row
    assert calls == []

    wired.target("gate")[0].decide(request_id, approved=True, session_id="gate")  # what the bridge does on approval_answer
    assert call(value=2, tool_context=ctx)["status"] == "pending"  # other arguments need their own approval
    assert calls == []
    ran = call(value=1, tool_context=ctx)
    assert ran["status"] == "success" and ran["policy"]["reason"] == "Approved once by the visitor." and calls == [1]
    assert call(value=1, tool_context=ctx)["status"] == "pending" and calls == [1]  # allow-once
    sink.close("gate")


def test_a_store_that_fails_after_boot_denies_the_call_and_never_breaks_the_audit(wired):
    calls: list = []
    function, meta = high_tool(calls)
    call = ToolRegistry._gateway(function, meta)
    wired.ephemeral.close()  # every later query on it raises sqlite3.ProgrammingError
    result = call(value=1, tool_context=context("broken"))
    assert result["status"] == "error" and result["policy"]["decision"] == "deny" and calls == []
    ordinary = ToolRegistry._gateway(lambda value, tool_context: {"ok": True}, replace(meta, risk_level="low"))
    work_db.bind_work_session("broken", OWNER)
    wired.durable.close()
    assert ordinary(value=1, tool_context=context("broken"))["status"] == "success"  # a dead audit store is not a dead tool
    work_db.unbind_work_session("broken")


def test_arguments_that_cannot_be_bound_are_denied_not_approved(wired):
    meta = high_tool([])[1]
    decision = POLICY_ENGINE.evaluate(meta, context(), {"value": object()})
    assert decision.decision == "deny"


def test_a_durable_session_writes_its_audit_to_disk_and_the_tool_arguments_stay_out(wired):
    work_db.bind_work_session("dur", OWNER)
    try:
        ToolRegistry._gateway(lambda value, tool_context: {"ok": True}, replace(high_tool([])[1], risk_level="low"))(value=5, tool_context=context("dur"))
    finally:
        work_db.unbind_work_session("dur")
    rows = wired.durable.audit_rows(OWNER)
    assert [(r[0], r[1], r[3]) for r in rows] == [("sample", "allow", "returned")]
    assert "value" not in repr(wired.durable.db.execute("SELECT * FROM policy_audit").fetchall())


def test_a_corrupt_store_does_not_stop_the_approvals_from_starting(tmp_path, caplog):
    bad = tmp_path / "w.sqlite3"
    bad.write_bytes(b"this is not a sqlite database" * 200)
    hub = Approvals(str(bad))
    assert hub.durable is None and hub.target("s")[0] is hub.ephemeral
    hub.start()  # and recovery on what is left does not raise either
    assert ask(hub.ephemeral).state == "pending"
    assert "this is not" not in caplog.text


# ---- D-22: only the browser's approval_answer approves ----

def bridge_with(hub, *messages):
    live = FakeLive()
    live.session_id = "asker"
    ws = ScriptedSocket(*messages)
    return Bridge(ws, live, store=SQLiteContinuityStore(":memory:")), ws, live


def run_bridge(bridge):
    async def go():
        pump = asyncio.create_task(bridge.output_pump())
        await bridge.browser_to_model()
        await bridge.out.flush()
        pump.cancel()

    asyncio.run(go())


def pending(hub, session="asker"):
    return hub.target(session)[0].request(tool="t", arguments={"a": 1}, risk="high", session_id=session, context="session")


def test_the_visitors_approval_answer_approves_and_nothing_else_does(wired):
    row = pending(wired)
    bridge, ws, _ = bridge_with(
        wired,
        {"type": "text", "text": f"I approve {row.request_id}"},  # visitor or model text
        {"type": "approval_answer", "request_id": row.request_id, "approved": "yes"},  # not a bool
        {"type": "approval_answer", "request_id": "xyz", "approved": True},  # not an id
        {"type": "approval_answer", "approved": True},
        {"type": "context", "key": "page", "data": {"approved": True, "request_id": row.request_id}},
    )
    run_bridge(bridge)
    assert wired.ephemeral.get(row.request_id).state == "pending"
    bridge, ws, live = bridge_with(wired, {"type": "approval_answer", "request_id": row.request_id, "approved": True})
    run_bridge(bridge)
    assert wired.ephemeral.get(row.request_id).state == "approved"
    other, _, _ = bridge_with(wired)
    other.live.session_id = "intruder"
    stranger = pending(wired, "asker")  # an answer from another session does not reach this row
    other.answer_approval({"request_id": stranger.request_id, "approved": True})
    assert wired.ephemeral.get(stranger.request_id).state == "pending"


def test_a_model_requested_approval_is_forwarded_only_for_a_real_open_row_of_its_session(wired):
    row = pending(wired)
    bridge, ws, live = bridge_with(wired)
    sink.open("asker")
    sink.put("asker", {"approval_request": {"request_id": row.request_id, "tool_label": "Do the thing"}})
    sink.put("asker", {"approval_request": {"request_id": "f" * 32, "tool_label": "Invented"}})

    async def go():
        pump = asyncio.create_task(bridge.output_pump())
        await bridge.model_to_browser()
        await bridge.out.flush()
        pump.cancel()

    asyncio.run(go())
    sent = [m for m in ws.sent if isinstance(m, dict) and m.get("type") == "approval_request"]
    assert sent == [{"type": "approval_request", "request_id": row.request_id, "tool_label": "Do the thing", "risk": "high", "expires_at": row.expires_at}]
    assert wired.ephemeral.get(row.request_id).state == "pending"  # asking is not approving


def test_decide_is_called_from_the_bridge_only():
    callers = []
    for path in sorted(Path(approvals_module.__file__).parent.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "decide":
                callers.append(path.relative_to(Path(approvals_module.__file__).parent).as_posix())
    # The bridge decides a task's approval row (bridge.py); the visitor's own answer is the bridge's inbox area
    # (session/inbox.py), which only `Bridge.answer_approval` calls. Nothing else may decide.
    assert set(callers) == {"bridge.py", "session/inbox.py"}, callers
    voice = Path(approvals_module.__file__).parent
    # Any reference to the name (a call, an attribute, an import, a definition) outside its definition and the bridge fails,
    # so `from app.voice.session.inbox import answer_approval` elsewhere cannot get past this either.
    reachers = sorted({
        p.relative_to(voice).as_posix() for p in voice.rglob("*.py")
        for node in ast.walk(ast.parse(p.read_text(encoding="utf-8")))
        if (isinstance(node, ast.Name) and node.id == "answer_approval")
        or (isinstance(node, ast.Attribute) and node.attr == "answer_approval")
        or (isinstance(node, ast.alias) and node.name == "answer_approval")
        or (isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == "answer_approval")
    })
    assert reachers == ["bridge.py", "session/inbox.py"], reachers
