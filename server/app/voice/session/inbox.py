"""What waits on the visitor: pending cards, approval requests (D-22) and durable result cards in the outbox (D-35).

Only the visitor's own browser messages answer these. No tool, transcript or model text reaches them."""
from __future__ import annotations

import logging
import sqlite3
from typing import Any

from app.voice.approvals import Approvals
from app.voice.outbox import OutboxStore
from app.voice.privacy import redact_text
from app.voice.runtime import is_runtime_id
from app.voice.session.limits import APPROVAL_ID, MAX_PENDING_TEXT, OUTBOX_ID, PENDING_TOKEN
from app.voice.session.ports import SessionHost

logger = logging.getLogger("app.voice.bridge")


def send_pending(host: SessionHost, *, force: bool = False) -> None:
    """Sends the visitor's pending items (a full snapshot) when they have changed since the last send, or always with
    `force` (after an answer, so a refused one puts the card back)."""
    items = host.tasks.pending_items()
    if force or items != host._pending_sent:
        host._pending_sent = items
        host.out.control({"type": "pending_items", "items": items})


def answer_pending(host: SessionHost, event: dict) -> None:
    """The visitor pressed a button on a pending card (`pending_answer` on the wire). Only the visitor can: no tool or
    model text reaches it (D-22). The id and token are checked like any browser input; the engine checks the answer
    against the item's reason, and a stale or wrong one changes nothing. Free text is redacted before the engine sees it."""
    item_id, token, answer = event.get("id"), event.get("token"), event.get("answer")
    if not is_runtime_id(item_id) or not isinstance(token, str) or not PENDING_TOKEN.fullmatch(token) or not isinstance(answer, dict):
        return
    if isinstance(answer.get("text"), str):
        answer = {**answer, "text": redact_text(answer["text"][:MAX_PENDING_TEXT])[0]}
    host.tasks.answer(item_id, token, answer)
    send_pending(host, force=True)


def answer_approval(host: SessionHost, approvals: Approvals, event: dict) -> None:
    """The visitor pressed Approve or Deny (`approval_answer` on the wire). This is the only caller of
    `ApprovalCenter.decide` (D-22): no tool, transcript or model text reaches it. A bad id or type is ignored."""
    request_id, approved = event.get("request_id"), event.get("approved")
    if not isinstance(request_id, str) or not APPROVAL_ID.fullmatch(request_id) or type(approved) is not bool:
        return
    session_id = host.live.session_id
    try:
        center, owner = approvals.target(session_id)
        status = center.decide(request_id, approved=approved, owner_key=owner, session_id=session_id)
    except sqlite3.Error as exc:
        logger.warning("Approval answer failed: %s", type(exc).__name__)
        return
    if status in ("approved", "denied"):
        host.avatar({"kind": "permission", "id": request_id, "state": "granted" if status == "approved" else "denied"})
        host._send_handoff_options()


def send_approval_request(host: SessionHost, approvals: Approvals, request: object) -> None:
    """Forwards a tool's approval request to the page, only if it is a real, open row of this session."""
    request_id = request.get("request_id") if isinstance(request, dict) else None
    label = request.get("tool_label") if isinstance(request, dict) else None
    if not isinstance(request_id, str) or not isinstance(label, str):
        return
    try:
        center, _ = approvals.target(host.live.session_id)
        row = center.get(request_id)
    except sqlite3.Error as exc:
        logger.warning("Approval lookup failed: %s", type(exc).__name__)
        return
    if row is None or row.state != "pending":
        return
    host.out.control({"type": "approval_request", "request_id": row.request_id, "tool_label": label[:80], "risk": row.risk, "expires_at": row.expires_at})
    host.avatar({"kind": "permission", "id": row.request_id, "state": "asking", "topic": label})
    host._send_handoff_options()


def acknowledge_outbox(host: SessionHost, outbox_store: OutboxStore | None, event: dict) -> None:
    event_id = event.get("id")
    if host.work_key is None or outbox_store is None or not isinstance(event_id, str) or not OUTBOX_ID.fullmatch(event_id):
        return
    try:
        outbox_store.acknowledge(host.work_key, event_id)
    except sqlite3.Error as exc:
        logger.warning("Outbox acknowledgement failed: %s", type(exc).__name__)


def deliver_outbox(host: SessionHost, outbox_store: Any) -> None:
    """One pass of the outbox pump: replay durable result cards in order, then retry unacknowledged ones."""
    if host.work_key is None or outbox_store is None:
        return
    try:
        events = outbox_store.due(
            host.work_key,
            force=host._outbox_replay,
            after_seq=host._outbox_cursor if host._outbox_replay else None,
        )
        for event in events:
            host.out.control({"type": "outbox_event", "id": event.id, "card": event.card})
        if host._outbox_replay:
            if events:
                host._outbox_cursor = events[-1].seq
            else:
                # Only an empty page means the ordered replay is drained (a malformed row may be skipped).
                host._outbox_replay = False
    except sqlite3.Error as exc:
        logger.warning("Outbox delivery lookup failed: %s", type(exc).__name__)
