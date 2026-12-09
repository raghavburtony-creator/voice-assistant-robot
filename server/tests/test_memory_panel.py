from __future__ import annotations

import asyncio
import json

import pytest
from types import SimpleNamespace

from app.voice import bridge as bridge_module
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice.memory_service import SQLiteMemoryService, memory_owner_for_session


def make_bridge(tmp_path, monkeypatch, *, enabled=False, identity="owner-one"):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(bridge_module, "memory_service", memory)
    bridge = Bridge.__new__(Bridge)
    bridge.live = SimpleNamespace(
        session_id="memory-panel-session",
        continuity=ContinuityContext("app", identity, memory_opt_in=False),
        state={"memory_enabled": enabled, "memory_context": "[]"},
    )
    bridge.continuity_store = SQLiteContinuityStore(tmp_path / "continuity.sqlite3")
    bridge.continuity_withdrawn = False
    bridge.pending_continuity = None
    return bridge, memory


def test_cookie_owner_memory_starts_disabled_and_enabling_lists_all_kinds_including_sensitive(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch)
    normal = memory.remember(
        "app", "owner-one", "Prefers metric units", kind="preference",
        provenance="visitor save", explicit=True, now=100,
    )
    sensitive = memory.remember(
        "app", "owner-one", "Emergency contact details were supplied",
        kind="user_fact", provenance="visitor save", sensitivity="sensitive",
        explicit=True, now=101,
    )

    state, items = asyncio.run(bridge.memory_panel_state())
    assert state == {"type": "memory_state", "available": True, "enabled": False}
    assert items == {"type": "memory_items", "items": []}

    state, items = asyncio.run(bridge.set_memory_enabled(True))
    assert state == {"type": "memory_state", "available": True, "enabled": True}
    assert {item["id"] for item in items["items"]} == {normal.id, sensitive.id}
    assert {item["sensitivity"] for item in items["items"]} == {"normal", "sensitive"}
    assert bridge.live.state["memory_enabled"] is True
    # The switch is the opt-in: the session's continuity flag flips and the owner is bound for the memory tools.
    assert bridge.live.continuity.memory_opt_in is True
    assert memory_owner_for_session("memory-panel-session") == ("app", "owner-one")

    asyncio.run(bridge.set_memory_enabled(False))
    assert bridge.live.continuity.memory_opt_in is False
    assert memory_owner_for_session("memory-panel-session") is None


