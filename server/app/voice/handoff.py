"""Visitor-approved, one-use handoff notes for a later web voice session (D-35, CTX-01).

Only the short text the visitor explicitly saves is stored. No transcripts, tool results, page snapshots, typed form values,
identity values or provider resumption handles are written here. The hashed owner key and retention lifecycle are shared
with durable work.
"""
from __future__ import annotations

import sqlite3
import time
from typing import Callable

from app.voice import work_db

HANDOFF_RETENTION_SECONDS = 24 * 60 * 60
MAX_HANDOFF_CHARS = 600


class HandoffStore:
    def __init__(self, db: sqlite3.Connection, *, clock: Callable[[], float] = time.time) -> None:
        self.db = db
        self.clock = clock
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS handoff_notes (
              owner_key TEXT PRIMARY KEY,
              note TEXT NOT NULL,
              created_at INTEGER NOT NULL,
              expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS handoff_expiry ON handoff_notes(expires_at);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    def save(self, owner: str, note: str) -> int | None:
        """Replace the owner's pending note. Returns its expiry, or None for invalid input."""
        if not isinstance(owner, str) or not owner or not isinstance(note, str):
            return None
        note = note.strip()
        if not 1 <= len(note) <= MAX_HANDOFF_CHARS:
            return None
        now = self._now()
        expires_at = now + HANDOFF_RETENTION_SECONDS
        with work_db.transaction(self.db):
            self.db.execute(
                "INSERT INTO handoff_notes(owner_key, note, created_at, expires_at) VALUES(?, ?, ?, ?) "
                "ON CONFLICT(owner_key) DO UPDATE SET note = excluded.note, created_at = excluded.created_at, expires_at = excluded.expires_at",
                (owner, note, now, expires_at),
            )
        return expires_at

    def consume(self, owner: str) -> str | None:
        """Atomically return and delete the unexpired note once for the matching owner."""
        now = self._now()
        with work_db.transaction(self.db):
            row = self.db.execute(
                "SELECT note, expires_at FROM handoff_notes WHERE owner_key = ?", (owner,)
            ).fetchone()
            self.db.execute("DELETE FROM handoff_notes WHERE owner_key = ?", (owner,))
        if row is None or row[1] <= now:
            return None
        return row[0]

    def purge(self) -> int:
        return self.db.execute("DELETE FROM handoff_notes WHERE expires_at <= ?", (self._now(),)).rowcount
