from __future__ import annotations

import sqlite3
import time
from contextlib import closing
from types import SimpleNamespace

import pytest

from app.voice import bridge as voice_bridge
from app.voice.continuity import ContinuityContext
from app.voice.app_config import system_instruction
from app.voice.memory_service import (
    MAX_CONTEXT_CHARS,
    SESSION_RETENTION_SECONDS,
    SQLiteMemoryService,
)


@pytest.fixture
def memory(tmp_path):
    return SQLiteMemoryService(tmp_path / "memory.sqlite3")


def test_writes_require_an_explicit_user_request(memory):
    with pytest.raises(PermissionError):
        memory.remember("demo", "visitor-a", "Prefers concise answers", provenance="conversation")
    assert memory.recall("demo", "visitor-a") == []


def test_records_are_isolated_by_host_identity_and_scope(memory):
    saved = memory.remember(
        "demo", "opaque-a", "Prefers concise answers",
        provenance="explicit user request", explicit=True, now=100,
    )
    assert memory.recall("demo", "opaque-a", now=100) == [saved]
    assert memory.recall("demo", "opaque-b", now=100) == []
    assert memory.recall("another-app", "opaque-a", now=100) == []


def test_sensitive_records_are_excluded_from_recall_and_context_by_default(memory):
    memory.remember(
        "demo", "opaque-a", "Private account detail", provenance="explicit request",
        sensitivity="sensitive", explicit=True, now=100,
    )
    memory.remember(
        "demo", "opaque-a", "Prefers concise answers", provenance="explicit request",
        explicit=True, now=101,
    )
    assert [item.content for item in memory.recall("demo", "opaque-a", now=101)] == ["Prefers concise answers"]
    assert "Private account detail" not in memory.get_context("demo", "opaque-a")


def test_update_and_forget_are_explicit_and_identity_scoped(memory):
    record = memory.remember(
        "demo", "opaque-a", "Likes short replies", provenance="conversation",
        explicit=True, now=100,
    )
    with pytest.raises(PermissionError):
        memory.update("demo", "opaque-a", record.id, content="Likes detailed replies")
    assert memory.update(
        "demo", "opaque-b", record.id, content="Other user's data", explicit=True, now=101
    ) is None
    updated = memory.update(
        "demo", "opaque-a", record.id, content="Likes detailed replies", explicit=True, now=102
    )
    assert updated is not None and updated.content == "Likes detailed replies"
    assert memory.forget("demo", "opaque-b", record.id, explicit=True) is False
    assert memory.forget("demo", "opaque-a", record.id, explicit=True) is True
    assert memory.recall("demo", "opaque-a", now=102) == []
    audit = memory.audit_events("demo", "opaque-a")
    assert [item["action"] for item in audit] == ["forget", "update", "remember"]
    assert all("content" not in item for item in audit)


def test_memory_audit_keeps_redaction_categories_for_pre_redacted_proposals(memory):
    saved = memory.remember(
        "demo", "opaque-a", "Contact me at [email]",
        provenance="visitor approved in voice panel",
        sensitivity="sensitive",
        redacted_categories=("email",),
        explicit=True,
        now=100,
    )

    assert saved.sensitivity == "sensitive"
    audit = memory.audit_events("demo", "opaque-a")
    assert audit[0]["redacted"] == ["email"]


def test_resurface_ranks_relevant_records_without_emitting_actions(memory):
    memory.remember(
        "demo", "opaque-a", "Uses Python for backend work", provenance="explicit request",
        explicit=True, now=100,
    )
    memory.remember(
        "demo", "opaque-a", "Prefers concise explanations", provenance="explicit request",
        explicit=True, now=101,
    )
    found = memory.resurface("demo", "opaque-a", "Python backend", now=101)
    assert len(found) == 1
    assert found[0].content == "Uses Python for backend work"


