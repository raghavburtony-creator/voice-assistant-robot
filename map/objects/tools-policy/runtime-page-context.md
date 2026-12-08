---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/runtime.py
description: Runtime page ids, labels and page-scoped context rules (D-23)
---

# Runtime page context

`runtime.py` and `context.py`: the checks on page ids and labels the page reports at runtime, and the context lists that belong to one page only (D-23).

## Why this shape

A host page can report ids the server has never seen. Checking id shape and clipping labels keeps them safe for session state and the model prompt, and clearing page-scoped lists on every page change stops the page you left from authorising the next one.

## Shape

- Id rule, 1 to 64 chars; kept in sync with the web `runtimeId.ts`: [`server/app/voice/runtime.py:7`](../../../server/app/voice/runtime.py), [`server/app/voice/runtime.py:12`](../../../server/app/voice/runtime.py).
- `runtime_title` strips control characters and clips to 80: [`server/app/voice/runtime.py:16`](../../../server/app/voice/runtime.py).
- Page-scoped keys and `clear_page_context`: [`server/app/voice/context.py:4`](../../../server/app/voice/context.py), [`server/app/voice/context.py:7`](../../../server/app/voice/context.py).
- Used on `start` and on a `page` message: [`server/app/voice/route.py:208`](../../../server/app/voice/route.py), [`server/app/voice/bridge.py:266`](../../../server/app/voice/bridge.py).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Page context and budget](../voice-client/page-context.md) (the browser end of the same rule)
- **looks-like-but-is-not:** [App config and parity](../tools-policy/app-config-parity.md): static pages are listed there; runtime ids are validated here.

## If you change this

- **Hits:** [Tool implementations](../tools-policy/tool-implementations.md); [ADK bridge](../session-wire/adk-bridge.md); [Page context and budget](../voice-client/page-context.md); [Voice route](../session-wire/voice-route.md)
- **Does not hit:** [Page snapshot](../awareness-perception/page-snapshot.md) (what the snapshot reads from the DOM is browser-side)

## Surfaces

| Surface | Role |
|---|---|
| `route.py`, `bridge.py`, `tools.py` | call |
| Browser | reports the ids |

## See

- Source: [`server/app/voice/runtime.py`](../../../server/app/voice/runtime.py)
