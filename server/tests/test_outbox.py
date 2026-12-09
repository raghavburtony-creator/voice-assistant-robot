"""Tests for the durable result outbox (OUT-01, D-35/D-36)."""
from __future__ import annotations

from types import SimpleNamespace

from app.voice import bridge as bridge_module
from app.voice import work_db
from app.voice.outbox import MAX_BACKOFF_SECONDS, OUTBOX_RETENTION, OutboxStore


class Clock:
    def __init__(self, now: int = 1_000) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: int) -> None:
        self.now += seconds


def test_enqueue_is_idempotent_and_events_are_delivered_in_owner_order():
    db = work_db.open_db(":memory:")
    store = OutboxStore(db, clock=Clock())
    first = store.enqueue("owner-a", "task-1", {"title": "First", "body": "Result one"})
    assert first and first.startswith("o-")
    assert store.enqueue("owner-a", "task-1", {"title": "First", "body": "Result one"}) == first
    second = store.enqueue("owner-a", "task-2", {"title": "Second", "body": "Result two"})
    assert second and second != first
    batch = store.due("owner-a", force=True)
    assert [(item.id, item.card["title"]) for item in batch] == [(first, "First"), (second, "Second")]
    assert store.due("owner-a") == []
    assert store.due("owner-b", force=True) == []
    db.close()


def test_retry_backoff_replays_after_five_seconds_and_caps_at_five_minutes():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = OutboxStore(db, clock=clock)
    event_id = store.enqueue("owner-a", "task-1", {"title": "A result", "body": "Ready"})
    assert event_id and store.due("owner-a")[0].id == event_id
    for delay in [5, 10, 20, 40, 80, 160, 300, 300]:
        assert store.due("owner-a") == []
        clock.advance(delay)
        assert store.due("owner-a")[0].id == event_id
    assert MAX_BACKOFF_SECONDS == 300
    db.close()


def test_connected_retry_does_not_overtake_the_oldest_unacknowledged_event():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = OutboxStore(db, clock=clock)
    first = store.enqueue("owner-a", "task-1", {"title": "First", "body": "First result"})
    second = store.enqueue("owner-a", "task-2", {"title": "Second", "body": "Second result"})
    assert first and second

    assert [item.id for item in store.due("owner-a")] == [first]
    # The second event is new, but the first still owns the retry slot until its ack.
    assert store.due("owner-a") == []
    clock.advance(5)
    assert [item.id for item in store.due("owner-a")] == [first]
    assert store.acknowledge("owner-a", first)
    assert [item.id for item in store.due("owner-a")] == [second]
    db.close()


def test_reconnect_replay_pages_in_insertion_order():
    db = work_db.open_db(":memory:")
    store = OutboxStore(db, clock=Clock())
    ids = [
        store.enqueue("owner-a", f"task-{number}", {"title": f"Task {number}", "body": f"Result {number}"})
        for number in range(3)
    ]
    assert all(ids)

    page_one = store.due("owner-a", force=True, limit=1)
    page_two = store.due("owner-a", force=True, limit=1, after_seq=page_one[-1].seq)
    page_three = store.due("owner-a", force=True, limit=1, after_seq=page_two[-1].seq)
    page_four = store.due("owner-a", force=True, limit=1, after_seq=page_three[-1].seq)
    assert [page[0].id for page in (page_one, page_two, page_three)] == ids
    assert page_four == []
    db.close()


def test_reconnect_forces_replay_and_ack_is_owner_scoped():
    db = work_db.open_db(":memory:")
    store = OutboxStore(db, clock=Clock())
    event_id = store.enqueue("owner-a", "task-1", {"title": "A result", "body": "Ready"})
    assert event_id and store.due("owner-a")[0].id == event_id
    assert store.due("owner-a", force=True)[0].id == event_id
    assert store.acknowledge("owner-b", event_id) is False
    assert store.acknowledge("owner-a", event_id) is True
    assert store.acknowledge("owner-a", event_id) is False
    assert store.due("owner-a", force=True) == []
    db.close()


