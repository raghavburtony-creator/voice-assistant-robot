from __future__ import annotations

from types import SimpleNamespace

from app.voice.sink import sink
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


def test_recall_and_search_tools_use_server_bound_owner_and_policy(tmp_path, monkeypatch):
    store = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(memory_runtime, "memory_service", store)
    saved = store.remember(
        "app", "stable-owner-secret", "Prefers Python backend examples",
        kind="preference", provenance="visitor confirmation", explicit=True, now=100,
    )
    session_id = "model-tool-session"
    bind_memory_session(session_id, "app", "stable-owner-secret")
    context = SimpleNamespace(
        session=SimpleNamespace(id=session_id),
        state={"memory_enabled": True},
    )
    try:
        recalled = _gateway("recall_memory")(kind="", limit=8, tool_context=context)
        assert recalled["status"] == "success"
        assert recalled["data"]["records"][0]["id"] == saved.id
        assert recalled["data"]["records"][0]["content"] == saved.content

        searched = _gateway("search_memory")(
            query="Python backend", kind="preference", limit=5, tool_context=context,
        )
        assert searched["status"] == "success"
        assert [item["id"] for item in searched["data"]["records"]] == [saved.id]

        # Stable owner identity is not part of any model-facing tool result.
        assert "stable-owner-secret" not in str(recalled)
        assert "stable-owner-secret" not in str(searched)
    finally:
        unbind_memory_session(session_id)


def test_memory_tools_are_denied_without_the_visitor_memory_opt_in(tmp_path, monkeypatch):
    store = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(memory_runtime, "memory_service", store)
    session_id = "memory-disabled-session"
    bind_memory_session(session_id, "app", "stable-owner-secret")
    context = SimpleNamespace(
        session=SimpleNamespace(id=session_id),
        state={"memory_enabled": False},
    )
    try:
        result = _gateway("recall_memory")(kind="", limit=8, tool_context=context)
        assert result["status"] == "error"
        assert result["error"]["code"] == "permission_denied"
        assert result["policy"]["decision"] == "deny"
    finally:
        unbind_memory_session(session_id)


def test_update_and_forget_tools_only_stage_visitor_confirmed_proposals(tmp_path, monkeypatch):
    store = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(memory_runtime, "memory_service", store)
    record = store.remember(
        "app", "stable-owner-secret", "Likes concise replies",
        kind="preference", provenance="visitor confirmation", explicit=True, now=100,
    )
    session_id = "memory-change-session"
    bind_memory_session(session_id, "app", "stable-owner-secret")
    sink.open(session_id)
    context = SimpleNamespace(
        session=SimpleNamespace(id=session_id),
        state={"memory_enabled": True},
    )
    try:
        update = _gateway("propose_memory_update")(
            record_id=record.id, content="Prefers detailed replies", tool_context=context,
        )
        assert update["status"] == "success", update
        assert update["data"]["awaiting_confirmation"] is True
        assert store.get_record("app", "stable-owner-secret", record.id).content == "Likes concise replies"

        # The proposal is in ephemeral session state, not persistent storage.
        from app.voice.memory_consent import discard_memory_proposal, pending_memory_proposal
        pending = context.state.get("memory_pending", {})
        assert len(pending) == 1
        update_id = next(iter(pending))
        update_proposal = pending_memory_proposal(context.state, update_id)
        assert update_proposal["operation"] == "update"
        assert update_proposal["record_id"] == record.id
        discard_memory_proposal(context.state, update_id)

        forgotten = _gateway("propose_memory_forget")(
            record_id=record.id, tool_context=context,
        )
        assert forgotten["status"] == "success"
        pending = context.state.get("memory_pending", {})
        forget_id = next(iter(pending))
        forget_proposal = pending_memory_proposal(context.state, forget_id)
        assert forget_proposal["operation"] == "forget"
        assert forget_proposal["record_id"] == record.id
        assert store.get_record("app", "stable-owner-secret", record.id) is not None
    finally:
        sink.close(session_id)
        unbind_memory_session(session_id)


def test_owner_written_memory_is_not_offered_as_a_model_update(tmp_path, monkeypatch):
    store = SQLiteMemoryService(tmp_path / "memory.sqlite3")
    monkeypatch.setattr(memory_runtime, "memory_service", store)
    record = store.remember(
        "app", "stable-owner-secret", "My chosen name is Raghav",
        kind="user_fact", provenance="owner-written panel entry", owner_written=True,
        explicit=True, now=100,
    )
    session_id = "owner-locked-session"
    bind_memory_session(session_id, "app", "stable-owner-secret")
    context = SimpleNamespace(
        session=SimpleNamespace(id=session_id),
        state={"memory_enabled": True},
    )
    try:
        result = _gateway("propose_memory_update")(
            record_id=record.id, content="A different name", tool_context=context,
        )
        assert result["status"] == "error"
        assert result["error"]["code"] == "tool_execution_failed"
        assert store.get_record("app", "stable-owner-secret", record.id).content == record.content
    finally:
        unbind_memory_session(session_id)
