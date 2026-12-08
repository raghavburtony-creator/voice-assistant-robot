---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/lab.tsx
description: Keyless sandbox with fakeServer.ts speaking the real protocol
---

# Lab

`lab.tsx` (served at `lab.html`): the keyless sandbox where everything about Otto can be tried, with `lab/fakeServer.ts` speaking the real protocol.

## Why this shape

The lab needs no server and no Gemini key, yet runs the real `useVoiceAssistant`, player, mouth and barge-in against a fake server that behaves like a WebSocket and speaks `route.py`'s protocol. A protocol change therefore needs the fake updated too.

## Shape

- What the lab covers (movement, idle, body, voice, guidance, embodied, awareness): [`web/src/lab.tsx:1-20`](../../../web/src/lab.tsx).
- `FakeVoiceServer` and its stated protocol source: [`web/src/lab/fakeServer.ts:79`](../../../web/src/lab/fakeServer.ts), [`web/src/lab/fakeServer.ts:2`](../../../web/src/lab/fakeServer.ts).
- The lab passes it as `createSocket`: [`web/src/lab.tsx:180`](../../../web/src/lab.tsx), [`web/src/lab.tsx:592`](../../../web/src/lab.tsx).
- Playwright serves `lab.html`: [`web/playwright.config.ts:24`](../../../web/playwright.config.ts).
- The kit never imports the lab: [`web/src/otto/layers.test.ts:80`](../../../web/src/otto/layers.test.ts).
- Fake sign recogniser is lab-only and checked out of the library: [`web/scripts/check-dist.mjs:55`](../../../web/scripts/check-dist.mjs).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Wire protocol](../session-wire/wire-protocol.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **looks-like-but-is-not:** [Demo host app](../packages-host/demo-app.md) is the app sample; the lab is a test bench.

## If you change this

- **Hits:** [Wire protocol](../session-wire/wire-protocol.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); `web/e2e/lab.spec.ts` and other Playwright specs
- **Does not hit:** [Voice route](../session-wire/voice-route.md); [Build and exports](../packages-host/build-and-exports.md)

## Surfaces

| Surface | Role |
|---|---|
| Developers and Playwright | drive it |
| Production | not shipped |

## See

- Source: [`web/src/lab.tsx`](../../../web/src/lab.tsx)
- [`web/CLAUDE.md`](../../../web/CLAUDE.md)
