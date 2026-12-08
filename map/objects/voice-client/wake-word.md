---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/wakeWord.ts
description: Off by default (D-08); useWakeWord
---

# Wake word

`wakeWord.ts` and `useWakeWord.ts`: the opt-in "Hey Otto" phrase that opens the voice guide hands-free. Off by default (D-08).

## Why this shape

It uses the browser's own speech recognition, which in Chrome and Edge sends sound to the browser maker's service while it listens. Nothing reaches the voice server until the phrase is heard, so (per the file's header) the panel says so before it can be turned on, and the option is not offered where the browser has no recognition.

## Shape

- `WAKE_PHRASE` pattern lives in config; `wakeQuery` extracts the question after it: [`web/src/otto/../otto.config.ts:49`](../../../web/src/otto/../otto.config.ts), [`web/src/otto/wakeWord.ts:14`](../../../web/src/otto/wakeWord.ts).
- Stored setting `useWakeSetting`: [`web/src/otto/wakeWord.ts:11`](../../../web/src/otto/wakeWord.ts), [`web/src/otto/wakeWord.ts:126`](../../../web/src/otto/wakeWord.ts).
- `listenForWake` restarts on end and backs off on errors; blocking errors stop it: [`web/src/otto/wakeWord.ts:47`](../../../web/src/otto/wakeWord.ts), [`web/src/otto/wakeWord.ts:58`](../../../web/src/otto/wakeWord.ts).
- `useWakeWord` runs it only when enabled, not paused and the browser can: [`web/src/otto/useWakeWord.ts:21`](../../../web/src/otto/useWakeWord.ts).
- `Otto.tsx` opens the panel and starts a session on wake: [`web/src/otto/Otto.tsx:277`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:281`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **looks-like-but-is-not:** [Speech gate and mic policy](../voice-client/speech-gate.md): the gate shapes turns in an open session; the wake word only opens one.

## If you change this

- **Hits:** [Otto component](../robot-presence/otto-component.md)
- **Does not hit:** [Audio pipeline](../voice-client/audio-pipeline.md); [Voice route](../session-wire/voice-route.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | turns it on |
| Browser speech service | hears the phrase while it listens |

## See

- Source: [`web/src/otto/wakeWord.ts`](../../../web/src/otto/wakeWord.ts)
- [`docs/decisions.md`](../../../docs/decisions.md)