def test_disabling_memory_hides_records_but_does_not_delete_them(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    saved = memory.remember(
        "app", "owner-one", "Likes short explanations", kind="preference",
        provenance="visitor save", explicit=True, now=100,
    )

    state, items = asyncio.run(bridge.set_memory_enabled(False))
    assert state["available"] is True and state["enabled"] is False
    assert items["items"] == []
    assert bridge.live.state["memory_context"] == "[]"
    assert memory.get_record("app", "owner-one", saved.id) is not None


def test_panel_can_forget_one_item_and_only_that_items_tombstone_is_added(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    first = memory.remember(
        "app", "owner-one", "Likes classical music", kind="preference",
        provenance="visitor save", explicit=True, now=100,
    )
    second = memory.remember(
        "app", "owner-one", "Works with Python", kind="user_fact",
        provenance="visitor save", explicit=True, now=101,
    )

    result, state, items = asyncio.run(bridge.forget_panel_memory({"record_id": first.id}))
    assert result == {
        "type": "memory_manage_result", "operation": "forget_one",
        "status": "forgotten", "record_id": first.id,
    }
    assert [item["id"] for item in items["items"]] == [second.id]
    assert memory.is_never_relearned("app", "owner-one", first.content)
    assert not memory.is_never_relearned("app", "owner-one", second.content)


def test_panel_forget_all_uses_owner_withdrawal_path_and_removes_continuity(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    one = memory.remember(
        "app", "owner-one", "Likes tea", kind="preference",
        provenance="visitor save", explicit=True, now=100,
    )
    two = memory.remember(
        "app", "owner-one", "Uses Rust", kind="user_fact",
        provenance="visitor save", explicit=True, now=101,
    )
    # A prior single-item forget has a hash marker; owner-wide withdrawal removes it too.
    assert memory.forget("app", "owner-one", one.id, explicit=True, now=102)
    assert memory.is_never_relearned("app", "owner-one", one.content)

    result, state, items = asyncio.run(bridge.forget_panel_memory({"all": True}))
    assert result == {
        "type": "memory_manage_result", "operation": "forget_all",
        "status": "forgotten", "count": 1,
    }
    assert state == {"type": "memory_state", "available": False, "enabled": False}
    assert items == {"type": "memory_items", "items": []}
    assert bridge.live.continuity is None
    assert bridge.live.state["memory_enabled"] is False
    assert memory.recall("app", "owner-one", include_sensitive=True) == []
    assert not memory.is_never_relearned("app", "owner-one", one.content)


def test_panel_forget_is_unavailable_when_memory_is_disabled_or_ownerless(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=False)
    saved = memory.remember(
        "app", "owner-one", "Likes green tea", kind="preference",
        provenance="visitor save", explicit=True, now=100,
    )
    result, state, items = asyncio.run(bridge.forget_panel_memory({"record_id": saved.id}))
    assert result["status"] == "unavailable"
    assert [item["id"] for item in items["items"]] == []
    assert memory.get_record("app", "owner-one", saved.id) is not None

    bridge.live.continuity = None
    state, items = asyncio.run(bridge.set_memory_enabled(True))
    assert state == {"type": "memory_state", "available": False, "enabled": False}
    assert items["items"] == []


@pytest.mark.parametrize("end", ["off", "forget_all"])
def test_switching_off_or_forgetting_all_invalidates_the_open_session(tmp_path, monkeypatch, end):
    from app.voice.memory_consent import stage_memory_proposal

    bridge, memory = make_bridge(tmp_path, monkeypatch)
    asyncio.run(bridge.set_memory_enabled(True))
    proposal = stage_memory_proposal(bridge.live.state, "Likes tea", "preference")
    assert proposal is not None
    if end == "off":
        asyncio.run(bridge.set_memory_enabled(False))
    else:
        asyncio.run(bridge.forget_panel_memory({"all": True}))
    # Nothing is bound, nothing pending, and an approval that still arrives writes nothing.
    assert memory_owner_for_session("memory-panel-session") is None
    assert bridge.live.state["memory_enabled"] is False
    result = asyncio.run(bridge.resolve_memory_consent({"request_id": proposal["request_id"], "accepted": True}))
    assert result is None or result["status"] in {"unavailable", "expired"}
    assert memory.recall("app", "owner-one", include_sensitive=True) == []


class _Ws:
    def __init__(self, *events):
        self.events = [{"type": "websocket.receive", "text": json.dumps(event)} for event in events]

    async def receive(self):
        return self.events.pop(0) if self.events else {"type": "websocket.disconnect"}


class _Out:
    def __init__(self):
        self.sent, self.flushed = [], False

    def control(self, message):
        self.sent.append(message)

    async def flush(self):
        self.flushed = True


@pytest.mark.parametrize("end", ["off", "forget_all"])
def test_switch_off_and_successful_forget_all_end_the_live_session(tmp_path, monkeypatch, end):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    bridge.live.continuity = ContinuityContext("app", "owner-one", memory_opt_in=True)
    memory.remember("app", "owner-one", "Likes tea", kind="preference", provenance="visitor save", explicit=True, now=100)
    event = {"type": "memory_settings", "enabled": False} if end == "off" else {"type": "memory_forget", "all": True}
    # A later event proves the loop returned instead of reading on.
    bridge.ws = _Ws(event, {"type": "memory_list"})
    bridge.out = _Out()
    asyncio.run(bridge.browser_to_model())
    assert bridge.out.flushed and bridge.ws.events  # replies were flushed, and the next message was never read
    assert bridge.out.sent[-2]["type"] == "memory_state" and bridge.out.sent[-2]["enabled"] is False


def test_failed_forget_and_enabling_keep_the_session_open(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch)
    bridge.ws = _Ws({"type": "memory_settings", "enabled": True}, {"type": "memory_forget", "record_id": "bad"})
    bridge.out = _Out()
    asyncio.run(bridge.browser_to_model())
    assert not bridge.ws.events and not bridge.out.flushed
    # A malformed id is answered without a record_id, which the client's schema would otherwise reject.
    assert {"type": "memory_manage_result", "operation": "forget_one", "status": "not_found"} in bridge.out.sent


def test_fresh_bridge_for_the_same_owner_starts_with_empty_memory_context(tmp_path, monkeypatch):
    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    memory.remember("app", "owner-one", "Likes tea", kind="preference", provenance="visitor save", explicit=True, now=100)
    asyncio.run(bridge.set_memory_enabled(True))
    assert "Likes tea" in bridge.live.state["memory_context"]
    asyncio.run(bridge.set_memory_enabled(False))
    fresh, _ = make_bridge(tmp_path, monkeypatch)
    assert fresh.live.state["memory_context"] == "[]"


def test_web_owner_forget_all_clears_memory_and_every_durable_work_surface(tmp_path, monkeypatch):
    """The parent web-assistant lifecycle shares one owner boundary across memory and durable work."""
    import time

    from app.voice import work_db
    from app.voice.approvals import ApprovalCenter
    from app.voice.continuity_store import ContinuityRecord
    from app.voice.handoff import HandoffStore
    from app.voice.outbox import OutboxStore
    from app.voice.pending import PendingStore
    from app.voice.policy import AuthorizationRecord
    from app.voice.task_store import SQLiteTaskStore

    bridge, memory = make_bridge(tmp_path, monkeypatch, enabled=True)
    memory.remember(
        "app", "owner-one", "Likes tea", kind="preference",
        provenance="visitor save", explicit=True,
    )
    memory.remember(
        "app", "owner-two", "Likes coffee", kind="preference",
        provenance="visitor save", explicit=True,
    )
    now = int(time.time())
    bridge.continuity_store.save(ContinuityRecord("app", "tour", "step-1", now), "owner-one")

    work_path = tmp_path / "work.sqlite3"
    tasks = SQLiteTaskStore(str(work_path))
    outbox_db = work_db.open_db(work_path)
    handoff_db = work_db.open_db(work_path)
    pending_db = work_db.open_db(work_path)
    outbox = OutboxStore(outbox_db)
    pending = PendingStore(pending_db)
    handoff = HandoffStore(handoff_db)
    approvals = ApprovalCenter(str(work_path))

    owner = work_db.owner_key("app", "owner-one")
    other = work_db.owner_key("app", "owner-two")
    owner_task, other_task = "task-owner-one", "task-owner-two"
    owner_decision, other_decision = "1" * 32, "2" * 32

    for key, task_id in ((owner, owner_task), (other, other_task)):
        tasks.enable_consent(key)
        tasks.save({
            "id": task_id, "owner_key": key, "kind": "job", "title": "Research",
            "spec": {}, "state": "queued", "priority": "normal",
        })
        assert outbox.enqueue(key, task_id, {"title": "Research result", "body": "Completed."})
        assert tasks.add_input(task_id, key, "note", {"n": 1}) is not None
        tasks.note_submit(key)
        assert pending.open(
            owner=key, task_id=task_id, reason="approval", action="Send the result", risk="high", expires_in=3600,
        ) is not None
    assert handoff.save(owner, [owner_task], [owner_decision]) is not None
    assert handoff.save(other, [other_task], [other_decision]) is not None

    for key, task_id in ((owner, owner_task), (other, other_task)):
        approval = approvals.request(
            tool="send_email", arguments={"recipient": f"{task_id}@example.com"},
            risk="high", owner_key=key, task_id=task_id, context="task",
        )
        approvals.audit(key, AuthorizationRecord(
            request_id=approval.request_id, tool="send_email", decision="allow", risk_level="high",
            required_permission="approval_required", scope="app", execution_status="allowed",
            verification_status="not_required", created_at=str(now),
        ))

    dropped = []

    class Engine:
        has_store = True
        store = tasks

        async def drop_owner(self, key):
            dropped.append(key)

    # Exercise the same Bridge withdrawal path used by the visitor's Forget all control.
    bridge.engine = Engine()
    bridge.work_key = owner
    detached = []
    bridge._detaches = {owner: lambda: detached.append(owner)}

    try:
        result, state, items = asyncio.run(bridge.forget_panel_memory({"all": True}))

        assert result["status"] == "forgotten"
        assert state == {"type": "memory_state", "available": False, "enabled": False}
        assert items == {"type": "memory_items", "items": []}
        assert dropped == [owner]
        assert detached == [owner]
        assert bridge.work_key is None
        assert memory.recall("app", "owner-one", include_sensitive=True) == []
        assert [item.content for item in memory.recall("app", "owner-two")] == ["Likes coffee"]
        assert bridge.continuity_store.load("app", "owner-one") is None

        assert not tasks.has_consent(owner)
        assert tasks.has_consent(other)
        assert {row["id"] for row in tasks.load_live()} == {other_task}
        assert tasks.untaken(owner_task) == []
        assert [kind for _, kind, _ in tasks.untaken(other_task)] == ["note"]
        assert tasks.count_since(owner, 0) == 0
        assert tasks.count_since(other, 0) == 1
        assert pending.list_open(owner) == []
        assert [item.task_id for item in pending.list_open(other)] == [other_task]
        assert outbox.due(owner, force=True) == []
        assert [event.card["body"] for event in outbox.due(other, force=True)] == ["Completed."]
        assert handoff.consume(owner) is None
        assert handoff.consume(other) == {"task_ids": [other_task], "decision_ids": [other_decision]}
        assert approvals.open_for(owner_key=owner) == []
        assert len(approvals.open_for(owner_key=other)) == 1
        assert approvals.audit_rows(owner) == []
        assert len(approvals.audit_rows(other)) == 1
    finally:
        approvals.close()
        pending_db.close()
        handoff_db.close()
        outbox_db.close()
        tasks.close()