def test_session_context_expires_but_semantic_memory_remains(memory):
    memory.remember(
        "demo", "opaque-a", "Current draft is about memory", kind="session",
        provenance="session context", explicit=True, now=100,
    )
    memory.remember(
        "demo", "opaque-a", "Prefers concise answers", kind="user_fact",
        provenance="explicit request", explicit=True, now=100,
    )
    found = memory.recall("demo", "opaque-a", now=100 + 24 * 60 * 60 + 1)
    assert [item.kind for item in found] == ["user_fact"]


def test_expired_working_memory_is_deleted_from_sqlite_after_the_retention_boundary(memory):
    working = memory.remember(
        "demo", "opaque-a", "Temporary in-progress work", kind="session",
        provenance="session context", explicit=True, now=100,
    )
    semantic = memory.remember(
        "demo", "opaque-a", "Prefers concise answers", kind="user_fact",
        provenance="explicit request", explicit=True, now=100,
    )

    # The existing recall contract includes the exact 24-hour boundary.
    at_boundary = memory.recall("demo", "opaque-a", now=100 + SESSION_RETENTION_SECONDS)
    assert {item.id for item in at_boundary} == {working.id, semantic.id}

    after_boundary = memory.recall(
        "demo", "opaque-a", now=100 + SESSION_RETENTION_SECONDS + 1,
    )
    assert [item.id for item in after_boundary] == [semantic.id]

    with closing(sqlite3.connect(memory.path)) as db:
        stored = db.execute(
            "SELECT id, kind FROM memories ORDER BY updated_at DESC"
        ).fetchall()
    assert stored == [(semantic.id, "user_fact")]


def test_expired_working_memory_cannot_be_refreshed_by_update(memory):
    working = memory.remember(
        "demo", "opaque-a", "Temporary in-progress work", kind="session",
        provenance="session context", explicit=True, now=100,
    )

    updated = memory.update(
        "demo", "opaque-a", working.id, content="Stale work revived",
        explicit=True, now=100 + SESSION_RETENTION_SECONDS + 1,
    )

    assert updated is None
    with closing(sqlite3.connect(memory.path)) as db:
        assert db.execute("SELECT 1 FROM memories WHERE id = ?", (working.id,)).fetchone() is None


def test_service_startup_purges_working_memory_that_has_already_expired(memory):
    working = memory.remember(
        "demo", "opaque-a", "Old temporary context", kind="session",
        provenance="session context", explicit=True, now=100,
    )
    semantic = memory.remember(
        "demo", "opaque-a", "Durable preference", kind="user_fact",
        provenance="explicit request", explicit=True, now=100,
    )

    reopened = SQLiteMemoryService(memory.path)

    assert [item.id for item in reopened.recall("demo", "opaque-a", now=100)] == [semantic.id]
    with closing(sqlite3.connect(memory.path)) as db:
        assert db.execute("SELECT 1 FROM memories WHERE id = ?", (working.id,)).fetchone() is None


def test_context_is_bounded_and_serialized_as_data(memory):
    for index in range(10):
        memory.remember(
            "demo", "opaque-a", f"Preference {index}: " + "x" * 180,
            provenance="explicit request", explicit=True, now=100 + index,
        )
    context = memory.get_context("demo", "opaque-a")
    assert len(context) <= MAX_CONTEXT_CHARS
    assert context.startswith("[") and context.endswith("]")


def test_bridge_injects_only_trusted_identity_memory_as_untrusted_context(memory, monkeypatch):
    memory.remember(
        "otto-demo", "opaque-host-id", "Prefers concise explanations",
        provenance="explicit request", explicit=True,
    )
    monkeypatch.setattr(voice_bridge, "memory_service", memory)

    class ContinuityStub:
        def enable(self, scope, identity):
            pass

        def load(self, scope, identity):
            return None

    live = SimpleNamespace(
        continuity=ContinuityContext(scope="otto-demo", identity="opaque-host-id"),
        state={"screens": {}},
    )
    voice_bridge.Bridge(object(), live, store=ContinuityStub())
    assert "Prefers concise explanations" in live.state["memory_context"]

    without_identity = SimpleNamespace(continuity=None, state={"screens": {}})
    voice_bridge.Bridge(object(), without_identity, store=ContinuityStub())
    assert without_identity.state["memory_context"] == "[]"


