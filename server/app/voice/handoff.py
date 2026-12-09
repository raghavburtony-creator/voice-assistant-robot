"""Visitor-approved one-use handoff selections; identifiers only, never free-form text (D-35, D-37)."""
from __future__ import annotations

import json
import re
import sqlite3
import time
from typing import Callable

from app.voice import work_db

HANDOFF_RETENTION_SECONDS = 24 * 60 * 60
MAX_HANDOFF_SELECTIONS = 4
_TASK_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$")
_DECISION_ID = re.compile(r"^[0-9a-f]{32}$")


def _ids_valid(values: object, pattern: re.Pattern[str]) -> bool:
    return (
        isinstance(values, list)
        and len(values) <= MAX_HANDOFF_SELECTIONS
        and all(isinstance(value, str) and pattern.fullmatch(value) for value in values)
        and len(set(values)) == len(values)
    )


class HandoffStore:
    def __init__(self, db: sqlite3.Connection, *, clock: Callable[[], float] = time.time) -> None:
        self.db = db
        self.clock = clock
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS handoff_notes (
              owner_key TEXT PRIMARY KEY,
              task_ids TEXT NOT NULL,
              decision_ids TEXT NOT NULL,
              created_at INTEGER NOT NULL,
              expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS handoff_expiry ON handoff_notes(expires_at);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    def save(self, owner: str, task_ids: object, decision_ids: object) -> int | None:
        """Replace a visitor-approved selection; only opaque IDs are accepted."""
        if (
            not isinstance(owner, str) or not owner
            or not _ids_valid(task_ids, _TASK_ID) or not _ids_valid(decision_ids, _DECISION_ID)
            or (not task_ids and not decision_ids)
        ):
            return None
        now = self._now()
        expires_at = now + HANDOFF_RETENTION_SECONDS
        with work_db.transaction(self.db):
            self.db.execute(
                "INSERT INTO handoff_notes(owner_key, task_ids, decision_ids, created_at, expires_at) "
                "VALUES(?, ?, ?, ?, ?) ON CONFLICT(owner_key) DO UPDATE SET "
                "task_ids = excluded.task_ids, decision_ids = excluded.decision_ids, "
                "created_at = excluded.created_at, expires_at = excluded.expires_at",
                (owner, json.dumps(task_ids), json.dumps(decision_ids), now, expires_at),
            )
        return expires_at

    def consume(self, owner: str) -> dict[str, list[str]] | None:
        """Atomically return and delete the unexpired selection once for the matching owner."""
        now = self._now()
        with work_db.transaction(self.db):
            row = self.db.execute(
                "SELECT task_ids, decision_ids, expires_at FROM handoff_notes WHERE owner_key = ?", (owner,)
            ).fetchone()
            self.db.execute("DELETE FROM handoff_notes WHERE owner_key = ?", (owner,))
        if row is None or row[2] <= now:
            return None
        try:
            task_ids, decision_ids = json.loads(row[0]), json.loads(row[1])
        except (TypeError, ValueError):
            return None
        if not _ids_valid(task_ids, _TASK_ID) or not _ids_valid(decision_ids, _DECISION_ID):
            return None
        if not task_ids and not decision_ids:
            return None
        return {"task_ids": task_ids, "decision_ids": decision_ids}

    def purge(self) -> int:
        return self.db.execute("DELETE FROM handoff_notes WHERE expires_at <= ?", (self._now(),)).rowcount
