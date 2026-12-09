"""The durable-work database helpers (D-35, #172): one SQLite file for every table that outlives a session.

A leaf: it imports nothing from the voice package. Each durable store creates its own tables and appends them to
`OWNER_TABLES`, so one purge and one "forget this owner" cover them all. The task, approval and pending stores and the
result outbox and visitor-approved handoff notes share the same owner lifecycle.

Owners. A *durable* owner is `owner_key(scope, identity)`: a hash of the host identity, never the identity itself, and only
used while the visitor has switched durable work on (`work_consent`). A *session* owner is `session_owner(session_id)`; it is
never written to disk.
"""
from __future__ import annotations

import hashlib
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

SESSION_PREFIX = "session:"
#: Every durable table with `owner_key` and `expires_at`; purge and forget apply to the full set.
OWNER_TABLES: tuple[str, ...] = ("work_consent", "tasks", "task_inputs", "task_submits", "approvals", "policy_audit", "pending_items", "outbox", "handoff_notes")

_SESSION_OWNERS: dict[str, str] = {}
_SESSION_OWNERS_LOCK = threading.Lock()


def open_db(path: str | Path) -> sqlite3.Connection:
    """One long-lived connection per store (`:memory:` must survive between calls). Autocommit, so `transaction` is explicit.

    # shortcut: sync sqlite on the loop; move to asyncio.to_thread if a write shows up in latency traces."""
    path = str(path)
    if path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=5, check_same_thread=False, isolation_level=None)
    if path != ":memory:":
        db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA foreign_keys=ON")
    return db


@contextmanager
def transaction(db: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    db.execute("BEGIN IMMEDIATE")
    try:
        yield db
    except BaseException:
        db.execute("ROLLBACK")
        raise
    db.execute("COMMIT")


def owner_key(scope: str, identity: str) -> str:
    """The same formula as `memory_service._identity_key`, copied so this module stays a leaf."""
    if not isinstance(scope, str) or not scope.strip() or not isinstance(identity, str) or not identity:
        raise ValueError("A trusted scope and identity are required")
    return hashlib.sha256((scope.strip() + "\0" + identity).encode("utf-8")).hexdigest()


def session_owner(session_id: str) -> str:
    return SESSION_PREFIX + session_id


def is_session_owner(owner: str) -> bool:
    return owner.startswith(SESSION_PREFIX)


def purge_expired(db: sqlite3.Connection, now: float) -> int:
    """Deletes every row past its `expires_at`. Returns how many went."""
    total = 0
    for table in OWNER_TABLES:
        try:
            total += db.execute(f"DELETE FROM {table} WHERE expires_at IS NOT NULL AND expires_at <= ?", (int(now),)).rowcount
        except sqlite3.OperationalError as exc:
            if "no such table" not in str(exc):  # only a table whose store was never opened in this process is skipped
                raise
    return total


def forget_owner(db: sqlite3.Connection, key: str) -> dict[str, int]:
    """Deletes everything the durable store holds for one owner, in one transaction."""
    counts: dict[str, int] = {}
    with transaction(db):
        for table in reversed(OWNER_TABLES):  # inputs before their tasks
            try:
                counts[table] = db.execute(f"DELETE FROM {table} WHERE owner_key = ?", (key,)).rowcount
            except sqlite3.OperationalError as exc:
                if "no such table" not in str(exc):
                    raise
    return counts


# ---- session id -> durable owner, like `bind_memory_session` (the owner never goes into ADK state) ----

def bind_work_session(session_id: str, key: str) -> None:
    with _SESSION_OWNERS_LOCK:
        _SESSION_OWNERS[session_id] = key


def unbind_work_session(session_id: str) -> None:
    with _SESSION_OWNERS_LOCK:
        _SESSION_OWNERS.pop(session_id, None)


def work_owner_for_session(session_id: str) -> str | None:
    with _SESSION_OWNERS_LOCK:
        return _SESSION_OWNERS.get(session_id)
