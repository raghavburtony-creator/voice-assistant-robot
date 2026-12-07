"""Explicit, identity-scoped memory for Otto, with bounded SQLite FTS retrieval.

Stable owner identities are resolved server-side and are never stored in ADK state.
Every content write/update/forget requires an explicit visitor confirmation.
"""
from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from app.voice.privacy import CATEGORIES, has_placeholder, redact_text

MemoryKind = Literal["user_fact", "preference", "instruction", "episodic", "session", "temporary"]
Sensitivity = Literal["normal", "sensitive"]

MAX_CONTENT_CHARS = 2_000
MAX_PROVENANCE_CHARS = 240
MAX_RECORDS_PER_IDENTITY = 500
MAX_AUDIT_EVENTS_PER_IDENTITY = 1_000
MAX_CONTEXT_CHARS = 1_200
DEFAULT_LIMIT = 20
EPISODIC_RETENTION_SECONDS = 30 * 24 * 60 * 60
SESSION_RETENTION_SECONDS = 24 * 60 * 60
# Compatibility name for older imports; the record kind is now `session`.
WORKING_RETENTION_SECONDS = SESSION_RETENTION_SECONDS
TEMPORARY_RETENTION_SECONDS = 60 * 60
_PERMANENT_KINDS = frozenset({"user_fact", "preference", "instruction"})
_KIND_PRIORITY = {
    "user_fact": 0, "preference": 1, "instruction": 2,
    "episodic": 3, "session": 4, "temporary": 5,
}
_KIND_VALUES = frozenset((*_PERMANENT_KINDS, "episodic", "session", "temporary"))
_SENSITIVITY_VALUES = frozenset({"normal", "sensitive"})
_SEARCH_TOKEN = re.compile(r"[\w'-]+", re.UNICODE)

# A process-local mapping keeps the stable identity out of ADK/browser/model state.
# Tool functions resolve it by the trusted session id injected by ADK.
_SESSION_OWNERS: dict[str, tuple[str, str]] = {}
_SESSION_OWNERS_LOCK = threading.Lock()


def bind_memory_session(session_id: str, scope: str, identity: str) -> None:
    if not isinstance(session_id, str) or not session_id or len(session_id) > 128:
        raise ValueError("A valid live session is required")
    key = _identity_key(scope, identity)
    with _SESSION_OWNERS_LOCK:
        _SESSION_OWNERS[session_id] = (scope.strip(), identity)


def unbind_memory_session(session_id: str) -> None:
    with _SESSION_OWNERS_LOCK:
        _SESSION_OWNERS.pop(session_id, None)


def memory_owner_for_session(session_id: object) -> tuple[str, str] | None:
    if not isinstance(session_id, str):
        return None
    with _SESSION_OWNERS_LOCK:
        return _SESSION_OWNERS.get(session_id)


@dataclass(frozen=True)
class MemoryRecord:
    id: str
    kind: MemoryKind
    content: str
    provenance: str
    sensitivity: Sensitivity
    created_at: int
    updated_at: int
    related_ids: tuple[str, ...]
    owner_locked: bool = False

    def as_dict(self) -> dict:
        return {
            "id": self.id, "kind": self.kind, "content": self.content,
            "provenance": self.provenance, "sensitivity": self.sensitivity,
            "created_at": self.created_at, "updated_at": self.updated_at,
            "related_ids": list(self.related_ids), "owner_locked": self.owner_locked,
        }


def _identity_key(scope: str, identity: str) -> str:
    if not isinstance(scope, str) or not scope.strip() or not isinstance(identity, str) or not identity:
        raise ValueError("A trusted scope and identity are required")
    return hashlib.sha256((scope.strip() + "\0" + identity).encode("utf-8")).hexdigest()


def _clean_text(value: object, cap: int, *, required: bool = True) -> str:
    if not isinstance(value, str):
        raise ValueError("Memory text must be a string")
    cleaned = "".join(" " if ord(ch) < 0x20 and ch not in "\n\t" else ch for ch in value).strip()
    if required and not cleaned:
        raise ValueError("Memory text cannot be empty")
    if len(cleaned) > cap:
        raise ValueError(f"Memory text exceeds {cap} characters")
    return cleaned


