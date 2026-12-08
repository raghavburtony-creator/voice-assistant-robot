---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/App.tsx
description: App.tsx, main.tsx, otto.config.ts: the host the kit never imports
---

# Demo host app

`App.tsx`, `main.tsx` and `otto.config.ts`: the host app the kit never imports. A replaceable demo of three pages, two commands and one guided task.

## Why this shape

The demo is the one place that joins the kit to an app. The kit is imported from `./otto` and never the other way round (D-13); a new project keeps `<Otto />` and the `onAction` handler and replaces the rest.

## Shape

- Header says to replace the file and keep `<Otto />` and `onAction`: [`web/src/App.tsx:1-2`](../../../web/src/App.tsx).
- `onAction` handles checked actions: [`web/src/App.tsx:48`](../../../web/src/App.tsx); `<Otto>` mounted: [`web/src/App.tsx:125`](../../../web/src/App.tsx).
- Registers a guided task and publishes page context: [`web/src/App.tsx:21`](../../../web/src/App.tsx), [`web/src/App.tsx:63`](../../../web/src/App.tsx).
- Pages, commands, wake phrase, mascot config; must match the server: [`web/src/otto.config.ts:24`](../../../web/src/otto.config.ts), [`web/src/otto.config.ts:35`](../../../web/src/otto.config.ts), [`web/src/otto.config.ts:49`](../../../web/src/otto.config.ts), [`web/src/otto.config.ts:56`](../../../web/src/otto.config.ts).
- Mount: [`web/src/main.tsx`](../../../web/src/main.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [App config and parity](../tools-policy/app-config-parity.md); [Otto component](../robot-presence/otto-component.md); [Kit config](../packages-host/kit-config.md)
- **looks-like-but-is-not:** [Lab](../packages-host/lab.md) is the keyless sandbox; this is the demo app.

## If you change this

- **Hits:** [App config and parity](../tools-policy/app-config-parity.md); [Message schema](../voice-client/message-schema.md); [Kit config](../packages-host/kit-config.md)
- **Does not hit:** [Element package](../packages-host/element-package.md); [Build and exports](../packages-host/build-and-exports.md)

## Surfaces

| Surface | Role |
|---|---|
| Developers adopting the kit | copy and edit |
| `vite dev` at `/` | serves it |

## See

- Source: [`web/src/App.tsx`](../../../web/src/App.tsx)
- [`README.md`](../../../README.md)
