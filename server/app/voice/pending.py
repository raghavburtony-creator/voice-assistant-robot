"""Pending items (D-35, #174): work that needs the visitor, as a row the page shows as a text card.

A worker that cannot go on (`TaskContext.ask`) opens one item and its task moves to `needs_you`. The item carries a reason
(`approval`, `input`, `confirmation` or `retry`), a short action label, a risk, an expiry and a one-use resume token. Only the
token's hash is stored. The page sends the token back with the answer; an item takes one answer, then it is `answered`.

A durable owner's items live in the work database (the same connection as its tasks). A session owner's live in a separate
`:memory:` connection, so a conversation with the durable-work switch off writes nothing to disk. A leaf: it imports nothing
from the voice package.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
import sqlite3
import time
import uuid
from dataclasses import dataclass
from typing import Callable, Literal

#: The only reasons an item may have (the Q-14 / D-35 list).
REASONS = frozenset({"approval", "input", "confirmation", "retry"})
RISKS = frozenset({"low", "medium", "high"})
MIN_LIFETIME = 60
MAX_LIFETIME = 24 * 3600
#: Open items per owner: one per active task (`MAX_ACTIVE` in tasks.py).
MAX_OPEN = 4
ACTION_CHARS = 80

AnswerStatus = Literal["ok", "not_found", "bad_token", "already_answered", "expired"]

_COLUMNS = "id, owner_key, task_id, reason, action, risk, approval_request_id, expires_at"


@dataclass(frozen=True)
class PendingItem:
    id: str
    owner: str
    task_id: str
    reason: str
    action: str
    risk: str
    approval_request_id: str | None
    expires_at: int


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class PendingStore:
    def __init__(self, db: sqlite3.Connection, *, clock: Callable[[], float] = time.time) -> None:
        self.db = db
        self.clock = clock
        # No foreign key: the session owner's connection has no `tasks` table. The engine cancels an item when its task ends.
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS pending_items (
              id TEXT PRIMARY KEY, owner_key TEXT NOT NULL, task_id TEXT NOT NULL,
              reason TEXT NOT NULL, action TEXT NOT NULL, risk TEXT NOT NULL, approval_request_id TEXT,
              token_hash TEXT NOT NULL, state TEXT NOT NULL,
              created_at INTEGER NOT NULL, answered_at INTEGER, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS pending_owner_state ON pending_items(owner_key, state);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    def open(
        self, *, owner: str, task_id: str, reason: str, action: str, risk: str, expires_in: float,
        approval_request_id: str | None = None,
    ) -> tuple[PendingItem, str] | None:
        """Opens an item for a task and returns it with its raw token. None when the values are not allowed or the owner
        already has `MAX_OPEN` open. The lifetime is clamped to 60 s .. 24 h. A task has at most one open item."""
        if reason not in REASONS or risk not in RISKS or not isinstance(action, str) or not action.strip():
            return None
        try:
            lifetime = int(min(max(float(expires_in), MIN_LIFETIME), MAX_LIFETIME))
        except (TypeError, ValueError, OverflowError):
            lifetime = MAX_LIFETIME
        now = self._now()
        if self.db.execute("SELECT 1 FROM pending_items WHERE task_id = ? AND state = 'open'", (task_id,)).fetchone():
            return None
        if self.db.execute("SELECT COUNT(*) FROM pending_items WHERE owner_key = ? AND state = 'open'", (owner,)).fetchone()[0] >= MAX_OPEN:
            return None
        item_id, token = "p-" + uuid.uuid4().hex, secrets.token_urlsafe(16)
        item = PendingItem(item_id, owner, task_id, reason, " ".join(action.split())[:ACTION_CHARS], risk, approval_request_id, now + lifetime)
        self.db.execute(
            "INSERT INTO pending_items(id, owner_key, task_id, reason, action, risk, approval_request_id, token_hash, state, created_at, expires_at) "
            "VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
            (item.id, owner, task_id, item.reason, item.action, risk, approval_request_id, _hash(token), now, item.expires_at),
        )
        return item, token

    def get(self, item_id: str, owner: str) -> PendingItem | None:
        row = self.db.execute(f"SELECT {_COLUMNS} FROM pending_items WHERE id = ? AND owner_key = ?", (item_id, owner)).fetchone()
        return PendingItem(*row) if row else None

    def check(self, item_id: str, token: str, *, owner: str) -> AnswerStatus:
        """What `answer` would say, without changing anything."""
        row = self.db.execute("SELECT token_hash, state, expires_at FROM pending_items WHERE id = ? AND owner_key = ?", (item_id, owner)).fetchone()
        if row is None:
            return "not_found"
        digest, state, expires_at = row
        if not isinstance(token, str) or not hmac.compare_digest(_hash(token), digest):
            return "bad_token"
        if state == "answered":
            return "already_answered"
        if state != "open" or expires_at <= self._now():
            return "expired"
        return "ok"

    def answer(self, item_id: str, token: str, *, owner: str) -> AnswerStatus:
        """Takes the one answer an item allows. The token is compared in constant time."""
        status = self.check(item_id, token, owner=owner)
        if status == "ok":
            self.db.execute("UPDATE pending_items SET state = 'answered', answered_at = ? WHERE id = ?", (self._now(), item_id))
        return status

    def reissue(self, item_id: str) -> str | None:
        """A new token for an open item, for a page that attaches after a restart (only the hash is stored)."""
        token = secrets.token_urlsafe(16)
        cursor = self.db.execute("UPDATE pending_items SET token_hash = ? WHERE id = ? AND state = 'open'", (_hash(token), item_id))
        return token if cursor.rowcount else None

    def list_open(self, owner: str) -> list[PendingItem]:
        rows = self.db.execute(
            f"SELECT {_COLUMNS} FROM pending_items WHERE owner_key = ? AND state = 'open' AND expires_at > ? ORDER BY created_at, rowid",
            (owner, self._now()),
        ).fetchall()
        return [PendingItem(*r) for r in rows]

    def open_for_task(self, task_id: str) -> PendingItem | None:
        row = self.db.execute(f"SELECT {_COLUMNS} FROM pending_items WHERE task_id = ? AND state = 'open'", (task_id,)).fetchone()
        return PendingItem(*row) if row else None

    def expire_due(self, now: float) -> list[PendingItem]:
        """Marks every open item past its expiry `expired` and returns them, so their tasks can be failed."""
        rows = self.db.execute(f"SELECT {_COLUMNS} FROM pending_items WHERE state = 'open' AND expires_at <= ?", (int(now),)).fetchall()
        if rows:
            self.db.execute("UPDATE pending_items SET state = 'expired' WHERE state = 'open' AND expires_at <= ?", (int(now),))
        return [PendingItem(*r) for r in rows]

    def cancel_for_task(self, task_id: str) -> None:
        self.db.execute("UPDATE pending_items SET state = 'cancelled' WHERE task_id = ? AND state = 'open'", (task_id,))

    def purge(self, now: float) -> None:
        """For the `:memory:` store, which `work_db.purge_expired` never sees."""
        self.db.execute("DELETE FROM pending_items WHERE expires_at <= ? AND state != 'open'", (int(now),))
