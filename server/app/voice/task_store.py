"""SQLite rows for durable background work (D-35, #172): consent, tasks and task inputs.

The engine (`tasks.py`) keeps live tasks in memory and writes each durable task through to here on every step, so a restart
can read them back. A row holds closed fields only: the kind, a server label, the spec (closed keys per kind), the state, a
one-line result, and times. Never a transcript, a note or an exception's text. Retention is fixed in code (Q-14, D-35):
a task and its inputs last 30 days, the consent row 365 days from the owner's last visit.

An input is the AnyModelBot `run_inputs` idea: a worker reads it (`delivered_at`) and then acknowledges it (`taken_at`).
Only an untaken input is ever delivered again.
"""
from __future__ import annotations

import json
import sqlite3
import time
import uuid
from typing import Any, Callable

from app.voice import work_db
from app.voice.tasks import TASK_RETENTION


CONSENT_RETENTION = 365 * 86400
MAX_INPUTS_PER_TASK = 16
MAX_INPUT_BYTES = 1024

_TASK_COLUMNS = (
    "id", "owner_key", "kind", "title", "card_title", "spec", "state", "reason", "priority", "progress", "attempts",
    "stage", "result", "cancellable", "created_at", "updated_at", "expires_at",
)


class SQLiteTaskStore:
    def __init__(self, path: str, *, clock: Callable[[], float] = time.time) -> None:
        self.clock = clock
        self.db = work_db.open_db(path)
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS work_consent (
              owner_key TEXT PRIMARY KEY, enabled_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS tasks (
              seq INTEGER PRIMARY KEY AUTOINCREMENT,
              id TEXT NOT NULL UNIQUE,
              owner_key TEXT NOT NULL,
              kind TEXT NOT NULL,
              title TEXT NOT NULL,
              card_title TEXT,
              spec TEXT NOT NULL,
              state TEXT NOT NULL,
              reason TEXT,
              priority TEXT NOT NULL,
              progress REAL NOT NULL DEFAULT 0,
              attempts INTEGER NOT NULL DEFAULT 0,
              stage TEXT,
              result TEXT,
              cancellable INTEGER NOT NULL DEFAULT 1,
              created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS tasks_owner_state ON tasks(owner_key, state);
            CREATE TABLE IF NOT EXISTS task_inputs (
              seq INTEGER PRIMARY KEY AUTOINCREMENT,
              id TEXT NOT NULL UNIQUE,
              task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
              owner_key TEXT NOT NULL,
              kind TEXT NOT NULL,
              payload TEXT NOT NULL,
              created_at INTEGER NOT NULL, delivered_at INTEGER, taken_at INTEGER, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS task_inputs_task ON task_inputs(task_id, seq);
            CREATE TABLE IF NOT EXISTS task_submits (
              seq INTEGER PRIMARY KEY AUTOINCREMENT, owner_key TEXT NOT NULL,
              created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS task_submits_owner ON task_submits(owner_key, created_at);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    # ---- consent (the one switch, D-35) ----

    def has_consent(self, key: str) -> bool:
        row = self.db.execute("SELECT 1 FROM work_consent WHERE owner_key = ? AND expires_at > ?", (key, self._now())).fetchone()
        return row is not None

    def enable_consent(self, key: str) -> None:
        """Upserts the row and pushes its expiry out: called on every attach, so 365 days counts from the last visit."""
        now = self._now()
        self.db.execute(
            "INSERT INTO work_consent(owner_key, enabled_at, expires_at) VALUES(?, ?, ?) "
            "ON CONFLICT(owner_key) DO UPDATE SET expires_at = excluded.expires_at",
            (key, now, now + CONSENT_RETENTION),
        )

    # ---- tasks ----

    def new_id(self) -> str:
        return "t-" + uuid.uuid4().hex

    def save(self, row: dict[str, Any]) -> None:
        """Inserts or updates one task row by id (`created_at` and `expires_at` are only set on the insert)."""
        now = self._now()
        values = dict(row)
        values.setdefault("created_at", now)
        values["updated_at"] = now
        values.setdefault("expires_at", values["created_at"] + TASK_RETENTION)
        values["spec"] = values["spec"] if isinstance(values["spec"], str) else json.dumps(values["spec"], separators=(",", ":"))
        values["cancellable"] = 1 if values.get("cancellable", True) else 0
        values.setdefault("progress", 0.0)
        values.setdefault("attempts", 0)
        values.setdefault("card_title", None)
        values.setdefault("stage", None)
        values.setdefault("result", None)
        values.setdefault("reason", None)
        columns = ", ".join(_TASK_COLUMNS)
        marks = ", ".join("?" for _ in _TASK_COLUMNS)
        update = ", ".join(f"{c} = excluded.{c}" for c in _TASK_COLUMNS if c not in ("id", "created_at", "expires_at"))
        self.db.execute(
            f"INSERT INTO tasks({columns}) VALUES({marks}) ON CONFLICT(id) DO UPDATE SET {update}",
            tuple(values[c] for c in _TASK_COLUMNS),
        )

    def load_live(self) -> list[dict[str, Any]]:
        """Every unexpired task row, oldest first (the engine reads them back at start)."""
        cursor = self.db.execute(f"SELECT {', '.join(_TASK_COLUMNS)} FROM tasks WHERE expires_at > ? ORDER BY seq", (self._now(),))
        rows = []
        for values in cursor.fetchall():
            row = dict(zip(_TASK_COLUMNS, values))
            try:
                row["spec"] = json.loads(row["spec"])
            except ValueError:
                row["spec"] = {}
            rows.append(row)
        return rows

    def delete_task(self, task_id: str) -> None:
        self.db.execute("DELETE FROM task_inputs WHERE task_id = ?", (task_id,))
        self.db.execute("DELETE FROM tasks WHERE id = ?", (task_id,))

    def count_since(self, key: str, since: int) -> int:
        """Durable submissions by this owner since `since`. Counted apart from `tasks`, so trimming finished rows cannot reset it."""
        return self.db.execute("SELECT COUNT(*) FROM task_submits WHERE owner_key = ? AND created_at >= ?", (key, since)).fetchone()[0]

    def note_submit(self, key: str) -> None:
        now = self._now()
        self.db.execute("INSERT INTO task_submits(owner_key, created_at, expires_at) VALUES(?, ?, ?)", (key, now, now + 86400))

    # ---- inputs ----

    def add_input(self, task_id: str, key: str, kind: str, payload: dict) -> str | None:
        """Stores one input for a task. None when the task is unknown or full (16), or the payload is over 1 KB."""
        text = json.dumps(payload, separators=(",", ":"), ensure_ascii=True)
        task = self.db.execute("SELECT expires_at FROM tasks WHERE id = ? AND owner_key = ?", (task_id, key)).fetchone()
        if task is None or len(text) > MAX_INPUT_BYTES:
            return None
        if self.db.execute("SELECT COUNT(*) FROM task_inputs WHERE task_id = ?", (task_id,)).fetchone()[0] >= MAX_INPUTS_PER_TASK:
            return None
        input_id = "i-" + uuid.uuid4().hex
        self.db.execute(
            "INSERT INTO task_inputs(id, task_id, owner_key, kind, payload, created_at, expires_at) VALUES(?, ?, ?, ?, ?, ?, ?)",
            (input_id, task_id, key, kind, text, self._now(), task[0]),
        )
        return input_id

    def untaken(self, task_id: str) -> list[tuple[str, str, dict]]:
        """(id, kind, payload) of every input not yet taken, in the order they came."""
        out = []
        for input_id, kind, payload in self.db.execute(
            "SELECT id, kind, payload FROM task_inputs WHERE task_id = ? AND taken_at IS NULL ORDER BY seq", (task_id,)
        ).fetchall():
            try:
                out.append((input_id, kind, json.loads(payload)))
            except ValueError:
                continue
        return out

    def mark_delivered(self, input_id: str) -> None:
        self.db.execute("UPDATE task_inputs SET delivered_at = ? WHERE id = ?", (self._now(), input_id))

    def mark_taken(self, input_id: str) -> None:
        self.db.execute("UPDATE task_inputs SET taken_at = ? WHERE id = ?", (self._now(), input_id))

    # ---- retention ----

    def purge(self) -> int:
        return work_db.purge_expired(self.db, self._now())

    def forget(self, key: str) -> dict[str, int]:
        return work_db.forget_owner(self.db, key)

    def close(self) -> None:
        try:
            self.db.close()
        except sqlite3.Error:
            pass
