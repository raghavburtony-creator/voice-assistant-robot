"""The visitor's Memory panel (D-26, D-34): confirm a proposal, list, switch on or off, forget one or all.

Every function takes the process's memory service from the bridge, so a test that swaps the bridge's `memory_service` still
reaches these paths."""
from __future__ import annotations

import asyncio
from dataclasses import replace
import logging
from typing import Any

from app.voice import work_db
from app.voice.continuity import ContinuityContext
from app.voice.forget import forget_identity
from app.voice.memory_consent import PENDING_MEMORY_KEY, consume_memory_proposal
from app.voice.memory_service import bind_memory_session, memory_owner_for_session, unbind_memory_session
from app.voice.session.ports import SessionHost
from app.voice.work_db import unbind_work_session

logger = logging.getLogger("app.voice.bridge")


async def resolve_memory_consent(host: SessionHost, memory_service: Any, event: object) -> dict[str, str] | None:
    """Persist one proposal only after the visitor confirms its matching request id."""
    if not isinstance(event, dict):
        return None
    request_id = event.get("request_id")
    status, proposal = consume_memory_proposal(
        host.live.state,
        request_id,
        event.get("accepted"),
    )
    if status is None:
        return None
    if status == "accepted":
        identity = host.live.continuity
        # Re-checked at confirm time: a switch-off or forget-all mid-session must not let an old approval write.
        if (
            identity is None
            or not identity.memory_opt_in
            or host.live.state.get("memory_enabled") is not True
            or memory_owner_for_session(host.live.session_id) != (identity.scope, identity.identity)
        ):
            status = "unavailable"
        elif proposal is None:
            status = "expired"
        else:
            try:
                operation = proposal.get("operation", "add")
                if operation == "add":
                    await asyncio.to_thread(
                        memory_service.remember,
                        identity.scope,
                        identity.identity,
                        proposal["content"],
                        kind=proposal["kind"],
                        provenance="visitor approved in voice panel",
                        sensitivity="sensitive" if proposal.get("sensitive") is True else "normal",
                        redacted_categories=proposal.get("redacted_categories", ()),
                        explicit=True,
                    )
                elif operation == "update":
                    updated = await asyncio.to_thread(
                        memory_service.update,
                        identity.scope,
                        identity.identity,
                        proposal["record_id"],
                        content=proposal["content"],
                        explicit=True,
                    )
                    if updated is None:
                        status = "expired"
                elif operation == "forget":
                    forgotten = await asyncio.to_thread(
                        memory_service.forget,
                        identity.scope,
                        identity.identity,
                        proposal["record_id"],
                        explicit=True,
                        provenance="visitor approved forget in voice panel",
                    )
                    if not forgotten:
                        status = "expired"
                else:
                    status = "expired"
                if status == "accepted":
                    status = "saved"
                if status == "saved":
                    try:
                        host.live.state["memory_context"] = await asyncio.to_thread(
                            memory_service.get_context,
                            identity.scope,
                            identity.identity,
                        )
                    except Exception as exc:
                        logger.warning("Visitor-confirmed memory context refresh failed: %s", type(exc).__name__)
            except Exception as exc:
                logger.warning("Visitor-confirmed memory change failed: %s", type(exc).__name__)
                status = "failed"
    return {"type": "memory_result", "request_id": request_id, "status": status}


async def memory_panel_state(host: SessionHost, memory_service: Any) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return consent state and the owner's visible memory list for the panel."""
    identity = host.live.continuity
    available = identity is not None
    enabled = available and host.live.state.get("memory_enabled") is True
    items: list[dict[str, Any]] = []
    if enabled and identity is not None:
        try:
            records = await asyncio.to_thread(
                memory_service.recall, identity.scope, identity.identity,
                include_sensitive=True, limit=500,
            )
            items = [
                {
                    "id": record.id, "kind": record.kind, "content": record.content,
                    "sensitivity": record.sensitivity, "created_at": record.created_at,
                    "updated_at": record.updated_at, "owner_locked": record.owner_locked,
                }
                for record in records
            ]
        except Exception as exc:
            logger.warning("Memory panel list failed: %s", type(exc).__name__)
    return (
        {"type": "memory_state", "available": available, "enabled": bool(enabled)},
        {"type": "memory_items", "items": items},
    )


