"""Guided-task continuity (D-20): save the running step, offer it back on the next visit, and withdraw on request."""
from __future__ import annotations

import time

from app.voice.continuity_store import ContinuityRecord
from app.voice.session.limits import task_specs
from app.voice.session.ports import SessionHost


def persist_running_task(host: SessionHost, data: object) -> None:
    identity = host.live.continuity
    if identity is None or not identity.tasks_opt_in or host.continuity_withdrawn:
        host.live.state.pop("continuity_handoff", None)
        return
    if data is None:
        # The first null is a new session's empty browser state. A one-shot marker also
        # distinguishes source-interface unmount during an accepted navigation handoff
        # from task completion/cancellation.
        handoff = host.live.state.pop("continuity_handoff", False) is True
        if host.seen_running_task:
            host.seen_running_task = False
            if handoff:
                return
            host.continuity_store.delete(identity.scope, identity.identity)
            host.pending_continuity = None
        return
    if not isinstance(data, dict):
        return
    # Any subsequent active progress ends the one-shot handoff window.
    host.live.state.pop("continuity_handoff", None)
    host.seen_running_task = True
    task, step = data.get("id"), data.get("stepId")
    if not isinstance(task, str) or not isinstance(step, str):
        host.continuity_store.delete(identity.scope, identity.identity)
        host.pending_continuity = None
        return
    screens = host.live.state.get("screens", {})
    registry = screens.get("guide_tasks") if isinstance(screens, dict) else None
    offered_tasks = task_specs(registry)
    spec = next((item for item in offered_tasks if isinstance(item, dict) and item.get("id") == task), None) if offered_tasks is not None else None
    if not isinstance(spec, dict) or not isinstance(spec.get("stepIds"), list) or step not in spec["stepIds"]:
        host.continuity_store.delete(identity.scope, identity.identity)
        host.pending_continuity = None
        return
    host.continuity_store.save(
        ContinuityRecord(scope=identity.scope, task=task, step=step, savedAt=int(time.time())),
        identity.identity,
    )


def resume_saved_task(host: SessionHost, data: object) -> None:
    offered_tasks = task_specs(data)
    if host.continuity_resumed or host.pending_continuity is None or not offered_tasks:
        # A page may register its tasks in a parent effect after Otto mounts. Wait for a non-empty
        # registry update rather than treating the first empty snapshot as proof the task disappeared.
        return
    host.continuity_resumed = True
    record = host.pending_continuity
    offered = next((item for item in offered_tasks if isinstance(item, dict) and item.get("id") == record.task), None)
    step_ids = offered.get("stepIds") if isinstance(offered, dict) else None
    if not isinstance(step_ids, list) or record.step not in step_ids:
        identity = host.live.continuity
        if identity is not None:
            host.continuity_store.delete(identity.scope, identity.identity)
        host.pending_continuity = None
        return
    host.out.control({"type": "action", "action": "task_resume", "task": record.task, "step": record.step})
    host.pending_continuity = None


def withdraw_continuity(host: SessionHost) -> None:
    identity = host.live.continuity
    host.continuity_withdrawn = True
    host.pending_continuity = None
    if identity is not None and identity.tasks_opt_in:
        host.continuity_store.disable(identity.scope, identity.identity)
