---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/gemini/bridge.ts
description: otto-mascot/gemini: bridge, channels, prompt, transports (refuses raw keys, D-01)
---

# Gemini package

`otto-mascot/gemini`: a bridge that wires a live voice session into Otto (lip-sync, bubble, face, gestures), with channels, system prompt and transports. It refuses raw API keys (D-01).

## Why this shape

The browser must never hold the Gemini key. The bridge accepts a proxy to a backend that holds the key, or a short-lived ephemeral token, and throws on anything that looks like a raw key. It uses no React, element code or SDK, so it drives any object shaped like `VoiceBridgeTarget`.

## Shape

- Key refusal (`apiKey`, `key`, `AIza...` values): [`web/src/otto/gemini/transports.ts:46`](../../../web/src/otto/gemini/transports.ts), [`web/src/otto/gemini/transports.ts:51`](../../../web/src/otto/gemini/transports.ts).
- Proxy url must be `wss:` (`ws:` only for localhost): [`web/src/otto/gemini/transports.ts:132`](../../../web/src/otto/gemini/transports.ts).
- Two transports, proxy (recommended) or live with an ephemeral token: [`web/src/otto/gemini/transports.ts:4-7`](../../../web/src/otto/gemini/transports.ts), [`web/src/otto/gemini/transports.ts:148`](../../../web/src/otto/gemini/transports.ts).
- `createGeminiVoiceBridge` and `mapEvent`: [`web/src/otto/gemini/bridge.ts:86`](../../../web/src/otto/gemini/bridge.ts), [`web/src/otto/gemini/bridge.ts:71`](../../../web/src/otto/gemini/bridge.ts); the target type: [`web/src/otto/gemini/bridge.ts:16`](../../../web/src/otto/gemini/bridge.ts).
- Spoken and visual split of a reply (D-18): [`web/src/otto/gemini/channels.ts:59`](../../../web/src/otto/gemini/channels.ts); prompt: [`web/src/otto/gemini/prompt.ts:32`](../../../web/src/otto/gemini/prompt.ts).
- Open points are marked `[verify]` and left unverified (Q-01 is dropped; the transport is experimental and unsupported), not flagged each time: [`web/src/otto/gemini/transports.ts:40`](../../../web/src/otto/gemini/transports.ts).
- `gemini.js` must not import React or the element: [`web/scripts/check-dist.mjs:49`](../../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:50`](../../../web/scripts/check-dist.mjs).

## Connected to

- **owns:** nothing
- **owned-by:** [Build and exports](../packages-host/build-and-exports.md)
- **joins:** [Element package](../packages-host/element-package.md) (drives it); [Audio pipeline](../voice-client/audio-pipeline.md) (reuses recorder and player)
- **looks-like-but-is-not:** [Gemini model and key](../session-wire/gemini-model.md) is the server's keyed model; this is the browser-side bridge that must never hold the key.

## If you change this

- **Hits:** [Build and exports](../packages-host/build-and-exports.md); [Element package](../packages-host/element-package.md); [Wire protocol](../session-wire/wire-protocol.md) (the proxy transport speaks it)
- **Does not hit:** [Gemini model and key](../session-wire/gemini-model.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)

## Surfaces

| Surface | Role |
|---|---|
| Host apps | import `otto-mascot/gemini` |
| Host backend | provides a proxy or mints tokens |

## See

- Source: [`web/src/otto/gemini/bridge.ts`](../../../web/src/otto/gemini/bridge.ts)
- [`docs/decisions/README.md`](../../../docs/decisions/README.md)
