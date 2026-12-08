---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/app_config.py
description: Pages, commands, system_instruction; must match web/src/otto.config.ts (D-03)
---

# App config and parity

`app_config.py`: this app's pages, commands, languages and the model's `system_instruction`. Its pages and commands must equal the browser's `otto.config.ts` (D-03).

## Why this shape

ADK needs static `Literal`s for the model's enums and the browser needs its own list to check actions (D-02), so the same list lives in three places and a test keeps them equal.

## Shape

- `PAGES`, `PAGE_IDS`, `COMMANDS`: [`server/app/voice/app_config.py:12`](../../../server/app/voice/app_config.py), [`server/app/voice/app_config.py:30`](../../../server/app/voice/app_config.py), [`server/app/voice/app_config.py:45`](../../../server/app/voice/app_config.py).
- `system_instruction` builds the prompt and lists every tool by name: [`server/app/voice/app_config.py:61`](../../../server/app/voice/app_config.py).
- `PageId` and `Command` literals in `tools.py`: [`server/app/voice/tools.py:37`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:38`](../../../server/app/voice/tools.py).
- Browser lists: [`web/src/otto.config.ts:24`](../../../web/src/otto.config.ts), [`web/src/otto.config.ts:35`](../../../web/src/otto.config.ts).
- Parity test reads the web file: [`server/tests/test_voice.py:28`](../../../server/tests/test_voice.py).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Kit config](../packages-host/kit-config.md); [Tool implementations](../tools-policy/tool-implementations.md)
- **looks-like-but-is-not:** [Server app and settings](../session-wire/server-app.md) (`config.py`) is deployment settings; this file is what Otto knows about the app.

## If you change this

- **Hits:** [Tool implementations](../tools-policy/tool-implementations.md); [Message schema](../voice-client/message-schema.md) (command names are checked there); [Demo host app](../packages-host/demo-app.md); [Runtime page context](../tools-policy/runtime-page-context.md) (static pages vs runtime ids)
- **Does not hit:** [Server app and settings](../session-wire/server-app.md)

## Surfaces

| Surface | Role |
|---|---|
| Project owner | edits per project |
| `bridge.py` `connect_adk` | reads `PAGES` and `system_instruction` |

## See

- Source: [`server/app/voice/app_config.py`](../../../server/app/voice/app_config.py)
- [`docs/decisions.md`](../../../docs/decisions.md)
