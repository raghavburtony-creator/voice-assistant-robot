"""The voice WebSocket, between the browser and Gemini Live. The API key never leaves the server.

    client -> server  text   {"type":"start","language":"en","page":"home","title":"Home","detail":"short"|"detailed"}   (first message)
                      binary 16 kHz mono PCM16 microphone audio
                      text   {"type":"page","page":...,"title":...} | {"type":"text","text":...} | {"type":"mic_off"}
                             | {"type":"context","key":...,"data":{...}|null,"announce":...} | {"type":"stop"}
                             | {"type":"capture","source":"camera"|"screen"|null,"generation":...}   (a share starts or stops; generation is monotonically increasing, D-21/D-30)
                             | {"type":"frame","data":<base64 JPEG>}   (while sharing: at most 1/s, 256 KB; others dropped)
                             | {"type":"continuity_clear"}   (visitor withdrawal: deletes the saved task and suppresses task saves for this session)
                             | {"type":"cancel_task","id":...}   (visitor presses Stop on one running background task; only the visitor can, no tool reaches it, D-22)
                             | {"type":"memory_consent","request_id":...,"accepted":true|false}   (visitor confirms or rejects one pending memory proposal)
                             | {"type":"memory_settings","enabled":true|false} | {"type":"memory_list"}   (visitor toggles or refreshes owner memory)
                             | {"type":"memory_forget","record_id":...} | {"type":"memory_forget","all":true}   (visitor forgets one record or confirms owner-wide withdrawal)
                             | {"type":"desktop_result","request_id":...,"action":...,"consent_certificate":...,"result":...}   (native-host receipt and result; audit only, never execution authority)
    server -> client  text   {"type":"ready","limitSeconds":600} | {"type":"transcript","role":"user"|"assistant","text":...}
                             {"type":"action","action":"navigate","page":...} | {"type":"action","action":"command","name":...}
                             {"type":"action","action":"guide","target":...} | {"type":"action","action":"task","task":...}
                             {"type":"action","action":"task_move","move":"stop"|"back"|"next"}
                             {"type":"action","action":"card","card":{"title":...,"body":...,"code"?:...,"follow_ups"?:[...]}}
                             {"type":"interrupted"} | {"type":"turn_complete"}
                             {"type":"environmental","generation":...,"proposal":{"topic":"object"|"activity"|"scene_change"|"potential_hazard","message":...}}   (bounded camera awareness proposal, D-30)
                             {"type":"memory_proposal","request_id":...,"content":...,"kind":"user_fact"|"preference"|"instruction"|"episodic"|"session"|"temporary","operation"?: "add"|"update"|"forget","redacted":true|false}   (ephemeral proposal, not yet stored)
                             | {"type":"memory_result","request_id":...,"status":"saved"|"discarded"|"expired"|"unavailable"|"failed"}   (outcome of one visitor-confirmed request)
                             | {"type":"memory_state","available":true|false,"enabled":true|false} | {"type":"memory_items","items":[...]}   (bounded owner list; visitor view includes sensitive records)
                             | {"type":"memory_manage_result","operation":"forget_one"|"forget_all","status":"forgotten"|"not_found"|"unavailable"|"failed"}   (outcome of a visitor panel action)
                             {"type":"avatar","event":{"kind":"working","id":...,"topic"?:...,"message"?:...}}   (avatar.py: how things are
                              going, for Otto's face and body; presentation only. Kinds: thinking, listening, speaking, working, waiting,
                              permission {id,state}, success, failure, interruption, emotion, gesture, movement)
                             (everything goes out in the order the model made it, through one writer. "interrupted" first
                              drops speech still queued, and a stalled browser cannot stall the model: output.py)
                             {"type":"ended","reason":"closed"|"service_ended"|"time_limit"}
                             {"type":"error","code":"not_configured"|"busy"|"bad_start"|"upstream","message":...}
                      binary 24 kHz mono PCM16 speech

Origin: when CORS_ORIGINS lists any non-local origin (production), a connection with no Origin or a foreign one is refused (1008).
"""
from __future__ import annotations

import asyncio
import contextlib
import ipaddress
import logging

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect

from app.config import settings
from app.voice.app_config import LANGUAGE_NAMES, PAGES
from app.voice.continuity import ContinuityContext, NativeSessionTicketStore, from_headers
from app.voice.privacy import redact_text
from app.voice.runtime import is_runtime_id, runtime_title

router = APIRouter(prefix="/api/v1/voice", tags=["voice"])
logger = logging.getLogger(__name__)
native_session_tickets = NativeSessionTicketStore()

_active = 0


def connect_adk(language: str, page: str, page_title: str, detail: str):
    """Replaced in tests."""
    from app.voice.bridge import connect_adk as real
    return real(language, page, page_title, detail)


_SCRUB_MAX_CHARS = 2000


def _scrub(text: object) -> str:
    """Error text for the log: the Gemini key first (exact match, D-01), cut to a bounded length, then pattern
    redaction (privacy.py). Never raises: if redaction fails, only the exception type name is returned."""
    try:
        text = text if isinstance(text, str) else str(text)
        key = settings.gemini_api_key.get_secret_value()
        if key:
            text = text.replace(key, "[redacted]")
        if len(text) > _SCRUB_MAX_CHARS:
            text = text[:_SCRUB_MAX_CHARS] + " …[truncated]"
        try:
            return redact_text(text)[0]
        except Exception as exc:  # the unredacted text is dropped: it may hold what redaction missed
            return f"[unredacted: {type(exc).__name__}]"
    except Exception:
        return "[unavailable]"


