from __future__ import annotations

from types import SimpleNamespace

from app.voice import memory_runtime, tools
from app.voice.memory_service import (
    SQLiteMemoryService,
    bind_memory_session,
    unbind_memory_session,
)
from app.voice.tool_registry import TOOL_METADATA, ToolRegistry


def _gateway(name: str):
    function = getattr(tools, name)
    metadata = next(item for item in TOOL_METADATA if item.name == name)
    return ToolRegistry._gateway(function, metadata)


def test_owner_fact_is_recalled_by_new_memory_service_after_restart(tmp_path, monkeypatch):
    """No model key or live Gemini session is needed: SQLite + policy gateway are enough."""
    database = tmp_path / "otto-owner-memory.sqlite3"
    owner_identity = "d32-stable-owner-identity-for-this-install"
    scope = "otto-desktop"
    before_restart = "desktop-session-before-restart"

    # First application lifetime: visitor saves their name through the explicit-save API.
    first_service = SQLiteMemoryService(database)
    monkeypatch.setattr(memory_runtime, "memory_service", first_service)
    saved = first_service.remember(
        scope,
        owner_identity,
        "My name is Raghav",
        kind="user_fact",
        provenance="visitor confirmed in the memory panel",
        explicit=True,
    )
    bind_memory_session(before_restart, scope, owner_identity)
    first_context = SimpleNamespace(
        session=SimpleNamespace(id=before_restart),
        state={"memory_enabled": True},
    )
    try:
        first_read = _gateway("recall_memory")(
            kind="user_fact", limit=8, tool_context=first_context,
        )
        assert first_read["status"] == "success"
        assert first_read["data"]["records"][0]["id"] == saved.id
        assert first_read["data"]["records"][0]["content"] == "My name is Raghav"
    finally:
        unbind_memory_session(before_restart)

    # Simulate a complete server/service restart: discard the first object and open
    # a fresh SQLiteMemoryService over the exact same on-disk database.
    del first_service
    after_restart = SQLiteMemoryService(database)
    monkeypatch.setattr(memory_runtime, "memory_service", after_restart)
    after_restart_session = "desktop-session-after-restart"
    bind_memory_session(after_restart_session, scope, owner_identity)
    second_context = SimpleNamespace(
        session=SimpleNamespace(id=after_restart_session),
        state={"memory_enabled": True},
    )
    try:
        recalled = _gateway("recall_memory")(
            kind="user_fact", limit=8, tool_context=second_context,
        )
        assert recalled["status"] == "success"
        assert any(
            record["id"] == saved.id and record["content"] == "My name is Raghav"
            for record in recalled["data"]["records"]
        )

        searched = _gateway("search_memory")(
            query="name Raghav", kind="user_fact", limit=5,
            tool_context=second_context,
        )
        assert searched["status"] == "success"
        assert any(record["id"] == saved.id for record in searched["data"]["records"])

        # The owner id is used only by the server-side session registry; it is not
        # copied into the model tool arguments, result, or ADK-visible state.
        assert owner_identity not in repr(recalled)
        assert owner_identity not in repr(searched)
        assert owner_identity not in repr(second_context.state)
        assert second_context.state["memory_enabled"] is True
    finally:
        unbind_memory_session(after_restart_session)
