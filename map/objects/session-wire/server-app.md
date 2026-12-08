---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/main.py
description: FastAPI app, CORS (D-09), health, settings (config.py)
---

# Server app and settings

The FastAPI app (`main.py`) and its settings (`config.py`): CORS, health, and the session caps.

## Why this shape

One app object mounts one router; every limit that costs money or opens a door (key, origins, caps) is a setting validated at start, so a bad value fails at boot rather than in a session (D-04, D-09).

## Shape

- App, CORS middleware with `settings.cors_origin_list`, `/api/v1/health`, router mount: [`server/app/main.py:14`](../../../server/app/main.py), [`server/app/main.py:15`](../../../server/app/main.py), [`server/app/main.py:20`](../../../server/app/main.py), [`server/app/main.py:25`](../../../server/app/main.py).
- Key is a `SecretStr`, empty by default (the voice guide then reports `not_configured`): [`server/app/config.py:46`](../../../server/app/config.py).
- Caps `max_session_seconds` and `max_sessions`: [`server/app/config.py:52`](../../../server/app/config.py), [`server/app/config.py:53`](../../../server/app/config.py).
- CORS has no wildcard (validator): [`server/app/config.py:78`](../../../server/app/config.py); production means any non-local origin listed: [`server/app/config.py:121`](../../../server/app/config.py).
- Owner-cookie, memory-store and extension settings also live here: [`server/app/config.py:59`](../../../server/app/config.py), [`server/app/config.py:65`](../../../server/app/config.py).

## Connected to

- **owns:** [Voice route](../session-wire/voice-route.md) (mounted router)
- **owned-by:** nothing
- **joins:** [Gemini model and key](../session-wire/gemini-model.md) (reads the key)
- **looks-like-but-is-not:** [Kit config](../packages-host/kit-config.md) is the browser kit's config; this is the server's.

## If you change this

- **Hits:** [Voice route](../session-wire/voice-route.md) (origin and caps read from here); [Gemini model and key](../session-wire/gemini-model.md) (key, API version); [Extension packages](../tools-policy/extension-packages.md) (enabled ids, MCP servers)
- **Does not hit:** [App config and parity](../tools-policy/app-config-parity.md) (pages and commands are `app_config.py`, not `config.py`)

## Surfaces

| Surface | Role |
|---|---|
| Deployment env / `.env` | writes settings |
| `route.py`, `bridge.py`, `model.py` | read `settings` |

## See

- Source: [`server/app/main.py`](../../../server/app/main.py)
- [`server/CLAUDE.md`](../../../server/CLAUDE.md)