def _clean_redacted(value: object, cap: int) -> tuple[str, tuple[str, ...]]:
    text = _clean_text(value, cap)
    text, categories = redact_text(text)
    return _clean_text(text, cap), categories


def _content_hash(value: str) -> str:
    normalized = " ".join(value.casefold().split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _record(row: tuple) -> MemoryRecord:
    related = json.loads(row[8])
    if not isinstance(related, list) or any(not isinstance(item, str) for item in related):
        related = []
    owner_locked = bool(row[9]) if len(row) > 9 else False
    return MemoryRecord(
        id=row[0], kind=row[1], content=row[2], provenance=row[3],
        sensitivity=row[4], created_at=row[5], updated_at=row[6],
        related_ids=tuple(related), owner_locked=owner_locked,
    )


class SQLiteMemoryService:
    """SQLite-backed memory store; every operation uses a short-lived connection."""

    @staticmethod
    def _purge_expired(db: sqlite3.Connection, timestamp: int) -> int:
        cursor = db.execute(
            """DELETE FROM memories WHERE
               (kind = 'episodic' AND created_at < ?)
               OR (kind = 'session' AND updated_at < ?)
               OR (kind = 'temporary' AND updated_at < ?)""",
            (
                timestamp - EPISODIC_RETENTION_SECONDS,
                timestamp - SESSION_RETENTION_SECONDS,
                timestamp - TEMPORARY_RETENTION_SECONDS,
            ),
        )
        return cursor.rowcount

    def __init__(self, path: str | Path) -> None:
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self._connection() as db:
            db.execute(
                """CREATE TABLE IF NOT EXISTS memories (
                    id TEXT PRIMARY KEY,
                    identity_key TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    content TEXT NOT NULL,
                    provenance TEXT NOT NULL,
                    sensitivity TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    related_ids TEXT NOT NULL,
                    owner_locked INTEGER NOT NULL DEFAULT 0
                )"""
            )
            columns = {row[1] for row in db.execute("PRAGMA table_info(memories)")}
            if "owner_locked" not in columns:
                try:
                    db.execute("ALTER TABLE memories ADD COLUMN owner_locked INTEGER NOT NULL DEFAULT 0")
                except sqlite3.OperationalError:
                    # A concurrent starter may have added it first.
                    if "owner_locked" not in {row[1] for row in db.execute("PRAGMA table_info(memories)")}:
                        raise
            # Upgrade the legacy semantic/working kinds without losing user records.
            db.execute("UPDATE memories SET kind = 'user_fact' WHERE kind = 'semantic'")
            db.execute("UPDATE memories SET kind = 'session' WHERE kind = 'working'")
            db.execute("CREATE INDEX IF NOT EXISTS memories_identity_updated ON memories(identity_key, updated_at DESC)")
            db.execute("""CREATE TABLE IF NOT EXISTS memory_audit (
                audit_id TEXT PRIMARY KEY, identity_key TEXT NOT NULL, record_id TEXT NOT NULL,
                action TEXT NOT NULL, provenance TEXT NOT NULL, created_at INTEGER NOT NULL
            )""")
            if "redacted" not in {row[1] for row in db.execute("PRAGMA table_info(memory_audit)")}:
                try:
                    db.execute("ALTER TABLE memory_audit ADD COLUMN redacted TEXT NOT NULL DEFAULT ''")
                except sqlite3.OperationalError:
                    if "redacted" not in {row[1] for row in db.execute("PRAGMA table_info(memory_audit)")}:
                        raise
            db.execute("CREATE INDEX IF NOT EXISTS memory_audit_identity_created ON memory_audit(identity_key, created_at DESC)")
            db.execute("""CREATE TABLE IF NOT EXISTS memory_never_relearn (
                identity_key TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                PRIMARY KEY(identity_key, content_hash)
            )""")
            db.execute(
                "CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(content, provenance, content='memories', content_rowid='rowid')"
            )
            db.executescript("""
                CREATE TRIGGER IF NOT EXISTS memories_fts_ai AFTER INSERT ON memories BEGIN
                    INSERT INTO memories_fts(rowid, content, provenance) VALUES (new.rowid, new.content, new.provenance);
                END;
                CREATE TRIGGER IF NOT EXISTS memories_fts_ad AFTER DELETE ON memories BEGIN
                    INSERT INTO memories_fts(memories_fts, rowid, content, provenance)
                    VALUES ('delete', old.rowid, old.content, old.provenance);
                END;
                CREATE TRIGGER IF NOT EXISTS memories_fts_au AFTER UPDATE OF content, provenance ON memories BEGIN
                    INSERT INTO memories_fts(memories_fts, rowid, content, provenance)
                    VALUES ('delete', old.rowid, old.content, old.provenance);
                    INSERT INTO memories_fts(rowid, content, provenance) VALUES (new.rowid, new.content, new.provenance);
                END;
            """)
            # Rebuild also covers records created before FTS triggers existed.
            db.execute("INSERT INTO memories_fts(memories_fts) VALUES ('rebuild')")
            self._purge_expired(db, int(time.time()))

    def _connect(self):
        return sqlite3.connect(self.path, timeout=5)

    @contextmanager
    def _connection(self):
        db = self._connect()
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def _audit(
        db: sqlite3.Connection, key: str, record_id: str, action: str, provenance: str,
        timestamp: int, redacted: tuple[str, ...] = (),
    ) -> None:
        db.execute(
            "INSERT INTO memory_audit(audit_id, identity_key, record_id, action, provenance, created_at, redacted) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (str(uuid.uuid4()), key, record_id, action, provenance, timestamp, ",".join(redacted)),
        )
        db.execute(
            "DELETE FROM memory_audit WHERE identity_key = ? AND audit_id NOT IN "
            "(SELECT audit_id FROM memory_audit WHERE identity_key = ? ORDER BY created_at DESC LIMIT ?)",
            (key, key, MAX_AUDIT_EVENTS_PER_IDENTITY),
        )

    @staticmethod
    def _explicit(explicit: bool) -> None:
        if explicit is not True:
            raise PermissionError("Memory writes require an explicit user request")

    @staticmethod
    def _remembered_before(db: sqlite3.Connection, key: str, content: str) -> bool:
        return db.execute(
            "SELECT 1 FROM memory_never_relearn WHERE identity_key = ? AND content_hash = ?",
            (key, _content_hash(content)),
        ).fetchone() is not None

    @staticmethod
    def _add_never_relearn(db: sqlite3.Connection, key: str, content: str, timestamp: int) -> None:
        db.execute(
            "INSERT OR IGNORE INTO memory_never_relearn(identity_key, content_hash, created_at) VALUES (?, ?, ?)",
            (key, _content_hash(content), timestamp),
        )

    def is_never_relearned(self, scope: str, identity: str, content: str) -> bool:
        key = _identity_key(scope, identity)
        clean, _ = _clean_redacted(content, MAX_CONTENT_CHARS)
        with self._connection() as db:
            return self._remembered_before(db, key, clean)

    def remember(
        self, scope: str, identity: str, content: str, *,
        kind: MemoryKind = "user_fact", provenance: str,
        sensitivity: Sensitivity = "normal",
        related_ids: tuple[str, ...] | list[str] = (),
        explicit: bool = False,
        owner_written: bool = False,
        redacted_categories: tuple[str, ...] | list[str] = (),
        now: int | None = None,
    ) -> MemoryRecord:
        self._explicit(explicit)
        key = _identity_key(scope, identity)
        if not isinstance(redacted_categories, (tuple, list)) or any(
            not isinstance(category, str) or category not in CATEGORIES for category in redacted_categories
        ):
            raise ValueError("Unsupported redaction category")
        if kind not in _KIND_VALUES or sensitivity not in _SENSITIVITY_VALUES or type(owner_written) is not bool:
            raise ValueError("Unsupported memory kind, sensitivity or owner-written flag")
        clean_content, content_cats = _clean_redacted(content, MAX_CONTENT_CHARS)
        clean_provenance, provenance_cats = _clean_redacted(provenance, MAX_PROVENANCE_CHARS)
        categories = tuple(sorted(set(content_cats) | set(provenance_cats) | set(redacted_categories)))
        if categories:
            sensitivity = "sensitive"
        if not isinstance(related_ids, (tuple, list)) or len(related_ids) > 20 or any(
            not isinstance(item, str) or not re.fullmatch(r"[0-9a-f-]{36}", item) for item in related_ids
        ):
            raise ValueError("Related memory ids are invalid")
        timestamp = int(time.time()) if now is None else now
        record_id = str(uuid.uuid4())
        related_json = json.dumps(list(dict.fromkeys(related_ids)), separators=(",", ":"))
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            if self._remembered_before(db, key, clean_content):
                raise PermissionError("This fact was explicitly forgotten and cannot be learned again.")
            count = db.execute("SELECT COUNT(*) FROM memories WHERE identity_key = ?", (key,)).fetchone()[0]
            if count >= MAX_RECORDS_PER_IDENTITY:
                raise ValueError("Memory is full. The visitor must forget or remove an existing record first.")
            db.execute(
                """INSERT INTO memories
                   (id, identity_key, kind, content, provenance, sensitivity, created_at, updated_at, related_ids, owner_locked)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (record_id, key, kind, clean_content, clean_provenance, sensitivity,
                 timestamp, timestamp, related_json, int(owner_written)),
            )
            self._audit(db, key, record_id, "remember", clean_provenance, timestamp, categories)
        return MemoryRecord(record_id, kind, clean_content, clean_provenance, sensitivity,
                            timestamp, timestamp, tuple(json.loads(related_json)), owner_written)

    def _select_rows(self, db: sqlite3.Connection, key: str, *, kind: MemoryKind | None,
                     include_sensitive: bool, timestamp: int, limit: int,
                     query: str | None = None) -> list[tuple]:
        clauses = ["m.identity_key = ?"]
        params: list[object] = [key]
        if not include_sensitive:
            clauses.append("m.sensitivity = 'normal'")
        if kind is not None:
            clauses.append("m.kind = ?")
            params.append(kind)
        clauses.append("""(m.kind IN ('user_fact','preference','instruction')
                           OR (m.kind = 'episodic' AND m.created_at >= ?)
                           OR (m.kind = 'session' AND m.updated_at >= ?)
                           OR (m.kind = 'temporary' AND m.updated_at >= ?))""")
        params.extend([
            timestamp - EPISODIC_RETENTION_SECONDS,
            timestamp - SESSION_RETENTION_SECONDS,
            timestamp - TEMPORARY_RETENTION_SECONDS,
        ])
        fields = "m.id, m.kind, m.content, m.provenance, m.sensitivity, m.created_at, m.updated_at, m.identity_key, m.related_ids, m.owner_locked"
        if query:
            terms = [term.casefold() for term in _SEARCH_TOKEN.findall(query) if len(term) > 1][:12]
            if not terms:
                return []
            # Quote every token and join with OR; FTS operators/columns cannot be supplied by a model.
            fts_query = " OR ".join(f'"{term.replace(chr(34), chr(34) * 2)}"' for term in dict.fromkeys(terms))
            sql = (
                f"SELECT {fields}, bm25(memories_fts) AS relevance "
                "FROM memories_fts JOIN memories AS m ON m.rowid = memories_fts.rowid "
                "WHERE memories_fts MATCH ? AND " + " AND ".join(clauses) +
                " ORDER BY relevance ASC, m.updated_at DESC LIMIT ?"
            )
            params = [fts_query, *params, limit]
        else:
            sql = (
                f"SELECT {fields} FROM memories AS m WHERE " + " AND ".join(clauses) +
                " ORDER BY CASE m.kind WHEN 'user_fact' THEN 0 WHEN 'preference' THEN 1 "
                "WHEN 'instruction' THEN 2 WHEN 'episodic' THEN 3 WHEN 'session' THEN 4 ELSE 5 END, "
                "m.updated_at DESC LIMIT ?"
            )
            params.append(limit)
        return db.execute(sql, params).fetchall()

    def recall(
        self, scope: str, identity: str, *, query: str | None = None,
        kind: MemoryKind | None = None, include_sensitive: bool = False,
        limit: int = DEFAULT_LIMIT, now: int | None = None,
    ) -> list[MemoryRecord]:
        key = _identity_key(scope, identity)
        if kind is not None and kind not in _KIND_VALUES:
            raise ValueError("Unsupported memory kind")
        if type(include_sensitive) is not bool or type(limit) is not int or not 1 <= limit <= 500:
            raise ValueError("Invalid memory retrieval options")
        if query is not None and (not isinstance(query, str) or len(query) > 500):
            raise ValueError("Invalid memory search query")
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            rows = self._select_rows(
                db, key, kind=kind, include_sensitive=include_sensitive,
                timestamp=timestamp, limit=limit, query=query,
            )
        return [_record(row) for row in rows]

    def get_record(self, scope: str, identity: str, record_id: str, *, include_sensitive: bool = False,
                   now: int | None = None) -> MemoryRecord | None:
        key = _identity_key(scope, identity)
        if not isinstance(record_id, str) or not re.fullmatch(r"[0-9a-f-]{36}", record_id):
            return None
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            row = db.execute(
                """SELECT id, kind, content, provenance, sensitivity, created_at, updated_at,
                          identity_key, related_ids, owner_locked
                   FROM memories WHERE id = ? AND identity_key = ?
                   AND (? OR sensitivity = 'normal')""",
                (record_id, key, int(include_sensitive)),
            ).fetchone()
        return _record(row) if row else None

    def update(
        self, scope: str, identity: str, record_id: str, *,
        content: str | None = None, provenance: str | None = None,
        sensitivity: Sensitivity | None = None,
        related_ids: tuple[str, ...] | list[str] | None = None,
        explicit: bool = False, now: int | None = None,
    ) -> MemoryRecord | None:
        self._explicit(explicit)
        key = _identity_key(scope, identity)
        if not isinstance(record_id, str):
            raise ValueError("Invalid memory id")
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            row = db.execute(
                """SELECT id, kind, content, provenance, sensitivity, created_at, updated_at,
                          identity_key, related_ids, owner_locked
                   FROM memories WHERE id = ? AND identity_key = ?""",
                (record_id, key),
            ).fetchone()
            if row is None:
                return None
            current = _record(row)
            if current.owner_locked:
                raise PermissionError("Owner-written memories cannot be changed by the model.")
            categories: tuple[str, ...] = ()
            new_content, new_provenance = current.content, current.provenance
            if content is not None:
                new_content, content_cats = _clean_redacted(content, MAX_CONTENT_CHARS)
                categories += content_cats
            if provenance is not None:
                new_provenance, provenance_cats = _clean_redacted(provenance, MAX_PROVENANCE_CHARS)
                categories += provenance_cats
            categories = tuple(sorted(set(categories)))
            new_sensitivity = current.sensitivity if sensitivity is None else sensitivity
            if new_sensitivity not in _SENSITIVITY_VALUES:
                raise ValueError("Unsupported memory sensitivity")
            if categories or has_placeholder(new_content) or has_placeholder(new_provenance):
                new_sensitivity = "sensitive"
            new_related = current.related_ids if related_ids is None else tuple(related_ids)
            if len(new_related) > 20 or any(
                not isinstance(item, str) or not re.fullmatch(r"[0-9a-f-]{36}", item) for item in new_related
            ):
                raise ValueError("Related memory ids are invalid")
            related_json = json.dumps(list(dict.fromkeys(new_related)), separators=(",", ":"))
            if content is not None and self._remembered_before(db, key, new_content):
                raise PermissionError("This fact was explicitly forgotten and cannot be learned again.")
            db.execute(
                """UPDATE memories SET content=?, provenance=?, sensitivity=?, updated_at=?, related_ids=?
                   WHERE id=? AND identity_key=?""",
                (new_content, new_provenance, new_sensitivity, timestamp, related_json, record_id, key),
            )
            self._audit(db, key, record_id, "update", new_provenance, timestamp, categories)
        return MemoryRecord(record_id, current.kind, new_content, new_provenance, new_sensitivity,
                            current.created_at, timestamp, tuple(json.loads(related_json)), current.owner_locked)

    def forget(
        self, scope: str, identity: str, record_id: str, *,
        explicit: bool = False, provenance: str = "explicit user request", now: int | None = None,
    ) -> bool:
        self._explicit(explicit)
        key = _identity_key(scope, identity)
        clean_provenance, _ = _clean_redacted(provenance, MAX_PROVENANCE_CHARS)
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            row = db.execute(
                "SELECT content FROM memories WHERE id = ? AND identity_key = ?", (record_id, key)
            ).fetchone()
            if row is None:
                return False
            self._add_never_relearn(db, key, row[0], timestamp)
            db.execute("DELETE FROM memories WHERE id = ? AND identity_key = ?", (record_id, key))
            self._audit(db, key, record_id, "forget", clean_provenance, timestamp)
            return True

    def forget_all(self, scope: str, identity: str, *, explicit: bool = False, now: int | None = None) -> int:
        """Delete every record and retain only hashes so forgotten facts are never learned again."""
        self._explicit(explicit)
        key = _identity_key(scope, identity)
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            rows = db.execute("SELECT content FROM memories WHERE identity_key = ?", (key,)).fetchall()
            for row in rows:
                self._add_never_relearn(db, key, row[0], timestamp)
            count = db.execute("DELETE FROM memories WHERE identity_key = ?", (key,)).rowcount
            self._audit(db, key, "*", "forget_all", f"count={count}", timestamp)
        return count

    def forget_identity_data(self, scope: str, identity: str, *, explicit: bool = False,
                             now: int | None = None) -> tuple[int, int]:
        """Remove records and hash-only never-relearn markers when the owner identity is withdrawn.

        Metadata-only memory audit rows deliberately survive. This is distinct from forget_all(),
        which retains the one-way exclusion hashes so a forgotten fact is not silently re-added.
        """
        self._explicit(explicit)
        key = _identity_key(scope, identity)
        timestamp = int(time.time()) if now is None else now
        with self._connection() as db:
            self._purge_expired(db, timestamp)
            records = db.execute("DELETE FROM memories WHERE identity_key = ?", (key,)).rowcount
            markers = db.execute("DELETE FROM memory_never_relearn WHERE identity_key = ?", (key,)).rowcount
            self._audit(db, key, "*", "forget_all", f"count={records}", timestamp)
        return records, markers

    def audit_events(self, scope: str, identity: str, *, limit: int = 100) -> list[dict]:
        key = _identity_key(scope, identity)
        if type(limit) is not int or not 1 <= limit <= 500:
            raise ValueError("Invalid audit limit")
        with self._connection() as db:
            self._purge_expired(db, int(time.time()))
            rows = db.execute(
                "SELECT record_id, action, provenance, created_at, redacted FROM memory_audit "
                "WHERE identity_key = ? ORDER BY created_at DESC LIMIT ?", (key, limit)
            ).fetchall()
        return [
            {"record_id": row[0], "action": row[1], "provenance": row[2], "created_at": row[3],
             "redacted": [item for item in row[4].split(",") if item]}
            for row in rows
        ]

    def resurface(self, scope: str, identity: str, query: str, *, limit: int = 5,
                  now: int | None = None) -> list[MemoryRecord]:
        return self.recall(scope, identity, query=query, limit=limit, now=now)

    def get_context(self, scope: str, identity: str, *, query: str | None = None,
                    limit: int = 8) -> str:
        records = self.recall(scope, identity, query=query, limit=limit)
        if query is not None:
            # Matches lead, but the standing records stay: a query that matches nothing must not wipe them.
            seen = {item.id for item in records}
            records += [item for item in self.recall(scope, identity, limit=limit) if item.id not in seen]
            records = records[:limit]
        payload = json.dumps(
            [{"kind": item.kind, "content": item.content, "provenance": item.provenance}
             for item in records],
            ensure_ascii=True, separators=(",", ":"),
        )
        if len(payload) <= MAX_CONTEXT_CHARS:
            return payload
        bounded = []
        for item in records:
            candidate = bounded + [{"kind": item.kind, "content": item.content, "provenance": item.provenance}]
            encoded = json.dumps(candidate, ensure_ascii=True, separators=(",", ":"))
            if len(encoded) > MAX_CONTEXT_CHARS:
                break
            bounded = candidate
        return json.dumps(bounded, ensure_ascii=True, separators=(",", ":"))
