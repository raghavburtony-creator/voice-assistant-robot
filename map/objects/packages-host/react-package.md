---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/react/OttoMascot.tsx
description: otto-mascot/react
---

# React package

`otto-mascot/react`: `<OttoMascot>` and `useOtto`, the React and Next.js wrapper around the element.

## Why this shape

SSR-safe and thin: the server renders a plain `<otto-mascot>` and the element code is fetched only in the browser after mount. React is the host's (external), so it is never bundled here, and the wrapper reaches the element only through a dynamic import.

## Shape

- Header notes (state set in an effect, memoize `config`, no children): [`web/src/otto/react/OttoMascot.tsx:1-9`](../../../web/src/otto/react/OttoMascot.tsx).
- Dynamic import of the element after mount: [`web/src/otto/react/OttoMascot.tsx:44`](../../../web/src/otto/react/OttoMascot.tsx).
- `OttoMascot` and `useOtto`: [`web/src/otto/react/OttoMascot.tsx:33`](../../../web/src/otto/react/OttoMascot.tsx), [`web/src/otto/react/OttoMascot.tsx:63`](../../../web/src/otto/react/OttoMascot.tsx).
- Attribute and event bridge: [`web/src/otto/react/bridge.ts:25`](../../../web/src/otto/react/bridge.ts), [`web/src/otto/react/bridge.ts:39`](../../../web/src/otto/react/bridge.ts).
- `react.js` must start with `'use client'`, not bundle React, and not define the element: [`web/scripts/check-dist.mjs:36`](../../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:38`](../../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:45`](../../../web/scripts/check-dist.mjs).

## Connected to

- **owns:** nothing
- **owned-by:** [Build and exports](../packages-host/build-and-exports.md)
- **joins:** [Element package](../packages-host/element-package.md)
- **looks-like-but-is-not:** [Otto component](../robot-presence/otto-component.md) is the in-repo React component with voice; this wraps the element.

## If you change this

- **Hits:** [Build and exports](../packages-host/build-and-exports.md); [Element package](../packages-host/element-package.md)
- **Does not hit:** [Gemini package](../packages-host/gemini-package.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)

## Surfaces

| Surface | Role |
|---|---|
| React and Next apps | import `otto-mascot/react` |

## See

- Source: [`web/src/otto/react/OttoMascot.tsx`](../../../web/src/otto/react/OttoMascot.tsx)
- [`web/src/otto/react/react.test.tsx`](../../../web/src/otto/react/react.test.tsx)
