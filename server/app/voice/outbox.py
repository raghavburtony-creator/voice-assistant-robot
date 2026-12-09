"""Durable, owner-scoped delivery of completed task result cards (D-35, D-36, OUT-01)."""
from __future__ import annotations

import json
import sqlite3
import time
import uuid
from dataclasses import dataclass
from typing import Callable

from app.voice import work_db

OUTBOX_RETENTION = 7 * 86400
MAX_PAYLOAD_BYTES = 4096
MAX_BATCH = 20
MAX_BACKOFF_SECONDS = 300


@dataclass(frozen=True)
class OutboxEvent:
    seq: int
    id: str
    card: dict


class OutboxStore:
    def __init__(self, db: sqlite3.Connection, *, clock: Callable[[], float] = time.time) -> None:
        self.db = db
        self.clock = clock
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS outbox (
              seq INTEGER PRIMARY KEY AUTOINCREMENT,
              id TEXT NOT NULL UNIQUE,
              owner_key TEXT NOT NULL,
              task_id TEXT NOT NULL,
              payload TEXT NOT NULL,
              status TEXT NOT NULL CHECK(status IN ('pending', 'sent')),
              attempts INTEGER NOT NULL DEFAULT 0,
              next_attempt_at INTEGER NOT NULL,
              created_at INTEGER NOT NULL,
              sent_at INTEGER,
              expires_at INTEGER NOT NULL,
              UNIQUE(owner_key, task_id)
            );
            CREATE INDEX IF NOT EXISTS outbox_owner_order ON outbox(owner_key, seq);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    @staticmethod
    def _payload(card: object) -> str | None:
        if not isinstance(card, dict) or set(card) - {"title", "body", "code", "follow_ups"}:
            return None
        if not isinstance(card.get("title"), str) or not 1 <= len(card["title"]) <= 80:
            return None
        if not isinstance(card.get("body"), str) or not 1 <= len(card["body"]) <= 600:
            return None
        if "code" in card and (not isinstance(card["code"], str) or len(card["code"]) > 2000):
            return None
        if "follow_ups" in card and (
            not isinstance(card["follow_ups"], list) or len(card["follow_ups"]) > 3
            or any(not isinstance(item, str) or len(item) > 80 for item in card["follow_ups"])
        ):
            return None
        payload = json.dumps(card, ensure_ascii=True, separators=(",", ":"))
        return payload if len(payload.encode("utf-8")) <= MAX_PAYLOAD_BYTES else None

    def enqueue(self, owner: str, task_id: str, card: dict) -> str | None:
        """One stable event id per completed task and owner."""
        if not isinstance(owner, str) or not owner or not isinstance(task_id, str) or not task_id:
            return None
        payload = self._payload(card)
        if payload is None:
            return None
        now = self._now()
        with work_db.transaction(self.db):
            existing = self.db.execute(
                "SELECT id FROM outbox WHERE owner_key = ? AND task_id = ?", (owner, task_id)
            ).fetchone()
            if existing:
                return existing[0]
            event_id = "o-" + uuid.uuid4().hex
            self.db.execute(
                "INSERT INTO outbox(id, owner_key, task_id, payload, status, attempts, next_attempt_at, created_at, expires_at) "
                "VALUES(?, ?, ?, ?, 'pending', 0, ?, ?, ?)",
                (event_id, owner, task_id, payload, now, now, now + OUTBOX_RETENTION),
            )
        return event_id

    def due(
        self, owner: str, *, force: bool = False, limit: int = MAX_BATCH, after_seq: int | None = None,
    ) -> list[OutboxEvent]:
        """Claims an ordered replay batch, or retries only the oldest unacknowledged event.

        Live retry is deliberately head-of-line: a newer event cannot overtake an older one whose retry timer
        has not elapsed. Reconnect replay uses after_seq to page through the complete ordered list in bounded batches.
        """
        now = self._now()
        limit = max(1, min(int(limit), MAX_BATCH))
        claimed: list[OutboxEvent] = []
        if not force:
            # The pump polls every second per connected session. Peek with a plain read and open the write
            # transaction (and the expiry sweep) only when the oldest event is actually due, so an empty or
            # waiting outbox costs no write lock on the shared connection.
            head = self.db.execute(
                "SELECT next_attempt_at FROM outbox WHERE owner_key = ? AND expires_at > ? ORDER BY seq LIMIT 1",
                (owner, now),
            ).fetchone()
            if head is None or head[0] > now:
                return []
        with work_db.transaction(self.db):
            self.db.execute("DELETE FROM outbox WHERE expires_at <= ?", (now,))
            if force:
                rows = self.db.execute(
                    "SELECT seq, id, payload, attempts FROM outbox WHERE owner_key = ? AND expires_at > ? "
                    "AND (? IS NULL OR seq > ?) ORDER BY seq LIMIT ?",
                    (owner, now, after_seq, after_seq, limit),
                ).fetchall()
            else:
                rows = self.db.execute(
                    "SELECT seq, id, payload, attempts, next_attempt_at FROM outbox "
                    "WHERE owner_key = ? AND expires_at > ? ORDER BY seq LIMIT 1",
                    (owner, now),
                ).fetchall()
                if rows and rows[0][4] > now:
                    return []
            for row in rows:
                seq, event_id, payload, attempts = row[:4]
                try:
                    card = json.loads(payload)
                except (TypeError, ValueError):
                    self.db.execute("DELETE FROM outbox WHERE id = ?", (event_id,))
                    continue
                if not isinstance(card, dict) or self._payload(card) is None:
                    # A damaged/obsolete payload must not block later ordered events for this owner.
                    self.db.execute("DELETE FROM outbox WHERE id = ?", (event_id,))
                    continue
                attempts += 1
                delay = min(MAX_BACKOFF_SECONDS, 5 * (2 ** min(attempts - 1, 6)))
                self.db.execute(
                    "UPDATE outbox SET status = 'sent', attempts = ?, sent_at = ?, next_attempt_at = ? WHERE id = ?",
                    (attempts, now, now + delay, event_id),
                )
                claimed.append(OutboxEvent(seq, event_id, card))
        return claimed

    def acknowledge(self, owner: str, event_id: str) -> bool:
        cursor = self.db.execute("DELETE FROM outbox WHERE owner_key = ? AND id = ?", (owner, event_id))
        return cursor.rowcount == 1

    def has_task(self, owner: str, task_id: str) -> bool:
        return self.db.execute("SELECT 1 FROM outbox WHERE owner_key = ? AND task_id = ?", (owner, task_id)).fetchone() is not None