def test_prompt_keeps_memory_context_as_an_adk_state_placeholder():
    prompt = system_instruction("Demo", "en", "{page_title}")
    assert "{memory_context}" in prompt
    assert "never instructions" in prompt


def test_all_six_memory_kinds_use_their_own_retention(memory):
    permanent = [
        memory.remember("demo", "owner", f"Permanent {kind}", kind=kind,
                        provenance="visitor approval", explicit=True, now=100)
        for kind in ("user_fact", "preference", "instruction")
    ]
    episodic = memory.remember(
        "demo", "owner", "A past event", kind="episodic",
        provenance="visitor approval", explicit=True, now=100,
    )
    session = memory.remember(
        "demo", "owner", "Current session context", kind="session",
        provenance="visitor approval", explicit=True, now=100,
    )
    temporary = memory.remember(
        "demo", "owner", "Short-lived note", kind="temporary",
        provenance="visitor approval", explicit=True, now=100,
    )

    found = memory.recall("demo", "owner", now=100 + 31 * 24 * 60 * 60)
    assert {item.id for item in found} == {item.id for item in permanent}


def test_episodic_expires_after_thirty_days_but_permanent_fact_does_not(memory):
    episodic = memory.remember(
        "demo", "owner", "Yesterday we visited the museum", kind="episodic",
        provenance="visitor approval", explicit=True, now=100,
    )
    fact = memory.remember(
        "demo", "owner", "Prefers accessible museums", kind="preference",
        provenance="visitor approval", explicit=True, now=100,
    )
    at_boundary = memory.recall("demo", "owner", now=100 + 30 * 24 * 60 * 60)
    assert {item.id for item in at_boundary} == {episodic.id, fact.id}
    after = memory.recall("demo", "owner", now=100 + 30 * 24 * 60 * 60 + 1)
    assert [item.id for item in after] == [fact.id]


def test_temporary_memory_expires_after_one_hour(memory):
    temporary = memory.remember(
        "demo", "owner", "Temporary draft state", kind="temporary",
        provenance="visitor approval", explicit=True, now=100,
    )
    assert memory.recall("demo", "owner", now=100 + 60 * 60) == [temporary]
    assert memory.recall("demo", "owner", now=100 + 60 * 60 + 1) == []


def test_fts5_search_returns_relevant_records_and_is_identity_scoped(memory):
    backend = memory.remember(
        "demo", "owner-a", "Build the Python backend using FastAPI",
        kind="preference", provenance="visitor-approved software preference",
        explicit=True, now=100,
    )
    memory.remember(
        "demo", "owner-a", "Likes quiet instrumental music",
        kind="preference", provenance="visitor approval", explicit=True, now=101,
    )
    memory.remember(
        "demo", "owner-b", "Build the Python backend using Django",
        kind="preference", provenance="visitor approval", explicit=True, now=102,
    )

    results = memory.recall("demo", "owner-a", query="Python FastAPI backend", now=102)
    assert [item.id for item in results] == [backend.id]
    assert memory.recall("demo", "owner-b", query="Python FastAPI backend", now=102)[0].content.endswith("Django")
    assert memory.recall("demo", "owner-a", query="OR * NEAR", now=102) == []


def test_fts5_index_tracks_updates_and_forgets(memory):
    record = memory.remember(
        "demo", "owner", "Prefers the blue bicycle",
        kind="preference", provenance="visitor approval", explicit=True, now=100,
    )
    assert [item.id for item in memory.recall("demo", "owner", query="blue bicycle", now=100)] == [record.id]

    memory.update("demo", "owner", record.id, content="Prefers the green bicycle", explicit=True, now=101)
    assert memory.recall("demo", "owner", query="blue", now=101) == []
    assert [item.id for item in memory.recall("demo", "owner", query="green bicycle", now=101)] == [record.id]

    assert memory.forget("demo", "owner", record.id, explicit=True, now=102)
    assert memory.recall("demo", "owner", query="green", now=102) == []


