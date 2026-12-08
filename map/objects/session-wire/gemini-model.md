---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/model.py
description: The only place the Gemini key is used (D-01)
---

# Gemini model and key

`keyed_model` builds the ADK `Gemini` model with the server's key; the one place the key is used.

## Why this shape

ADK's `Gemini` has no key field and otherwise reads environment variables. The key comes from settings and is passed through `client_kwargs`, never `os.environ` (D-01).

## Shape

- `keyed_model(name)` returns `Gemini` with `api_key` and `api_version` in `client_kwargs`: [`server/app/voice/model.py:14`](../../../server/app/voice/model.py), [`server/app/voice/model.py:18`](../../../server/app/voice/model.py).
- Only caller is `connect_adk`: [`server/app/voice/bridge.py:217`](../../../server/app/voice/bridge.py).
- Model id and API version are settings: [`server/app/config.py:48`](../../../server/app/config.py), [`server/app/config.py:50`](../../../server/app/config.py).

## Connected to

- **owns:** nothing
- **owned-by:** [Server app and settings](../session-wire/server-app.md)
- **joins:** [ADK bridge](../session-wire/adk-bridge.md)
- **looks-like-but-is-not:** [Gemini package](../packages-host/gemini-package.md) is the browser-side Gemini bridge, which refuses raw keys.

## If you change this

- **Hits:** [ADK bridge](../session-wire/adk-bridge.md); [Voice route](../session-wire/voice-route.md) (`_scrub` matches this key)
- **Does not hit:** [Gemini package](../packages-host/gemini-package.md)

## Surfaces

| Surface | Role |
|---|---|
| `bridge.py` | reads |
| Browser | none: the key never leaves the server |

## See

- Source: [`server/app/voice/model.py`](../../../server/app/voice/model.py)
- [`docs/decisions.md`](../../../docs/decisions.md)