async def set_memory_enabled(host: SessionHost, memory_service: Any, enabled: object) -> tuple[dict[str, Any], dict[str, Any]]:
    """Apply the visitor's explicit per-session memory switch; disabling does not erase records."""
    identity = host.live.continuity
    if type(enabled) is not bool or identity is None:
        host.live.state["memory_enabled"] = False
        host.live.state["memory_context"] = "[]"
        return (
            {"type": "memory_state", "available": identity is not None, "enabled": False},
            {"type": "memory_items", "items": []},
        )
    # The panel switch is the visitor's opt-in (D-34): flip the session's continuity flag and bind or unbind
    # the owner so recall/search/proposals work from now on (or stop) without a reconnect.
    host.live.continuity = identity = replace(identity, memory_opt_in=enabled)
    if enabled:
        bind_memory_session(host.live.session_id, identity.scope, identity.identity)
    else:
        unbind_memory_session(host.live.session_id)
        host.live.state.pop(PENDING_MEMORY_KEY, None)
    host.live.state["memory_enabled"] = enabled
    try:
        host.live.state["memory_context"] = (
            await asyncio.to_thread(memory_service.get_context, identity.scope, identity.identity)
            if enabled else "[]"
        )
    except Exception as exc:
        logger.warning("Memory consent context update failed: %s", type(exc).__name__)
        host.live.state["memory_enabled"] = False
        host.live.state["memory_context"] = "[]"
        host.live.continuity = replace(identity, memory_opt_in=False)
        unbind_memory_session(host.live.session_id)
    return await memory_panel_state(host, memory_service)


async def forget_work(host: SessionHost, identity: ContinuityContext) -> None:
    """Forget all: the owner's durable tasks stop, and every durable-work row for the owner is deleted (D-35)."""
    engine = getattr(host, "engine", None)
    if engine is None or not engine.has_store:
        return
    key = work_db.owner_key(identity.scope, identity.identity)
    await engine.drop_owner(key)
    engine.store.forget(key)
    host._detaches.pop(key, lambda: None)()
    host.work_key = None
    unbind_work_session(host.live.session_id)


async def forget_panel_memory(
    host: SessionHost, memory_service: Any, event: object,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Forget one or all records only from the visitor's explicit panel action."""
    identity = host.live.continuity
    operation = "forget_all" if isinstance(event, dict) and event.get("all") is True else "forget_one"
    record_id = event.get("record_id") if isinstance(event, dict) else None
    durable_forget = operation == "forget_all" and host.work_key is not None  # Forget all also clears durable work, memory on or off
    if identity is None or (host.live.state.get("memory_enabled") is not True and not durable_forget):
        result = {"type": "memory_manage_result", "operation": operation, "status": "unavailable"}
    elif operation == "forget_all":
        try:
            await forget_work(host, identity)  # on the loop, not in the thread: the work store has one connection
            counts = await asyncio.to_thread(
                forget_identity, memory_service, host.continuity_store,
                identity.scope, identity.identity, explicit=True,
            )
            host.continuity_withdrawn = True
            host.pending_continuity = None
            host.live.continuity = None
            host.live.state["memory_enabled"] = False
            host.live.state["memory_context"] = "[]"
            unbind_memory_session(host.live.session_id)
            host.live.state.pop(PENDING_MEMORY_KEY, None)
            result = {
                "type": "memory_manage_result", "operation": operation,
                "status": "forgotten", "count": counts.get("memory_records", 0),
            }
        except Exception as exc:
            logger.warning("Memory panel owner withdrawal failed: %s", type(exc).__name__)
            result = {"type": "memory_manage_result", "operation": operation, "status": "failed", "count": 0}
    elif (
        not isinstance(record_id, str) or len(record_id) != 36
        or any(char not in "0123456789abcdef-" for char in record_id)
    ):
        result = {"type": "memory_manage_result", "operation": operation, "status": "not_found"}
    else:
        try:
            deleted = await asyncio.to_thread(
                memory_service.forget, identity.scope, identity.identity, record_id, explicit=True,
                provenance="visitor explicitly forgot a memory in the panel",
            )
            result = {
                "type": "memory_manage_result", "operation": operation,
                "status": "forgotten" if deleted else "not_found", "record_id": record_id,
            }
        except Exception as exc:
            logger.warning("Memory panel forget-one failed: %s", type(exc).__name__)
            result = {"type": "memory_manage_result", "operation": operation, "status": "failed", "record_id": record_id}
    state, items = await memory_panel_state(host, memory_service)
    return result, state, items