def test_invalid_or_oversized_card_is_not_persisted():
    db = work_db.open_db(":memory:")
    store = OutboxStore(db, clock=Clock())
    assert store.enqueue("owner-a", "task-1", {"title": "x", "body": "ok", "transcript": "not allowed"}) is None
    assert store.enqueue("owner-a", "task-2", {"title": "x", "body": "z" * 601}) is None
    assert store.due("owner-a", force=True) == []
    db.close()


def test_expired_events_are_dropped_without_tombstones():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = OutboxStore(db, clock=clock)
    event_id = store.enqueue("owner-a", "task-1", {"title": "A result", "body": "Ready"})
    assert event_id
    clock.advance(OUTBOX_RETENTION)
    assert store.due("owner-a", force=True) == []
    assert db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0] == 0
    db.close()


def test_unacknowledged_event_survives_a_database_reopen(tmp_path):
    path = tmp_path / "work.sqlite3"
    clock = Clock()
    db = work_db.open_db(path)
    first_store = OutboxStore(db, clock=clock)
    event_id = first_store.enqueue("owner-a", "task-1", {"title": "Finished", "body": "Persisted result"})
    assert event_id
    assert first_store.due("owner-a")[0].id == event_id
    db.close()

    # A fresh DB connection represents a server process restart.
    restarted_db = work_db.open_db(path)
    restarted_store = OutboxStore(restarted_db, clock=clock)
    replay = restarted_store.due("owner-a", force=True)
    assert [(item.id, item.card["body"]) for item in replay] == [(event_id, "Persisted result")]
    restarted_db.close()


def test_shared_owner_forget_and_expiry_include_outbox_rows(tmp_path):
    db = work_db.open_db(tmp_path / "work.sqlite3")
    clock = Clock()
    store = OutboxStore(db, clock=clock)
    first = store.enqueue("owner-a", "task-1", {"title": "Private result", "body": "Delete with owner"})
    second = store.enqueue("owner-b", "task-2", {"title": "Expired result", "body": "Purge with retention"})
    assert first and second

    forgotten = work_db.forget_owner(db, "owner-a")
    assert forgotten["outbox"] == 1
    assert store.due("owner-a", force=True) == []

    clock.advance(OUTBOX_RETENTION)
    assert work_db.purge_expired(db, clock()) >= 1
    assert store.due("owner-b", force=True) == []
    db.close()


def test_process_wide_completion_hook_redacts_and_persists_only_completed_cards(tmp_path, monkeypatch):
    db = work_db.open_db(tmp_path / "work.sqlite3")
    store = OutboxStore(db)
    monkeypatch.setattr(bridge_module, "outbox_store", store)

    bridge_module._queue_completed_result(
        "owner-a",
        SimpleNamespace(
            state="completed",
            id="task-1",
            card_title="Project docs: contact owner@example.com",
            result="The public guide says to contact owner@example.com for help.",
        ),
    )
    events = store.due("owner-a", force=True)
    assert len(events) == 1
    serialized = f'{events[0].card["title"]} {events[0].card["body"]}'
    assert "owner@example.com" not in serialized
    assert "[email]" in serialized
    assert store.acknowledge("owner-a", events[0].id)

    bridge_module._queue_completed_result(
        "owner-a",
        SimpleNamespace(state="failed", id="task-2", card_title="Failed", result="Do not persist"),
    )
    assert store.due("owner-a", force=True) == []
    db.close()


def test_idle_or_waiting_live_retry_takes_no_write_transaction():
    db = work_db.open_db(":memory:")
    clock = Clock()
    store = OutboxStore(db, clock=clock)
    writes: list[str] = []
    db.set_trace_callback(lambda sql: writes.append(sql) if sql.lstrip().upper().startswith(("BEGIN", "DELETE", "UPDATE")) else None)

    assert store.due("owner-a") == []  # empty outbox
    event_id = store.enqueue("owner-a", "task-1", {"title": "First", "body": "Result"})
    writes.clear()
    assert [item.id for item in store.due("owner-a")] == [event_id]  # due: claims it (writes)
    assert writes
    writes.clear()
    assert store.due("owner-a") == []  # waiting for the retry timer: read only
    assert writes == []
    db.set_trace_callback(None)
    db.close()
