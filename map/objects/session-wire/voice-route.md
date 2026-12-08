---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/route.py
description: The /api/v1/voice/live WebSocket: origin check, session caps, start timeout, scrub
---

# Voice route

The `/api/v1/voice/live` WebSocket (`route.py`): the door a browser session goes through, plus the owner-cookie endpoints beside it.

## Why this shape

Every cost and trust check runs before any ADK work: origin, key present, `busy`, then a 10 s wait for the `start` message. `_active` goes up once and down once in a `finally`, so the cap can never drift (D-04, D-09).

## Shape

- Origin check, refused with 1008: [`server/app/voice/route.py:128`](../../../server/app/voice/route.py), used at [`server/app/voice/route.py:187`](../../../server/app/voice/route.py).
- Order after accept: `not_configured`, `busy`, then the start timeout: [`server/app/voice/route.py:193`](../../../server/app/voice/route.py), [`server/app/voice/route.py:196`](../../../server/app/voice/route.py), [`server/app/voice/route.py:200`](../../../server/app/voice/route.py).
- Start fields are sanitised (language, page, title, detail) before use: [`server/app/voice/route.py:206`](../../../server/app/voice/route.py).
- `_active` increment and its one `finally` decrement: [`server/app/voice/route.py:215`](../../../server/app/voice/route.py), [`server/app/voice/route.py:226`](../../../server/app/voice/route.py).
- `_run` opens the ADK session, sends `ready`, runs three pumps under `_wait`, which stops at `max_session_seconds`: [`server/app/voice/route.py:110`](../../../server/app/voice/route.py), [`server/app/voice/route.py:90`](../../../server/app/voice/route.py).
- `_scrub` redacts the key (exact match), bounds length, then pattern-redacts, for error logs (D-01): [`server/app/voice/route.py:66`](../../../server/app/voice/route.py).
- `POST`/`DELETE /owner` set and clear the anonymous owner cookie: [`server/app/voice/route.py:160`](../../../server/app/voice/route.py).

## Connected to

- **owns:** [Wire protocol](../session-wire/wire-protocol.md) (the docstring)
- **owned-by:** [Server app and settings](../session-wire/server-app.md)
- **joins:** [ADK bridge](../session-wire/adk-bridge.md) (via `connect_adk` and `Bridge`); [Continuity and owner cookie](../memory-privacy/continuity.md) (identity from headers or cookie)
- **looks-like-but-is-not:** [ADK bridge](../session-wire/adk-bridge.md): the route admits and times a session, the bridge moves its messages.

## If you change this

- **Hits:** [ADK bridge](../session-wire/adk-bridge.md); [Wire protocol](../session-wire/wire-protocol.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md) (the other end of the start handshake)
- **Does not hit:** [Policy gate](../tools-policy/policy-gate.md) (tool permissions are not decided here)

## Surfaces

| Surface | Role |
|---|---|
| Browser (`useVoiceAssistant`) | opens the socket, sends `start` |
| `server/tests/test_voice.py` | replaces `route.connect_adk` with a fake |

## See

- Source: [`server/app/voice/route.py`](../../../server/app/voice/route.py)
- [`server/CLAUDE.md`](../../../server/CLAUDE.md)
