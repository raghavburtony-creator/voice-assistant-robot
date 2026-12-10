"""The voice WebSocket, between the browser and Gemini Live. The API key never leaves the server.

    client -> server  text   {"type":"start","language":"en","page":"home","title":"Home","detail":"short"|"detailed"}   (first message)
                      binary 16 kHz mono PCM16 microphone audio
                      text   {"type":"page","page":...,"title":...} | {"type":"text","text":...} | {"type":"mic_off"}
                             | {"type":"context","key":...,"data":{...}|null,"announce":...} | {"type":"stop"}
                             | {"type":"capture","source":"camera"|"screen"|null,"generation":...}   (a share starts or stops; generation is monotonically increasing, D-21/D-30)
                             | {"type":"frame","data":<base64 JPEG>}   (while sharing: at most 1/s, 256 KB; others dropped)
                             | {"type":"continuity_clear"}   (visitor withdrawal: deletes the saved task and suppresses task saves for this session)
                             | {"type":"approval_answer","request_id":hex32,"approved":true|false}   (the visitor's Approve or Deny; only the visitor can answer, D-22: no tool or model text reaches it)
                             | {"type":"cancel_task","id":...}   (visitor presses Stop on one running background task; only the visitor can, no tool reaches it, D-22)
                             | {"type":"pause_task","id":...} | {"type":"resume_task","id":...}   (visitor presses Pause or Resume on one background task; visitor-only like Stop, D-22)
                             | {"type":"pending_answer","id":"p-...","token":str,"answer":{"approved":bool}|{"confirmed":bool}|{"retry":bool}|{"text":str<=200}}   (the visitor answers one pending card with the item's own token; one answer per item; visitor-only, D-22)
                             | {"type":"outbox_ack","id":"o-..."}   (the browser has added this durable result card; owner-scoped, D-36)
                             | {"type":"handoff_save","task_ids":[runtime-id<=4],"decision_ids":[hex32<=4]}   (visitor selects current owner task/approval identifiers; D-35/D-37)
                             | {"type":"work_settings","enabled":true|false}   (visitor's one switch for durable background work; off deletes the owner's stored tasks, D-35)
                             | {"type":"memory_consent","request_id":...,"accepted":true|false}   (visitor confirms or rejects one pending memory proposal)
                             | {"type":"memory_settings","enabled":true|false} | {"type":"memory_list"}   (visitor toggles or refreshes owner memory)
                             | {"type":"memory_forget","record_id":...} | {"type":"memory_forget","all":true}   (visitor forgets one record or confirms owner-wide withdrawal)
                             | {"type":"telemetry","event":"action_verified"|"action_rejected"|"playback_started"|"playback_finished","turn":hex16,"action"?:name}
                               (D-38: what the browser did with a turn; counted only for a current or recent turn of this session, at most 500 per
                                session; any other field is ignored; never user text)
    server -> client  text   {"type":"ready","limitSeconds":600} | {"type":"transcript","role":"user"|"assistant","text":...}
                             {"type":"turn","id":hex16}   (D-38: a visitor turn starts; sent before its first transcript; the browser's telemetry names it)
                             {"type":"action","action":"navigate","page":...} | {"type":"action","action":"command","name":...}
                             {"type":"action","action":"guide","target":...} | {"type":"action","action":"task","task":...}
                             {"type":"action","action":"task_move","move":"stop"|"back"|"next"}
                             (every action may carry "turn":hex16, the turn whose tool call made it, D-38)
                             {"type":"action","action":"card","card":{"title":...,"body":...,"code"?:...,"follow_ups"?:[...]}}
                             {"type":"interrupted"} | {"type":"turn_complete"}
                             {"type":"environmental","generation":...,"proposal":{"topic":"object"|"activity"|"scene_change"|"potential_hazard","message":...}}   (bounded camera awareness proposal, D-30)
                             {"type":"memory_proposal","request_id":...,"content":...,"kind":"user_fact"|"preference"|"instruction"|"episodic"|"session"|"temporary","redacted":true|false,"operation"?:"update"|"forget","record_id"?:...}   (ephemeral proposal, not yet stored; operation absent means add)
                             {"type":"memory_result","request_id":...,"status":"saved"|"discarded"|"expired"|"unavailable"|"failed"}   (outcome of one visitor-confirmed request)
                             {"type":"approval_request","request_id":hex32,"tool_label":str<=80,"risk":"high","expires_at":int}   (a high-risk tool is waiting for the visitor; the tool has not run; the page may show it as the "asking permission" avatar until #174 adds buttons)
                             | {"type":"pending_items","items":[{"id","task_id","reason":"approval"|"input"|"confirmation"|"retry","action":str<=80,"risk":"low"|"medium"|"high","expires_at":int,"token":str}]}   (work that needs the visitor, a full snapshot of at most 4 open items, sent on connect and on every change; the page shows each as a text card, D-06)
                             | {"type":"work_state","available":true|false,"enabled":true|false} | {"type":"task_list","items":[{"id","title","state","progress","reason"}]}   (durable work switch; the owner's tasks, closed fields, at most 20, never a result; sent only when the visitor has an owner)
                             | {"type":"outbox_event","id":"o-...","card":{"title":...,"body":...,"code"?:...,"follow_ups"?:[...]}}   (checked durable result card replayed until acknowledgement or 7-day expiry, D-36)
                             | {"type":"context_usage","used_tokens":int,"window_tokens":131072,"percent":int,"level":"warning"|"critical"}   (final per-turn prompt usage at 80%/95%; never stored)
                             | {"type":"handoff_options","tasks":[{"id","title","state"}],"decisions":[{"id","tool_label","risk"}]}   (owner-scoped ephemeral choices for visitor selection; no results/arguments)
                             | {"type":"handoff_result","status":"saved"|"unavailable"|"invalid"|"failed","redacted":bool,"expires_at"?:int,"task_count"?:int,"decision_count"?:int}   (visitor-approved ID-only handoff outcome, D-37)
                             | {"type":"memory_state","available":true|false,"enabled":true|false} | {"type":"memory_items","items":[...]}   (bounded owner list; visitor view includes sensitive records)
                             | {"type":"memory_manage_result","operation":"forget_one"|"forget_all","status":"forgotten"|"not_found"|"unavailable"|"failed"}   (outcome of a visitor panel action)
                             {"type":"avatar","event":{"kind":"working","id":...,"topic"?:...,"message"?:...}}   (avatar.py: how things are
                              going, for Otto's face and body; presentation only. Kinds: thinking, listening, speaking, working, waiting,
                              permission {id,state}, success, failure, interruption, emotion, gesture, movement)
                             (everything goes out in the order the model made it, through one writer. "interrupted" first
                              drops speech still queued, and a stalled browser cannot stall the model: output.py)
                             {"type":"ended","reason":"closed"|"service_ended"|"time_limit"|"turn_limit"}   (turn_limit: the visitor passed MAX_TURNS_PER_SESSION)
                             {"type":"error","code":"not_configured"|"busy"|"rate_limited"|"bad_start"|"upstream","message":...}
                             ("rate_limited": this client address is over MAX_SESSIONS_PER_IP at once or MAX_SESSIONS_PER_IP_PER_HOUR; refused before any model session opens)
                      binary 24 kHz mono PCM16 speech

Origin: when CORS_ORIGINS lists any non-local origin (production), a connection with no Origin or a foreign one is refused (1008).
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
import secrets
import time
from collections import deque

from fastapi import APIRouter, HTTPException, Request, Response, WebSocket, WebSocketDisconnect

from app import telemetry
from app.config import settings
from app.voice.app_config import LANGUAGE_NAMES, PAGES
from app.voice.continuity import (
    OWNER_COOKIE_NAME, OWNER_COOKIE_SECURE_NAME, ContinuityContext, from_headers, owner_from_cookie, parse_owner_cookie,
    sign_owner_cookie,
)
from app.voice.privacy import redact_text
from app.voice.runtime import is_runtime_id, runtime_title

router = APIRouter(prefix="/api/v1/voice", tags=["voice"])
logger = logging.getLogger(__name__)

_active = 0
# Per-client-address caps (public site). Both in memory, one process only (see docs/architecture/deployment.md).
_ip_active: dict[str, int] = {}
_ip_starts: dict[str, deque[float]] = {}
_MAX_TRACKED_IPS = 10_000  # shortcut: past this, the oldest-tracked address is forgotten; use a shared store for many processes
_HOUR = 3600.0


def _client_ip(ws: WebSocket) -> str:
    """The right-most X-Forwarded-For address only when TRUST_PROXY_HEADERS is on; otherwise the socket peer.
    Right-most: that is the one our proxy added; anything to its left came from the client and can be forged."""
    if settings.trust_proxy_headers:
        last = ws.headers.get("x-forwarded-for", "").split(",")[-1].strip()
        if last:
            return last
    return ws.client.host if ws.client else "unknown"


def _ip_limited(ip: str) -> bool:
    """True when this address is over a per-IP limit. Prunes its hour window; a refusal records nothing."""
    now = time.monotonic()
    starts = _ip_starts.get(ip)
    if starts is not None:
        while starts and now - starts[0] >= _HOUR:
            starts.popleft()
        if not starts:
            del _ip_starts[ip]
    if settings.max_sessions_per_ip and _ip_active.get(ip, 0) >= settings.max_sessions_per_ip:
        return True
    return bool(settings.max_sessions_per_ip_per_hour and len(_ip_starts.get(ip, ())) >= settings.max_sessions_per_ip_per_hour)


def _ip_begin(ip: str) -> None:
    _ip_active[ip] = _ip_active.get(ip, 0) + 1
    if ip not in _ip_starts and len(_ip_starts) >= _MAX_TRACKED_IPS:
        del _ip_starts[next(iter(_ip_starts))]
    _ip_starts.setdefault(ip, deque()).append(time.monotonic())


def _ip_end(ip: str) -> None:
    if _ip_active[ip] <= 1:
        del _ip_active[ip]
    else:
        _ip_active[ip] -= 1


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
        await bridge.seed_handoff()
        await ws.send_json({"type": "ready", "limitSeconds": settings.max_session_seconds})
        try:
            reason = await _wait({
                asyncio.create_task(bridge.browser_to_model(), name="browser"),
                asyncio.create_task(bridge.model_to_browser(), name="model"),
                asyncio.create_task(bridge.outbox_pump(), name="outbox"),
                asyncio.create_task(bridge.output_pump(), name="output"),
            })
            return bridge.end_reason or reason
        finally:
            await bridge.close()  # no task outlives its session


def _origin_ok(origin: str | None) -> bool:
    """The WebSocket and owner-cookie endpoints share this: a foreign Origin, or none in production, is refused."""
    if (origin or settings.origin_required) and origin not in settings.cors_origin_list:
        logger.warning("voice refused origin %r; allowed: %s (set CORS_ORIGINS to add it)", origin, settings.cors_origins)
        return False
    return True


def _owner_key() -> bytes:
    return settings.owner_cookie_secret.get_secret_value().encode()


def _owner_cookie_names() -> tuple[str, ...]:
    # In production only __Host- is trusted: a sibling subdomain can plant a plain-name cookie with Domain=parent.
    return (OWNER_COOKIE_SECURE_NAME,) if settings.origin_required else (OWNER_COOKIE_SECURE_NAME, OWNER_COOKIE_NAME)


def _owner_max_age() -> int:
    return settings.owner_cookie_max_age_days * 86400


def _owner_cookie_response(request: Request, response: Response, value: str | None) -> None:
    secure = settings.origin_required or request.url.scheme == "https" or settings.owner_cookie_samesite == "none"
    # Expiring clears both names, so a switch between http and https never leaves one behind.
    for name in (OWNER_COOKIE_SECURE_NAME, OWNER_COOKIE_NAME) if value is None else (OWNER_COOKIE_SECURE_NAME if secure else OWNER_COOKIE_NAME,):
        response.set_cookie(
            name, value or "", path="/", max_age=_owner_max_age() if value else 0, httponly=True,
            secure=secure or name == OWNER_COOKIE_SECURE_NAME, samesite=settings.owner_cookie_samesite,
        )


@router.post("/owner")
def claim_owner(request: Request, response: Response):
    """Give this browser an anonymous signed owner cookie (D-34). Never returns the id."""
    if not _origin_ok(request.headers.get("origin")):
        raise HTTPException(status_code=403)
    key = _owner_key()
    if not key:
        return Response(status_code=204)
    now = int(time.time())
    names = _owner_cookie_names()
    current = next((p for n in names if (p := parse_owner_cookie(request.cookies.get(n), key=key, now=now, max_age=_owner_max_age()))), None)
    if current is None or now - current[1] > 30 * 86400:
        owner_id = current[0] if current else secrets.token_hex(32)
        _owner_cookie_response(request, response, sign_owner_cookie(owner_id, now, key))
    return {"memory": True}


@router.delete("/owner")
def clear_owner(request: Request, response: Response):
    if not _origin_ok(request.headers.get("origin")):
        raise HTTPException(status_code=403)
    _owner_cookie_response(request, response, None)
    return {"memory": False}


@router.websocket("/live")
async def voice_live(ws: WebSocket) -> None:
    global _active
    if not _origin_ok(ws.headers.get("origin")):
        telemetry.event("session.refused", reason="origin")
        await ws.close(code=1008)
        return
    await ws.accept()

    if not settings.gemini_api_key.get_secret_value():
        telemetry.event("session.refused", reason="not_configured")
        await _close(ws, {"type": "error", "code": "not_configured", "message": "The voice guide is not set up on this server."})
        return
    if _active >= settings.max_sessions:
        telemetry.event("session.refused", reason="busy")
        await _close(ws, {"type": "error", "code": "busy", "message": "The voice guide is busy. Try again in a minute."})
        return
    ip = _client_ip(ws)
    if _ip_limited(ip):
        telemetry.event("session.refused", reason="rate_limited")
        await _close(ws, {"type": "error", "code": "rate_limited", "message": "Too many conversations from this address. Try again later."})
        return

    _ip_begin(ip)  # reserved before the start wait, so a burst of sockets cannot all slip under the limit
    try:
        try:
            start = await asyncio.wait_for(ws.receive_json(), timeout=10)
        except (asyncio.TimeoutError, ValueError, WebSocketDisconnect):
            start = None
        if not isinstance(start, dict) or start.get("type") != "start":
            telemetry.event("session.refused", reason="bad_start")
            await _close(ws, {"type": "error", "code": "bad_start", "message": "The voice guide could not start."})
            return
        language, page, page_title, detail = start.get("language"), start.get("page"), start.get("title"), start.get("detail")
        language = language if isinstance(language, str) and language in LANGUAGE_NAMES else "en"
        page = page if isinstance(page, str) and (page in PAGES or is_runtime_id(page)) else next(iter(PAGES))
        page_title = PAGES[page]["title"] if page in PAGES else runtime_title(page_title, page)
        detail = "detailed" if detail == "detailed" else "short"
        continuity = from_headers(ws.headers, trusted_proxy=settings.continuity_trust_proxy, scope=settings.app_name)
        if continuity is None and (key := _owner_key()):
            continuity = owner_from_cookie(ws.cookies, key=key, scope=settings.app_name, now=int(time.time()), max_age=_owner_max_age(), names=_owner_cookie_names())

        _active += 1
        # Bound before the ADK session opens, so every pump and every task ADK starts carries this session's id (D-38).
        trace_state, trace_token = telemetry.bind()
        telemetry.event("session.open", language=language, detail=detail)
        reason = "closed"
        try:
            reason = await _run(ws, language, page, page_title, detail, continuity)
        except WebSocketDisconnect:
            return
        except Exception as exc:
            reason = "upstream"
            telemetry.event("session.error", error_type=type(exc).__name__)
            logger.warning("voice session failed: %s: %s", type(exc).__name__, _scrub(str(exc)))
            logger.debug("voice traceback", exc_info=True)
            await _close(ws, {"type": "error", "code": "upstream", "message": "The voice guide stopped unexpectedly."})
            return
        finally:
            _active -= 1
            telemetry.end_turn("abandoned")  # a turn still open when the session ends never completed
            telemetry.event("session.close", reason=reason, turns=trace_state.turns,
                            duration_ms=round((time.monotonic() - trace_state.opened) * 1000, 1))
            telemetry.unbind(trace_token)
        await _close(ws, {"type": "ended", "reason": reason})
    finally:
        _ip_end(ip)
