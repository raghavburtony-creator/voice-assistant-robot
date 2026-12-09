"""D-35/D-37 handoff selections: explicit, bounded, owner-scoped and consumed once."""
from __future__ import annotations

from types import SimpleNamespace

from app.voice import bridge as bridge_module, work_db
from app.voice.bridge import Bridge
from app.voice.handoff import HANDOFF_RETENTION_SECONDS, MAX_HANDOFF_SELECTIONS, HandoffStore


class Clock:
    def __init__(self, now: int = 10_000) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: int) -> None:
        self.now += seconds


TASK = "task-continue-01"
DECISION = "a" * 32


def test_one_selection_per_owner_is_replaced_and_consumed_once():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = HandoffStore(db, clock=clock)
    expires = store.save("owner-a", [TASK], [DECISION])
    assert expires == clock() + HANDOFF_RETENTION_SECONDS
    assert store.save("owner-a", ["task-next-02"], []) == expires
    assert store.consume("owner-b") is None
    assert store.consume("owner-a") == {"task_ids": ["task-next-02"], "decision_ids": []}
    assert store.consume("owner-a") is None
    db.close()


def test_selection_bounds_and_expiry():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = HandoffStore(db, clock=clock)
    assert store.save("owner-a", [], []) is None
    assert store.save("owner-a", ["free-form typed note"], []) is None
    assert store.save("owner-a", [TASK, TASK], []) is None
    assert store.save("owner-a", [f"task-{i}" for i in range(MAX_HANDOFF_SELECTIONS + 1)], []) is None
    assert store.save("owner-a", [], ["not-a-decision-id"]) is None
    assert store.save("owner-a", [TASK], [DECISION])
    clock.advance(HANDOFF_RETENTION_SECONDS)
    assert store.consume("owner-a") is None
    assert db.execute("SELECT COUNT(*) FROM handoff_notes").fetchone()[0] == 0
    db.close()


def test_shared_forget_and_expiry_remove_handoff_selections(tmp_path):
    db = work_db.open_db(tmp_path / "work.sqlite3")
    clock = Clock()
    store = HandoffStore(db, clock=clock)
    assert store.save("owner-a", [TASK], [])
    assert store.save("owner-b", [], [DECISION])
    forgotten = work_db.forget_owner(db, "owner-a")
    assert forgotten["handoff_notes"] == 1
    assert store.consume("owner-a") is None
    clock.advance(HANDOFF_RETENTION_SECONDS)
    assert work_db.purge_expired(db, clock()) >= 1
    assert store.consume("owner-b") is None
    columns = {row[1] for row in db.execute("PRAGMA table_info(handoff_notes)")}
    assert columns == {"owner_key", "task_ids", "decision_ids", "created_at", "expires_at"}
    db.close()


def test_bridge_refuses_without_opt_in_and_requires_current_owner_selections(tmp_path, monkeypatch):
    db = work_db.open_db(tmp_path / "work.sqlite3")
    store = HandoffStore(db)

    class Output:
        def __init__(self) -> None:
            self.messages = []

        def control(self, message):
            self.messages.append(message)

    bridge = object.__new__(Bridge)
    bridge.out = Output()
    bridge.work_key = None
    bridge.tasks = SimpleNamespace(snapshots=lambda: [])
    monkeypatch.setattr(bridge_module, "handoff_store", store)

    bridge.save_handoff({"task_ids": [TASK], "decision_ids": []})
    assert bridge.out.messages[-1]["status"] == "unavailable"
    assert store.consume("owner-a") is None

    bridge.work_key = "owner-a"
    bridge.tasks = SimpleNamespace(snapshots=lambda: [
        SimpleNamespace(id=TASK, owner="owner-a", state="running")
    ])
    monkeypatch.setattr(bridge_module.approvals, "durable", SimpleNamespace(open_for=lambda *, owner_key: [
        SimpleNamespace(request_id=DECISION, tool="safe_tool", risk="high")
    ]))
    bridge.save_handoff({"task_ids": [TASK], "decision_ids": [DECISION]})
    assert bridge.out.messages[-1]["status"] == "saved"
    assert bridge.out.messages[-1]["task_count"] == 1
    assert bridge.out.messages[-1]["decision_count"] == 1
    assert store.consume("owner-a") == {"task_ids": [TASK], "decision_ids": [DECISION]}

    bridge.save_handoff({"task_ids": ["someone-elses-task"], "decision_ids": []})
    assert bridge.out.messages[-1]["status"] == "invalid"
    db.close()


def test_bridge_seeds_only_open_owner_task_and_decision_ids_as_untrusted_reference(monkeypatch):
    import asyncio

    class Output:
        def __init__(self):
            self.messages = []

        def control(self, message):
            self.messages.append(message)

    class Live:
        def __init__(self):
            self.texts = []

        async def send_text(self, text):
            self.texts.append(text)

    bridge = object.__new__(Bridge)
    bridge.work_key = "owner-a"
    bridge.handoff_selection = {"task_ids": [TASK, "ended-task"], "decision_ids": [DECISION]}
    bridge.tasks = SimpleNamespace(snapshots=lambda: [
        SimpleNamespace(id=TASK, owner="owner-a", state="running"),
        SimpleNamespace(id="ended-task", owner="owner-a", state="completed"),
        SimpleNamespace(id="other-owner-task", owner="owner-b", state="running"),
    ])
    bridge.out = Output()
    bridge.live = Live()
    center = SimpleNamespace(open_for=lambda *, owner_key: [
        SimpleNamespace(request_id=DECISION), SimpleNamespace(request_id="b" * 32)
    ])
    monkeypatch.setattr(bridge_module.approvals, "durable", center)

    asyncio.run(bridge.seed_handoff())

    assert bridge.handoff_selection is None
    assert bridge.out.messages == [{
        "type": "action", "action": "card",
        "card": {"title": "Your saved session handoff", "body": f"Task {TASK} is running. Decision {DECISION} is still pending."},
    }]
    assert len(bridge.live.texts) == 1
    assert "read-only status reference" in bridge.live.texts[0]
    assert "Do not resume tasks or decide approvals automatically" in bridge.live.texts[0]
    assert TASK in bridge.live.texts[0] and DECISION in bridge.live.texts[0]
    assert "other-owner-task" not in bridge.live.texts[0]
    assert "ended-task" not in bridge.live.texts[0]
