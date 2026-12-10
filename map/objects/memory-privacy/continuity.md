---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/continuity.py
description: Host-supplied identity, signed anonymous owner cookie, opt-in flags (D-20, D-34)
---

# Continuity and owner cookie

`continuity.py`: who the visitor is across sessions, as a `ContinuityContext` (scope, identity, and two opt-in flags) built from trusted host headers or from a signed anonymous browser cookie.

## Why this shape

The identity is never taken from a browser message, page context or the model. A host behind a trusted proxy sets headers; otherwise the server issues a signed, random, httpOnly owner cookie, and that owner starts with memory and task resume switched off until the visitor opts in (D-34).

## Shape

- `ContinuityContext(scope, identity, memory_opt_in, tasks_opt_in)`: [`server/app/voice/continuity.py:25`](../../../server/app/voice/continuity.py).
- Trusted-proxy path: both headers are honoured only when `CONTINUITY_TRUST_PROXY` is on, the identity is 256 characters at most with no control characters, and both flags are on: [`server/app/voice/continuity.py:36`](../../../server/app/voice/continuity.py), [`server/app/voice/continuity.py:47`](../../../server/app/voice/continuity.py), [`server/app/voice/continuity.py:19`](../../../server/app/voice/continuity.py).
- Cookie path: `v1.<64 hex owner id>.<issued at>.<HMAC-SHA256>`, at most 200 characters, compared in constant time, rejected when expired or issued in the future: [`server/app/voice/continuity.py:78`](../../../server/app/voice/continuity.py), [`server/app/voice/continuity.py:82`](../../../server/app/voice/continuity.py), [`server/app/voice/continuity.py:93`](../../../server/app/voice/continuity.py).
- `owner_from_cookie` gives the cookie owner `memory_opt_in=False, tasks_opt_in=False`: [`server/app/voice/continuity.py:100`](../../../server/app/voice/continuity.py), [`server/app/voice/continuity.py:116`](../../../server/app/voice/continuity.py).
- The route tries headers first, then the cookie when a secret is set, and attaches the result to the live session outside ADK state: [`server/app/voice/route.py:282`](../../../server/app/voice/route.py), [`server/app/voice/route.py:284`](../../../server/app/voice/route.py), [`server/app/voice/route.py:177`](../../../server/app/voice/route.py).
- `POST /voice/owner` claims or renews the cookie and never returns the id; `DELETE` clears it: [`server/app/voice/route.py:224`](../../../server/app/voice/route.py), [`server/app/voice/route.py:241`](../../../server/app/voice/route.py).
- The Memory panel switch flips `memory_opt_in` on the live context for that session only: [`server/app/voice/session/memory_panel.py:143`](../../../server/app/voice/session/memory_panel.py).
- One signing key, no rotation (a marked shortcut): [`server/app/voice/continuity.py:73`](../../../server/app/voice/continuity.py).

## Connected to

- **owns:** the cookie format and the headers contract; no storage
- **owned-by:** nothing
- **joins:** [Voice route](../session-wire/voice-route.md) (builds it per connection); [Memory service](../memory-privacy/memory-service.md) (reads scope and identity); [Continuity store](../memory-privacy/continuity-store.md) (keyed by it); [Server app and settings](../session-wire/server-app.md) (owner-cookie settings)
- **looks-like-but-is-not:** Memory (see [Memory service](../memory-privacy/memory-service.md)): "continuity" here is identity plus the guided-task record, not remembered facts.

## If you change this

- **Hits:** [Voice route](../session-wire/voice-route.md); [ADK bridge](../session-wire/adk-bridge.md) (flags read at connect and by the panel); [Memory service](../memory-privacy/memory-service.md); [Continuity store](../memory-privacy/continuity-store.md); [Server app and settings](../session-wire/server-app.md) (settings)
- **Does not hit:** [Privacy policy](../memory-privacy/privacy-policy.md)

## Surfaces

| Surface | Role |
|---|---|
| `route.py` | resolves the identity at connect, serves `/owner` |
| `bridge.py` | reads the flags |
| `useVoiceAssistant.ts` | claims the cookie before connecting |

## See

- Source: [`server/app/voice/continuity.py`](../../../server/app/voice/continuity.py)
- Decision: D-34 in [`docs/decisions/README.md`](../../../docs/decisions/README.md)
