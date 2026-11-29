from __future__ import annotations

import asyncio
from types import SimpleNamespace

from app.voice import memory_runtime
from app.voice.bridge import Bridge
from app.voice.continuity import ContinuityContext
from app.voice.continuity_store import SQLiteContinuityStore
from app.voice.memory_service import SQLiteMemoryService


def make_bridge(tmp_path, monkeypatch, *, enabled=False, identity="owner-one"):
    memory = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(memory_runtime, "memory_service", memory)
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


def test_native_owner_memory_starts_disabled_and_enabling_lists_all_kinds_including_sensitive(tmp_path, monkeypatch):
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