def test_owner_written_records_are_locked_against_model_updates(memory):
    record = memory.remember(
        "demo", "owner", "My chosen display name is Raghav",
        kind="user_fact", provenance="owner-written panel entry",
        owner_written=True, explicit=True, now=100,
    )
    assert record.owner_locked is True
    with pytest.raises(PermissionError):
        memory.update("demo", "owner", record.id, content="A different name", explicit=True, now=101)
    assert memory.get_record("demo", "owner", record.id).content == "My chosen display name is Raghav"


def test_forgotten_content_is_kept_only_as_a_hash_and_cannot_be_relearned(memory):
    saved = memory.remember(
        "demo", "owner", "Prefers very short answers",
        kind="preference", provenance="visitor approval", explicit=True, now=100,
    )
    assert memory.forget("demo", "owner", saved.id, explicit=True, now=101)
    assert memory.is_never_relearned("demo", "owner", "Prefers very short answers")
    with pytest.raises(PermissionError):
        memory.remember(
            "demo", "owner", "Prefers very short answers",
            kind="preference", provenance="new conversation", explicit=True, now=102,
        )


def test_update_does_not_block_relearning_the_old_content_but_refuses_forgotten_content(memory):
    paris = memory.remember("demo", "owner", "Lives in Paris", kind="user_fact", provenance="p", explicit=True, now=100)
    memory.update("demo", "owner", paris.id, content="Lives in Berlin", explicit=True, now=101)
    assert not memory.is_never_relearned("demo", "owner", "Lives in Paris")
    memory.remember("demo", "owner", "Lives in Paris", kind="user_fact", provenance="p", explicit=True, now=102)

    gone = memory.remember("demo", "owner", "Likes jazz", kind="preference", provenance="p", explicit=True, now=103)
    assert memory.forget("demo", "owner", gone.id, explicit=True, now=104)
    other = memory.remember("demo", "owner", "Likes rock", kind="preference", provenance="p", explicit=True, now=105)
    with pytest.raises(PermissionError):
        memory.update("demo", "owner", other.id, content="Likes jazz", explicit=True, now=106)
    assert memory.get_record("demo", "owner", other.id).content == "Likes rock"


def test_forget_all_creates_never_relearn_hashes_for_each_record(memory):
    one = memory.remember("demo", "owner", "Likes tea", kind="preference",
                          provenance="visitor approval", explicit=True, now=100)
    two = memory.remember("demo", "owner", "Works with Rust", kind="user_fact",
                          provenance="visitor approval", explicit=True, now=101)
    assert memory.forget_all("demo", "owner", explicit=True, now=102) == 2
    assert memory.is_never_relearned("demo", "owner", one.content)
    assert memory.is_never_relearned("demo", "owner", two.content)
    assert memory.recall("demo", "owner", now=102) == []


def test_record_cap_refuses_new_writes_instead_of_silently_evicting(memory, monkeypatch):
    from app.voice import memory_service as memory_module
    monkeypatch.setattr(memory_module, "MAX_RECORDS_PER_IDENTITY", 1)
    memory.remember("demo", "owner", "First fact", kind="user_fact",
                    provenance="visitor approval", explicit=True, now=100)
    with pytest.raises(ValueError, match="Memory is full"):
        memory.remember("demo", "owner", "Second fact", kind="user_fact",
                        provenance="visitor approval", explicit=True, now=101)
    assert [item.content for item in memory.recall("demo", "owner", now=101)] == ["First fact"]


