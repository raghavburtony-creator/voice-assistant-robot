"""Visitor approvals and the policy audit (D-35, #173).

One row per request, bound to a hash of the call's arguments, usable once. A high-risk tool does not run while its row is
pending; the model asks again after the visitor answers. Only `Bridge.browser_to_model` calls `decide` (D-22, checked by
test_architecture.py), on the browser's `approval_answer`: no tool, transcript or model text reaches it.

Two centers share this code. The durable one lives in the work database and is used only while the visitor has durable work
switched on; the other is `:memory:`, so a conversation with the switch off writes no approval or audit row to disk. Rows
expire after 120 s (a session approval) or 24 h (a task approval, #174). At startup session rows expire, and a task approval
that was granted but not used goes back to pending: the visitor must approve it again.

A leaf under the voice package: it imports `work_db` and the record type from `policy` only.
"""
from __future__ import annotations

import hashlib
import json
import logging
import sqlite3
import time
import uuid
from dataclasses import dataclass
from typing import Any, Callable, Literal

from app.voice import work_db
from app.voice.policy import AuthorizationRecord

logger = logging.getLogger(__name__)

SESSION_LIFETIME = 120  # seconds a blocking (session) approval can be answered and used
TASK_LIFETIME = 24 * 3600
AUDIT_RETENTION = 30 * 24 * 3600
AUDIT_KEEP = 1000  # newest rows kept per owner
MAX_OPEN = 8  # pending rows per session or owner; the oldest is expired to make room, so a model cannot fill the table

_COLUMNS = "request_id, tool, risk, context, task_id, state, expires_at"


@dataclass(frozen=True)
class Approval:
    request_id: str
    tool: str
    risk: str
    context: str
    task_id: str | None
    state: str
    expires_at: int


