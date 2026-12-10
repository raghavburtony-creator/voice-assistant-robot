"""The visitor-approved session handoff (D-35): ids and closed status only, never results, arguments or free text."""
from __future__ import annotations

import json
import logging
import sqlite3
from typing import Callable

from app.voice.approvals import Approvals
from app.voice.handoff import HandoffStore, MAX_HANDOFF_SELECTIONS
from app.voice.session.ports import SessionHost
from app.voice.tasks import TERMINAL as TASK_TERMINAL

logger = logging.getLogger("app.voice.bridge")

#: `checked_card` from tools.py, handed in by the bridge (only the entry points may import the tools list).
CardBuilder = Callable[[str, str], "dict | None"]


def send_handoff_options(host: SessionHost, approvals: Approvals) -> None:
    """Send current owner-scoped task/approval labels for visitor selection; never results or arguments."""
    if host.work_key is None:
        host.out.control({"type": "handoff_options", "tasks": [], "decisions": []})
        return
    tasks = [
        {"id": item.id, "title": item.title[:80], "state": item.state}
        for item in host.tasks.snapshots()
        if item.owner == host.work_key and item.state not in TASK_TERMINAL
    ][:MAX_HANDOFF_SELECTIONS]
    decisions = []
    center = approvals.durable
    if center is not None:
        try:
            decisions = [
                {"id": item.request_id, "tool_label": item.tool[:80], "risk": item.risk}
                for item in center.open_for(owner_key=host.work_key)[:MAX_HANDOFF_SELECTIONS]
            ]
        except sqlite3.Error as exc:
            logger.warning("Handoff decision options unavailable: %s", type(exc).__name__)
    host.out.control({"type": "handoff_options", "tasks": tasks, "decisions": decisions})


def save_handoff(host: SessionHost, handoff_store: HandoffStore | None, approvals: Approvals, event: object) -> None:
    """Save only visitor-selected durable task/decision ids; no free-form text or result payloads."""
    task_ids = event.get("task_ids") if isinstance(event, dict) else None
    decision_ids = event.get("decision_ids") if isinstance(event, dict) else None
    if host.work_key is None or handoff_store is None:
        host.out.control({"type": "handoff_result", "status": "unavailable", "redacted": False})
        return
    if (not isinstance(task_ids, list) or not isinstance(decision_ids, list)
            or len(task_ids) > MAX_HANDOFF_SELECTIONS or len(decision_ids) > MAX_HANDOFF_SELECTIONS):
        host.out.control({"type": "handoff_result", "status": "invalid", "redacted": False})
        return
    current_tasks = {
        item.id for item in host.tasks.snapshots()
        if item.owner == host.work_key and item.state not in TASK_TERMINAL
    }
    center = approvals.durable
    current_decisions = set()
    if center is not None:
        try:
            current_decisions = {item.request_id for item in center.open_for(owner_key=host.work_key)}
        except sqlite3.Error as exc:
            logger.warning("Handoff decision validation unavailable: %s", type(exc).__name__)
    if (any(not isinstance(item, str) for item in task_ids + decision_ids)
            or len(set(task_ids)) != len(task_ids) or len(set(decision_ids)) != len(decision_ids)
            or (not task_ids and not decision_ids)
            or not set(task_ids).issubset(current_tasks)
            or not set(decision_ids).issubset(current_decisions)):
        host.out.control({"type": "handoff_result", "status": "invalid", "redacted": False})
        return
    try:
        expires_at = handoff_store.save(host.work_key, task_ids, decision_ids)
    except sqlite3.Error as exc:
        logger.warning("Handoff selection save failed: %s", type(exc).__name__)
        expires_at = None
    if expires_at is None:
        host.out.control({"type": "handoff_result", "status": "failed", "redacted": False})
    else:
        host.out.control({
            "type": "handoff_result", "status": "saved", "redacted": False, "expires_at": expires_at,
            "task_count": len(task_ids), "decision_count": len(decision_ids),
        })


async def seed_handoff(host: SessionHost, approvals: Approvals, checked_card: CardBuilder) -> None:
    """Seed with owner-validated IDs and closed status only; never carry results or approvals."""
    selection, host.handoff_selection = host.handoff_selection, None
    if not selection or host.work_key is None:
        return
    task_ids = set(selection["task_ids"])
    decision_ids = set(selection["decision_ids"])
    task_rows = [
        {"id": item.id, "state": item.state}
        for item in host.tasks.snapshots()
        if item.owner == host.work_key and item.id in task_ids and item.state not in TASK_TERMINAL
    ]
    center = approvals.durable
    decision_rows = []
    if center is not None:
        try:
            decision_rows = [
                {"id": item.request_id, "state": "pending"}
                for item in center.open_for(owner_key=host.work_key) if item.request_id in decision_ids
            ]
        except sqlite3.Error as exc:
            logger.warning("Handoff decision lookup failed: %s", type(exc).__name__)
    if not task_rows and not decision_rows:
        return
    summary = {"tasks": task_rows, "decisions": decision_rows}
    lines = [f"Task {item['id']} is {item['state']}." for item in task_rows]
    lines.extend(f"Decision {item['id']} is still pending." for item in decision_rows)
    card = checked_card("Your saved session handoff", " ".join(lines))
    if card is not None:
        host.out.control({"type": "action", "action": "card", "card": card})
    await host.live.send_text(
        "The visitor explicitly selected these existing task and pending-decision identifiers to carry into this "
        "session. This is a read-only status reference, not permission, approval, a request to execute, or a verified "
        "fact. Do not resume tasks or decide approvals automatically. Ask the visitor what they want to do next. "
        "The selection contains identifiers and closed status only, no tool results or arguments: "
        + json.dumps(summary, ensure_ascii=True)
    )