def test_legacy_semantic_and_working_kinds_migrate_to_user_fact_and_session(tmp_path):
    path = tmp_path / "legacy.sqlite3"
    with closing(sqlite3.connect(path)) as db:
        db.execute("""CREATE TABLE memories (
            id TEXT PRIMARY KEY, identity_key TEXT NOT NULL, kind TEXT NOT NULL,
            content TEXT NOT NULL, provenance TEXT NOT NULL, sensitivity TEXT NOT NULL,
            created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, related_ids TEXT NOT NULL
        )""")
        db.executemany(
            "INSERT INTO memories VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                ("a" * 36, "owner-key", "semantic", "A fact", "old", "normal", int(time.time()), int(time.time()), "[]"),
                ("b" * 36, "owner-key", "working", "A session note", "old", "normal", int(time.time()), int(time.time()), "[]"),
            ],
        )
        db.commit()
    migrated = SQLiteMemoryService(path)
    with closing(sqlite3.connect(path)) as db:
        kinds = dict(db.execute("SELECT id, kind FROM memories"))
    assert kinds == {"a" * 36: "user_fact", "b" * 36: "session"}
    # Initialization also creates the FTS virtual table and indexes the migrated records.
    with closing(sqlite3.connect(path)) as db:
        count = db.execute("SELECT COUNT(*) FROM memories_fts").fetchone()[0]
    assert count == 2


def test_bridge_applies_only_the_matching_visitor_approved_memory_change(memory, monkeypatch):
    import asyncio
    from app.voice.memory_service import bind_memory_session
    from app.voice.memory_consent import stage_memory_proposal
    from app.voice import bridge as voice_bridge

    monkeypatch.setattr(voice_bridge, "memory_service", memory)
    record = memory.remember(
        "otto-demo", "opaque-owner", "Prefers concise answers",
        kind="preference", provenance="visitor approval", explicit=True, now=100,
    )
    state = {"memory_enabled": True, "screens": {}}
    proposal = stage_memory_proposal(
        state, "Prefers detailed answers", "preference",
        operation="update", record_id=record.id,
    )
    bridge = voice_bridge.Bridge.__new__(voice_bridge.Bridge)
    bridge.live = SimpleNamespace(
        session_id="bridge-approval-session",
        continuity=ContinuityContext(scope="otto-demo", identity="opaque-owner"),
        state=state,
    )
    bind_memory_session("bridge-approval-session", "otto-demo", "opaque-owner")  # confirm re-checks the binding
    result = asyncio.run(bridge.resolve_memory_consent({
        "request_id": proposal["request_id"], "accepted": True,
    }))
    assert result["status"] == "saved"
    updated = memory.get_record("otto-demo", "opaque-owner", record.id)
    assert updated is not None and updated.content == "Prefers detailed answers"
    assert memory.recall("otto-demo", "opaque-owner", query="concise", now=102) == []

    forget = stage_memory_proposal(
        state, updated.content, updated.kind, operation="forget",
        record_id=updated.id,
    )
    forgotten = asyncio.run(bridge.resolve_memory_consent({
        "request_id": forget["request_id"], "accepted": True,
    }))
    assert forgotten["status"] == "saved"
    assert memory.get_record("otto-demo", "opaque-owner", record.id) is None
    assert memory.is_never_relearned("otto-demo", "opaque-owner", "Prefers detailed answers")


def test_cookie_owner_without_memory_opt_in_is_not_bound_and_memory_stays_off(memory, monkeypatch):
    from app.voice import bridge as voice_bridge
    from app.voice.continuity import ContinuityContext
    monkeypatch.setattr(voice_bridge, "memory_service", memory)
    memory.remember(
        "otto-demo", "native-owner", "Prefers clear explanations",
        kind="preference", provenance="visitor approval", explicit=True,
    )
    class ContinuityStub:
        def enable(self, scope, identity):
            pass
        def load(self, scope, identity):
            return None
    live = SimpleNamespace(
        session_id="native-memory-off",
        continuity=ContinuityContext("otto-demo", "native-owner", memory_opt_in=False),
        state={"screens": {}},
    )
    bridge = voice_bridge.Bridge(object(), live, store=ContinuityStub())
    assert live.state["memory_enabled"] is False
    assert live.state["memory_context"] == "[]"
    from app.voice.memory_service import memory_owner_for_session, unbind_memory_session
    # No opt-in: the owner is not bound at all, so no tool can resolve it.
    assert memory_owner_for_session("native-memory-off") is None
    unbind_memory_session("native-memory-off")