async def _close(ws: WebSocket, payload: dict) -> None:
    with contextlib.suppress(Exception):
        await ws.send_json(payload)
        await ws.close()


async def _wait(tasks: set[asyncio.Task]) -> str:
    """Runs the three pumps (browser input, model events, browser output) until one ends or the time limit passes. Returns the `ended` reason; raises what a pump raised."""
    done, pending = await asyncio.wait(tasks, timeout=settings.max_session_seconds, return_when=asyncio.FIRST_COMPLETED)
    for task in pending:
        task.cancel()
    for task in pending:
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task
    if not done:
        return "time_limit"
    reason = "closed"
    for task in done:
        error = task.exception()
        if error and not isinstance(error, WebSocketDisconnect):
            raise error
        if task.get_name() == "model":
            reason = "service_ended"
    return reason


async def _run(ws: WebSocket, language: str, page: str, page_title: str, detail: str, continuity: ContinuityContext | None) -> str:
    from app.voice.bridge import Bridge
    async with connect_adk(language, page, page_title, detail) as live:
        # Keep the host identity outside browser messages and ADK session state. CI-2 will use this
        # server-side seam for persistence; the model never receives the identity as context.
        live.continuity = continuity  # type: ignore[attr-defined]
        bridge = Bridge(ws, live)
        await ws.send_json({"type": "ready", "limitSeconds": settings.max_session_seconds})
        try:
            return await _wait({
                asyncio.create_task(bridge.browser_to_model(), name="browser"),
                asyncio.create_task(bridge.model_to_browser(), name="model"),
                asyncio.create_task(bridge.output_pump(), name="output"),
            })
        finally:
            await bridge.close()  # no task outlives its session


@router.post("/native-session-ticket")
async def issue_native_session_ticket(request: Request) -> dict[str, object]:
    """Issue a 30-second ticket only to the native host on loopback.

    Browser-originated requests are rejected even when they target localhost. The
    stable identity is accepted only in this native HTTP request and is never echoed.
    """
    if request.headers.get("origin") is not None:
        raise HTTPException(status_code=403, detail="Native desktop binding is loopback-only.")
    peer = request.client.host if request.client is not None else ""
    try:
        is_loopback = ipaddress.ip_address(peer).is_loopback
    except ValueError:
        is_loopback = False
    if not is_loopback:
        raise HTTPException(status_code=403, detail="Native desktop binding is loopback-only.")
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid native session request.") from None
    if not isinstance(payload, dict) or set(payload) != {"identity"}:
        raise HTTPException(status_code=400, detail="Invalid native session request.")
    identity = payload.get("identity")
    try:
        ticket = native_session_tickets.issue(settings.app_name, identity)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid native session request.") from None
    except RuntimeError:
        raise HTTPException(status_code=503, detail="Native sessions are temporarily unavailable.") from None
    return {"ticket": ticket, "expires_in_seconds": 30}

@router.websocket("/live")
async def voice_live(ws: WebSocket) -> None:
    global _active
    origin = ws.headers.get("origin")
    if (origin or settings.origin_required) and origin not in settings.cors_origin_list:
        logger.warning("voice refused origin %r; allowed: %s (set CORS_ORIGINS to add it)", origin, settings.cors_origins)
        await ws.close(code=1008)
        return
    identity, selected_protocol, ticket_present = native_session_tickets.consume_subprotocols(
        ws.scope.get("subprotocols", []), settings.app_name,
    )
    if ticket_present and identity is None:
        await ws.close(code=1008)
        return
    if selected_protocol is not None:
        await ws.accept(subprotocol=selected_protocol)
    else:
        await ws.accept()

    if not settings.gemini_api_key.get_secret_value():
        await _close(ws, {"type": "error", "code": "not_configured", "message": "The voice guide is not set up on this server."})
        return
    if _active >= settings.max_sessions:
        await _close(ws, {"type": "error", "code": "busy", "message": "The voice guide is busy. Try again in a minute."})
        return

    try:
        start = await asyncio.wait_for(ws.receive_json(), timeout=10)
    except (asyncio.TimeoutError, ValueError, WebSocketDisconnect):
        start = None
    if not isinstance(start, dict) or start.get("type") != "start":
        await _close(ws, {"type": "error", "code": "bad_start", "message": "The voice guide could not start."})
        return
    language, page, page_title, detail = start.get("language"), start.get("page"), start.get("title"), start.get("detail")
    language = language if isinstance(language, str) and language in LANGUAGE_NAMES else "en"
    page = page if isinstance(page, str) and (page in PAGES or is_runtime_id(page)) else next(iter(PAGES))
    page_title = PAGES[page]["title"] if page in PAGES else runtime_title(page_title, page)
    detail = "detailed" if detail == "detailed" else "short"
    continuity = identity or from_headers(ws.headers, trusted_proxy=settings.continuity_trust_proxy, scope=settings.app_name)

    _active += 1
    try:
        reason = await _run(ws, language, page, page_title, detail, continuity)
    except WebSocketDisconnect:
        return
    except Exception as exc:
        logger.warning("voice session failed: %s: %s", type(exc).__name__, _scrub(str(exc)))
        logger.debug("voice traceback", exc_info=True)
        await _close(ws, {"type": "error", "code": "upstream", "message": "The voice guide stopped unexpectedly."})
        return
    finally:
        _active -= 1
    await _close(ws, {"type": "ended", "reason": reason})
