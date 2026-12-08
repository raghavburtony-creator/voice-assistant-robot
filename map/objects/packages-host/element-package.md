---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/element/element.ts
description: <otto-mascot> and createOtto
---

# Element package

`<otto-mascot>` and `createOtto`: Otto as a custom element for any page or framework (the `otto-mascot` package root).

## Why this shape

The element ships React and ReactDOM inside its own shadow root so a page needs nothing else, and it never reaches the app config. Removing the element disposes everything and adding it back starts again. The root bundle must contain no adapter code.

## Shape

- `OttoMascotElement`, reactive attributes, and `defineOttoMascot`: [`web/src/otto/element/element.ts:30`](../../../web/src/otto/element/element.ts), [`web/src/otto/element/element.ts:112`](../../../web/src/otto/element/element.ts); header lists attributes, methods and events: [`web/src/otto/element/element.ts:1-12`](../../../web/src/otto/element/element.ts).
- `disconnectedCallback` disposes: [`web/src/otto/element/element.ts:56`](../../../web/src/otto/element/element.ts).
- `createOtto` attaches an open shadow root: [`web/src/otto/element/createOtto.tsx:167`](../../../web/src/otto/element/createOtto.tsx), [`web/src/otto/element/createOtto.tsx:175`](../../../web/src/otto/element/createOtto.tsx).
- Public exports of the root: [`web/src/otto/element/index.ts`](../../../web/src/otto/element/index.ts).
- Never imports `otto.config.ts`: [`web/src/otto/layers.test.ts:88`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [Build and exports](../packages-host/build-and-exports.md)
- **joins:** [React package](../packages-host/react-package.md) (wraps it); [Layer rule](../packages-host/layer-rule.md); [Kit config](../packages-host/kit-config.md)
- **looks-like-but-is-not:** [Otto component](../robot-presence/otto-component.md) (`Otto.tsx`) is the full React voice component; the element is the mascot without the app's voice panel.

## If you change this

- **Hits:** [React package](../packages-host/react-package.md); [Gemini package](../packages-host/gemini-package.md); [Build and exports](../packages-host/build-and-exports.md); [`web/preview/index.html`](../../../web/preview/index.html)
- **Does not hit:** [Demo host app](../packages-host/demo-app.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)

## Surfaces

| Surface | Role |
|---|---|
| Host pages | use the tag or `createOtto` |
| `web/preview/` | playground |

## See

- Source: [`web/src/otto/element/element.ts`](../../../web/src/otto/element/element.ts)
- [`README.md`](../../../README.md)