def args_hash(tool: str, arguments: dict[str, Any]) -> str:
    """Binds an approval to one call. `tool_context` is not an argument. Raises ValueError for a value JSON cannot hold, so a
    call whose arguments cannot be bound is never approvable.

    # shortcut: plain sha256, not an HMAC; a low-entropy argument can be brute-forced from the hash, add a server key if an
    # approval ever covers a secret."""
    clean = {k: v for k, v in arguments.items() if k != "tool_context"}
    try:
        text = json.dumps(clean, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    except (TypeError, ValueError) as exc:
        raise ValueError("The arguments cannot be bound to an approval.") from exc
    return hashlib.sha256((tool + "\0" + text).encode("utf-8")).hexdigest()


class ApprovalCenter:
    def __init__(self, path: str, *, clock: Callable[[], float] = time.time) -> None:
        self.clock = clock
        self.db = work_db.open_db(path)
        self.db.executescript(
            """
            CREATE TABLE IF NOT EXISTS approvals (
              request_id TEXT PRIMARY KEY, owner_key TEXT, session_id TEXT, task_id TEXT,
              context TEXT NOT NULL, tool TEXT NOT NULL, args_hash TEXT NOT NULL, risk TEXT NOT NULL, state TEXT NOT NULL,
              created_at INTEGER NOT NULL, decided_at INTEGER, used_at INTEGER, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS approvals_match ON approvals(tool, args_hash, state);
            CREATE TABLE IF NOT EXISTS policy_audit (
              seq INTEGER PRIMARY KEY AUTOINCREMENT, owner_key TEXT NOT NULL, request_id TEXT NOT NULL,
              tool TEXT NOT NULL, decision TEXT NOT NULL, risk TEXT NOT NULL, outcome TEXT NOT NULL,
              created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS policy_audit_owner ON policy_audit(owner_key, seq DESC);
            """
        )

    def _now(self) -> int:
        return int(self.clock())

    @staticmethod
    def _who(owner_key: str | None, session_id: str | None, task_id: str | None) -> tuple[str, tuple[str, ...]]:
        """The SQL that matches a row to its caller. A session approval is bound to its session; a task approval (#174) to its
        owner and task. A caller with neither matches nothing."""
        parts: list[tuple[str, str]] = [
            (col, val) for col, val in (("owner_key", owner_key), ("session_id", session_id), ("task_id", task_id)) if val
        ]
        if not parts:
            return "0", ()
        return " AND ".join(f"{col} = ?" for col, _ in parts), tuple(val for _, val in parts)

    def request(
        self, *, tool: str, arguments: dict[str, Any], risk: str, owner_key: str | None = None,
        session_id: str | None = None, task_id: str | None = None, context: Literal["session", "task"],
    ) -> Approval:
        """Opens an approval for this exact call, or returns the one already open for it."""
        digest = args_hash(tool, arguments)
        now = self._now()
        where, params = self._who(owner_key, session_id, task_id)
        with work_db.transaction(self.db):
            work_db.purge_expired(self.db, now)  # the memory center is never swept elsewhere
            row = self.db.execute(
                f"SELECT {_COLUMNS} FROM approvals WHERE state = 'pending' AND expires_at > ? AND tool = ? AND args_hash = ? AND {where}",
                (now, tool, digest, *params),
            ).fetchone()
            if row is not None:
                return Approval(*row)
            if where != "0":  # keep the newest MAX_OPEN - 1 pending rows, so the one inserted below makes MAX_OPEN
                self.db.execute(
                    "UPDATE approvals SET state = 'expired' WHERE request_id IN (SELECT request_id FROM approvals "
                    f"WHERE state = 'pending' AND {where} ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)",
                    (*params, MAX_OPEN - 1),
                )
            request_id = uuid.uuid4().hex
            expires = now + (SESSION_LIFETIME if context == "session" else TASK_LIFETIME)
            self.db.execute(
                "INSERT INTO approvals(request_id, owner_key, session_id, task_id, context, tool, args_hash, risk, state, "
                "created_at, expires_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
                (request_id, owner_key, session_id, task_id, context, tool, digest, risk, now, expires),
            )
        return Approval(request_id, tool, risk, context, task_id, "pending", expires)

    def decide(
        self, request_id: str, *, approved: bool, owner_key: str | None = None, session_id: str | None = None,
    ) -> Literal["approved", "denied", "expired", "not_found"]:
        """The visitor's answer. Only a pending row of this session (or this owner) takes one."""
        now = self._now()
        with work_db.transaction(self.db):
            row = self.db.execute(
                "SELECT state, expires_at FROM approvals WHERE request_id = ? AND (session_id = ? OR (owner_key IS NOT NULL AND owner_key = ?))",
                (request_id, session_id, owner_key),
            ).fetchone()
            if row is None or row[0] != "pending":
                return "not_found"
            if row[1] <= now:
                self.db.execute("UPDATE approvals SET state = 'expired' WHERE request_id = ?", (request_id,))
                return "expired"
            state = "approved" if approved else "denied"
            self.db.execute("UPDATE approvals SET state = ?, decided_at = ? WHERE request_id = ?", (state, now, request_id))
        return state  # type: ignore[return-value]

    def consume(
        self, *, tool: str, arguments: dict[str, Any], owner_key: str | None = None, session_id: str | None = None,
        task_id: str | None = None,
    ) -> bool:
        """Allow-once: True for one approved, unused, unexpired row bound to this caller, tool and argument hash. A changed
        argument matches nothing and leaves the approved row as it was."""
        digest = args_hash(tool, arguments)
        now = self._now()
        where, params = self._who(owner_key, session_id, task_id)
        with work_db.transaction(self.db):
            row = self.db.execute(
                f"SELECT request_id FROM approvals WHERE state = 'approved' AND used_at IS NULL AND expires_at > ? AND tool = ? "
                f"AND args_hash = ? AND {where} ORDER BY created_at LIMIT 1",
                (now, tool, digest, *params),
            ).fetchone()
            if row is None:
                return False
            self.db.execute("UPDATE approvals SET state = 'used', used_at = ? WHERE request_id = ?", (now, row[0]))
        return True

    def get(self, request_id: str) -> Approval | None:
        row = self.db.execute(f"SELECT {_COLUMNS} FROM approvals WHERE request_id = ?", (request_id,)).fetchone()
        return Approval(*row) if row else None

    def open_for(self, *, owner_key: str | None = None, session_id: str | None = None) -> list[Approval]:
        where, params = self._who(owner_key, session_id, None)
        rows = self.db.execute(
            f"SELECT {_COLUMNS} FROM approvals WHERE state = 'pending' AND expires_at > ? AND {where} ORDER BY created_at, rowid",
            (self._now(), *params),
        ).fetchall()
        return [Approval(*r) for r in rows]

    def end_session(self, session_id: str) -> None:
        """A session approval cannot outlive its session."""
        self.db.execute(
            "UPDATE approvals SET state = 'expired' WHERE session_id = ? AND context = 'session' AND state IN ('pending', 'approved')",
            (session_id,),
        )

    def on_start(self) -> None:
        with work_db.transaction(self.db):
            self.db.execute("UPDATE approvals SET state = 'expired' WHERE context = 'session' AND state IN ('pending', 'approved')")
            self.db.execute(
                "UPDATE approvals SET state = 'pending', decided_at = NULL WHERE context = 'task' AND state = 'approved' AND used_at IS NULL"
            )
            work_db.purge_expired(self.db, self._now())

    def audit(self, owner_key: str, record: AuthorizationRecord) -> None:
        """Tool, decision, risk, outcome and time. Never the scope or the arguments."""
        now = self._now()
        with work_db.transaction(self.db):
            self.db.execute(
                "INSERT INTO policy_audit(owner_key, request_id, tool, decision, risk, outcome, created_at, expires_at) "
                "VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
                (owner_key, record.request_id, record.tool, record.decision, record.risk_level, record.execution_status, now, now + AUDIT_RETENTION),
            )
            self.db.execute(
                "DELETE FROM policy_audit WHERE owner_key = ? AND seq <= (SELECT seq FROM policy_audit WHERE owner_key = ? "
                "ORDER BY seq DESC LIMIT 1 OFFSET ?)",
                (owner_key, owner_key, AUDIT_KEEP),
            )

    def audit_rows(self, owner_key: str) -> list[tuple[str, str, str, str, str]]:
        """(tool, decision, risk, outcome, request_id), oldest first. For tests and a later audit view."""
        return self.db.execute(
            "SELECT tool, decision, risk, outcome, request_id FROM policy_audit WHERE owner_key = ? ORDER BY seq", (owner_key,)
        ).fetchall()

    def close(self) -> None:
        try:
            self.db.close()
        except sqlite3.Error:
            pass


class Approvals:
    """Picks the center for a session: the durable one for a session whose visitor switched durable work on, else the memory
    one. The policy engine and the bridge talk to this, never to a center directly."""

    def __init__(self, path: str | None) -> None:
        self.ephemeral = ApprovalCenter(":memory:")
        self.durable: ApprovalCenter | None = None
        if path is not None:
            try:
                self.durable = ApprovalCenter(path)
            except (sqlite3.Error, OSError) as exc:  # a corrupt store must not stop the server booting; approvals are then session-only
                logger.error("Durable approvals unavailable, approvals are session-only: %s", type(exc).__name__)

    def target(self, session_id: str) -> tuple[ApprovalCenter, str | None]:
        owner = work_db.work_owner_for_session(session_id)
        if owner is not None and self.durable is not None:
            return self.durable, owner
        return self.ephemeral, None

    def start(self) -> None:
        for center in (self.ephemeral, self.durable):
            if center is not None:
                try:
                    center.on_start()
                except sqlite3.Error as exc:
                    logger.error("Approval recovery failed: %s", type(exc).__name__)

    def end_session(self, session_id: str) -> None:
        for center in (self.ephemeral, self.durable):
            if center is not None:
                try:
                    center.end_session(session_id)
                except sqlite3.Error as exc:
                    logger.warning("Approval cleanup failed: %s", type(exc).__name__)

    def audit(self, session_id: str, record: AuthorizationRecord) -> None:
        """Written to disk only while the visitor's work consent is on (D-35); otherwise the session list is all there is."""
        center, owner = self.target(session_id)
        if owner is not None and center is self.durable:
            center.audit(owner, record)

