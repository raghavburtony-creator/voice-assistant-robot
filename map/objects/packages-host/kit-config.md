---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/config.ts
description: Core defaults, useOttoConfig, storage
---

# Kit config

`config.ts` (the kit's `OttoConfig`: defaults, themes, `defineOttoConfig`) with `useOttoConfig.ts` and `storage.ts`. Not the app's `otto.config.ts`.

## Why this shape

A standalone, per-instance settings object: every value has a default and an override names only what it changes, so each `<Otto>` or `<otto-mascot>` can differ. Storage can be blocked, so every access is guarded and falls back to memory for the visit.

## Shape

- `OttoConfig` type and `BASE` defaults: [`web/src/otto/config.ts:15`](../../../web/src/otto/config.ts), [`web/src/otto/config.ts:135`](../../../web/src/otto/config.ts); themes: [`web/src/otto/config.ts:185`](../../../web/src/otto/config.ts).
- `deepMerge` (arrays are replaced) and `defineOttoConfig`: [`web/src/otto/config.ts:215`](../../../web/src/otto/config.ts), [`web/src/otto/config.ts:230`](../../../web/src/otto/config.ts).
- Defaults worth knowing: `proactiveHelpEnabled: false`, `includeSelection: false`: [`web/src/otto/config.ts:176`](../../../web/src/otto/config.ts), [`web/src/otto/config.ts:178`](../../../web/src/otto/config.ts).
- `useOttoConfig` and its provider: [`web/src/otto/useOttoConfig.ts:10`](../../../web/src/otto/useOttoConfig.ts), [`web/src/otto/useOttoConfig.ts:14`](../../../web/src/otto/useOttoConfig.ts).
- Guarded storage with a memory fallback: [`web/src/otto/storage.ts:17`](../../../web/src/otto/storage.ts), [`web/src/otto/storage.ts:40`](../../../web/src/otto/storage.ts).
- The app builds its own from this: [`web/src/otto.config.ts:56`](../../../web/src/otto.config.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Demo host app](../packages-host/demo-app.md) (`otto.config.ts` passes overrides); [Element package](../packages-host/element-package.md)
- **looks-like-but-is-not:** [App config and parity](../tools-policy/app-config-parity.md) and `web/src/otto.config.ts` hold pages and commands; this is the mascot's look and behaviour settings.

## If you change this

- **Hits:** [Element package](../packages-host/element-package.md); [Otto component](../robot-presence/otto-component.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md); [Guide](../guidance/guide.md); [Awareness event bus and reactions](../awareness-perception/awareness-events.md)
- **Does not hit:** [App config and parity](../tools-policy/app-config-parity.md); [Server app and settings](../session-wire/server-app.md)

## Surfaces

| Surface | Role |
|---|---|
| Host app and `<otto-mascot>` config property | override |
| Kit code | reads via `useOttoConfig` |

## See

- Source: [`web/src/otto/config.ts`](../../../web/src/otto/config.ts)
- [`README.md`](../../../README.md)
