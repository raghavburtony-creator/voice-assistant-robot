---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/speechGate.ts
description: Turn gate, barge-in gate, noise floor (D-05); micFramePolicy, micDiagnostic
---

# Speech gate and mic policy

`speechGate.ts` (with `micFramePolicy.ts`, `micDiagnostic.ts`): when a turn is open, when the visitor is credibly speaking over Otto, and which mic frames may leave the browser (D-05).

## Why this shape

A fixed loudness threshold fails: a steady fan is either always speech or hides quiet speech. The gate follows a noise floor (falls fast, rises slowly) with onset and hangover, and keeps three facts apart: a turn is open, the visitor is speaking over Otto, Otto is audible. Core: pure, no audio nodes or timers.

## Shape

- `NoiseFloor`, `SpeechGate`, `BargeInGate`, `OpenMicGate`: [`web/src/otto/speechGate.ts:45`](../../../web/src/otto/speechGate.ts), [`web/src/otto/speechGate.ts:106`](../../../web/src/otto/speechGate.ts), [`web/src/otto/speechGate.ts:212`](../../../web/src/otto/speechGate.ts), [`web/src/otto/speechGate.ts:285`](../../../web/src/otto/speechGate.ts).
- Defaults: [`web/src/otto/speechGate.ts:84`](../../../web/src/otto/speechGate.ts), [`web/src/otto/speechGate.ts:205`](../../../web/src/otto/speechGate.ts).
- Diagnostics carry levels and reasons only, never audio or transcripts: [`web/src/otto/speechGate.ts:19`](../../../web/src/otto/speechGate.ts).
- `micFrameRoute` decides `idle`, `echo-tail`, `barge-in` or `send` per frame; barge-in holds frames locally and is not permission to forward while Otto is audible: [`web/src/otto/micFramePolicy.ts:21`](../../../web/src/otto/micFramePolicy.ts), [`web/src/otto/micFramePolicy.ts:37`](../../../web/src/otto/micFramePolicy.ts).
- Mic constraint check (`echoCancellation` etc.): [`web/src/otto/micDiagnostic.ts:9`](../../../web/src/otto/micDiagnostic.ts).
- All four are in `CORE`: [`web/src/otto/layers.test.ts:9`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [useVoiceAssistant](../voice-client/use-voice-assistant.md) (feeds frames and clock)
- **joins:** [Audio pipeline](../voice-client/audio-pipeline.md)
- **looks-like-but-is-not:** [Wake word](../voice-client/wake-word.md): the wake word opens a session; the gate shapes turns inside one.

## If you change this

- **Hits:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Audio pipeline](../voice-client/audio-pipeline.md)
- **Does not hit:** [Voice route](../session-wire/voice-route.md); [Wake word](../voice-client/wake-word.md)

## Surfaces

| Surface | Role |
|---|---|
| `useVoiceAssistant` | drives with levels and time |
| Lab mic check | reads `micDiagnostic` |

## See

- Source: [`web/src/otto/speechGate.ts`](../../../web/src/otto/speechGate.ts)
- [`web/src/otto/speechGate.test.ts`](../../../web/src/otto/speechGate.test.ts)
- [`web/src/otto/micFramePolicy.test.ts`](../../../web/src/otto/micFramePolicy.test.ts)
