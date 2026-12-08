---
type: process
status: verified
verified: 2026-12-08
commit: 8bb3488
description: Open a session: origin check, busy check, start message, pumps
consumes: [../objects/session-wire/voice-route.md, ../objects/session-wire/wire-protocol.md, ../objects/session-wire/adk-bridge.md, ../objects/session-wire/server-app.md]
produces: [../objects/session-wire/adk-bridge.md]
---

# Session start

A browser opens one voice WebSocket; the server checks it, builds one Gemini Live session and starts three pumps that run until the session ends.

## Input → Movement → Output

Input: the browser's first text message, `start`, with language, page, title and answer length. Movement: the server checks origin, key and capacity, reads `start`, builds the ADK session and a [ADK bridge](../objects/session-wire/adk-bridge.md), sends `ready`, and runs the browser, model and output pumps. Output: a live session ending in `ended` (or `error`), with every per-session resource released.

## Why this shape

The Gemini key stays on the server and the session count is capped, so every refusal happens before any model session exists. The start message is checked and defaulted, not trusted: an unknown language or page falls back rather than reaching the model prompt.

## Steps

1. Browser: Start (a click) calls `connect`, which tears down any old session and sets status `connecting`: [`web/src/otto/useVoiceAssistant.ts:501`](../../web/src/otto/useVoiceAssistant.ts). It first asks for the anonymous owner cookie (`POST /api/v1/voice/owner`, best effort): [`web/src/otto/useVoiceAssistant.ts:530`](../../web/src/otto/useVoiceAssistant.ts).
2. It opens the socket and, on open, sends `start` built by `startMessage`, whose page is a configured page or a runtime id, never a URL: [`web/src/otto/useVoiceAssistant.ts:537`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:540`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:155`](../../web/src/otto/useVoiceAssistant.ts).
3. Server route `voice_live` checks the Origin first (a foreign or, in production, missing Origin closes with 1008): [`server/app/voice/route.py:191`](../../server/app/voice/route.py), [`server/app/voice/route.py:192`](../../server/app/voice/route.py), rule at [`server/app/voice/route.py:132`](../../server/app/voice/route.py). The app mounts the router: [`server/app/main.py:25`](../../server/app/main.py).
4. It accepts, then refuses with an `error` message if no Gemini key is set (`not_configured`) or `max_sessions` are already active (`busy`): [`server/app/voice/route.py:194`](../../server/app/voice/route.py), [`server/app/voice/route.py:196`](../../server/app/voice/route.py), [`server/app/voice/route.py:199`](../../server/app/voice/route.py).
5. It waits at most 10 seconds for a first message of type `start`; anything else is `bad_start`: [`server/app/voice/route.py:204`](../../server/app/voice/route.py), [`server/app/voice/route.py:207`](../../server/app/voice/route.py).
6. Fields are normalised: language and page fall back to defaults, the title is clipped by `runtime_title`, detail is `short` unless `detailed`: [`server/app/voice/route.py:211`](../../server/app/voice/route.py), [`server/app/voice/route.py:212`](../../server/app/voice/route.py), [`server/app/voice/route.py:214`](../../server/app/voice/route.py). The host identity comes from trusted proxy headers or the signed owner cookie, never from the message: [`server/app/voice/route.py:215`](../../server/app/voice/route.py), [`server/app/voice/route.py:217`](../../server/app/voice/route.py).
7. `_run` calls `connect_adk`, which starts the enabled extensions, builds the registry and the single `LlmAgent`, creates the in-memory ADK session with page state, and opens the action sink: [`server/app/voice/bridge.py:207`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:208`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:217`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:224`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:243`](../../server/app/voice/bridge.py).
8. The identity is attached outside ADK state, then `Bridge` is built: continuity is enabled and loaded, memory flags are set, perception, output channel and task engine are created: [`server/app/voice/route.py:119`](../../server/app/voice/route.py), [`server/app/voice/bridge.py:288`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:295`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:309`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:316`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:332`](../../server/app/voice/bridge.py).
9. The server sends `ready` with the time limit and starts the three pumps (`browser`, `model`, `output`): [`server/app/voice/route.py:121`](../../server/app/voice/route.py), [`server/app/voice/route.py:123`](../../server/app/voice/route.py).
10. Browser on `ready`: marks the session live, starts forwarding page context, sets `listening`, and arms the limit warning: [`web/src/otto/useVoiceAssistant.ts:558`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:564`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:568`](../../web/src/otto/useVoiceAssistant.ts).
11. `_wait` ends when any pump ends or the time limit passes, and returns the `ended` reason (`time_limit`, `service_ended` when the model pump ended, else `closed`): [`server/app/voice/route.py:96`](../../server/app/voice/route.py), [`server/app/voice/route.py:103`](../../server/app/voice/route.py), [`server/app/voice/route.py:110`](../../server/app/voice/route.py). Cleanup closes the bridge, the sink, the ADK session and the extensions: [`server/app/voice/route.py:129`](../../server/app/voice/route.py), [`server/app/voice/bridge.py:247`](../../server/app/voice/bridge.py).
12. The route sends `ended` and closes; the browser tears down and shows the reason: [`server/app/voice/route.py:231`](../../server/app/voice/route.py), [`web/src/otto/useVoiceAssistant.ts:651`](../../web/src/otto/useVoiceAssistant.ts).

## Stops

- Refused before any model session: bad Origin (close 1008), `not_configured`, `busy`, `bad_start`: [`server/app/voice/route.py:192`](../../server/app/voice/route.py), [`server/app/voice/route.py:197`](../../server/app/voice/route.py), [`server/app/voice/route.py:200`](../../server/app/voice/route.py), [`server/app/voice/route.py:208`](../../server/app/voice/route.py).
- A browser disconnect ends the session without a message; any other pump error logs a scrubbed line and sends `error` code `upstream`: [`server/app/voice/route.py:222`](../../server/app/voice/route.py), [`server/app/voice/route.py:224`](../../server/app/voice/route.py), [`server/app/voice/route.py:227`](../../server/app/voice/route.py).
- The active-session counter always goes down, even on failure: [`server/app/voice/route.py:230`](../../server/app/voice/route.py).

## If you change this

- **Hits:** [Voice route](../objects/session-wire/voice-route.md); [Wire protocol](../objects/session-wire/wire-protocol.md); [ADK bridge](../objects/session-wire/adk-bridge.md); [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md) (sends `start`, handles `ready`/`ended`)
- **Does not hit:** [Gemini model and key](../objects/session-wire/gemini-model.md) (the model object is built inside `connect_adk`, not in the route checks)

## Surfaces

| Surface | Role |
|---|---|
| `route.py` `/live` | owns the checks and the pumps |
| `bridge.py` `connect_adk`, `Bridge` | builds the session and its per-session state |
| `useVoiceAssistant.ts` | opens the socket, sends `start` |
| `main.py` | mounts the router, CORS |

## See

- Objects: [Voice route](../objects/session-wire/voice-route.md), [Wire protocol](../objects/session-wire/wire-protocol.md), [ADK bridge](../objects/session-wire/adk-bridge.md), [Server app and settings](../objects/session-wire/server-app.md); next: [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md)
- Source: [`server/app/voice/route.py`](../../server/app/voice/route.py), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py)
