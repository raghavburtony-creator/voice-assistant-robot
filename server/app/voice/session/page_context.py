"""The page the visitor is on, and the page context the browser publishes (D-23), with its byte and key caps."""
from __future__ import annotations

import asyncio
import logging

from app import telemetry

from app.voice.app_config import PAGES, event_prompt
from app.voice.context import CHANNELS_CONTEXT_KEY, clear_page_context
from app.voice.perception import PerceptionRejected
from app.voice.runtime import is_runtime_id, runtime_title
from app.voice.session.limits import ANNOUNCE_GAP_SECONDS, CONTEXT_KEY_CHARS, MAX_CONTEXT_BYTES, MAX_CONTEXT_KEYS, context_bytes
from app.voice.session.ports import SessionHost

logger = logging.getLogger("app.voice.bridge")


def set_page(state: dict, page: object, title: object = None) -> None:
    if not isinstance(page, str) or (page not in PAGES and not is_runtime_id(page)):
        return
    state["page"] = page
    state["page_title"] = PAGES[page]["title"] if page in PAGES else runtime_title(title, page)
    # Runtime lists are page-scoped (D-23); never let the page we left authorize the next one.
    screens = state.get("screens")
    if isinstance(screens, dict):
        clear_page_context(screens)


async def update_context(host: SessionHost, event: dict) -> None:
    key, data = event.get("key"), event.get("data")
    if not isinstance(key, str) or not 0 < len(key) <= CONTEXT_KEY_CHARS:
        return
    screens = host.live.state.get("screens")
    screens = dict(screens) if isinstance(screens, dict) else {}
    if data is not None and (not isinstance(data, dict) or context_bytes(data) > MAX_CONTEXT_BYTES):
        # Never keep the previous value: a stale list must not stay usable (D-23). The content is not logged.
        if key in screens:
            screens[key] = None
            host.live.state["screens"] = screens
        logger.warning("Refused a context update for %r: not an object or over %d bytes; the key is cleared", key, MAX_CONTEXT_BYTES)
        return
    if key not in screens and key != CHANNELS_CONTEXT_KEY and len(screens) >= MAX_CONTEXT_KEYS:
        logger.warning("Refused a context update for %r: already %d keys", key, MAX_CONTEXT_KEYS)
        return
    screens[key] = data
    host.live.state["screens"] = screens
    if key == "guide_task_running":
        host._persist_running_task(data)
    elif key == "guide_tasks":
        host._resume_saved_task(data)
    try:
        host.perception.ingest_context("browser", {key: data})
    except PerceptionRejected:
        pass
    announce = event.get("announce")
    if announce in ("lead_section_missing", "lead_section_hidden") and key == "lead":
        # A count only: which section is never recorded (D-38).
        telemetry.event("lead.section_hidden" if announce == "lead_section_hidden" else "lead.section_missing")
    prompt = event_prompt(announce) if isinstance(announce, str) else None
    now = asyncio.get_running_loop().time()
    if prompt and now - host.last_announce >= ANNOUNCE_GAP_SECONDS:
        host.last_announce = now
        await host.live.send_text(prompt)
