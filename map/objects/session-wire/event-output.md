---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/events.py
description: Typed model events and the one ordered writer to the browser
---

# Typed events and output writer

`events.py` turns ADK live events into typed `VoiceEvent`s; `output.py` is the one ordered writer that sends them to the browser.

## Why this shape

Before the split, the task reading the model also awaited every send, so a stalled browser stopped the model. Now the model side only queues and `run` is the single writer; speech past a cap is dropped, control messages never are.

## Shape

- `VoiceEvent` union and `EventTranslator.translate`: [`server/app/voice/events.py:48`](../../../server/app/voice/events.py), [`server/app/voice/events.py:70`](../../../server/app/voice/events.py).
- Transcript chunk then whole-text duplicates are suppressed per role: [`server/app/voice/events.py:56`](../../../server/app/voice/events.py).
- `OutputChannel`, audio cap of 2 MiB (about 43 s): [`server/app/voice/output.py:24`](../../../server/app/voice/output.py), [`server/app/voice/output.py:27`](../../../server/app/voice/output.py).
- `interrupt()` drops queued audio, keeps control messages, queues `interrupted`: [`server/app/voice/output.py:55`](../../../server/app/voice/output.py).
- Oldest audio goes first past the cap: [`server/app/voice/output.py:63`](../../../server/app/voice/output.py).
- `run` is the single writer; `flush` waits for the queue before `ended`: [`server/app/voice/output.py:75`](../../../server/app/voice/output.py), [`server/app/voice/output.py:93`](../../../server/app/voice/output.py).

## Connected to

- **owns:** nothing
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md)
- **joins:** [Audio pipeline](../voice-client/audio-pipeline.md) (plays the 24 kHz audio); [Speech gate and mic policy](../voice-client/speech-gate.md)
- **looks-like-but-is-not:** [Wire protocol](../session-wire/wire-protocol.md) lists message shapes; this card is how they are ordered and delivered.

## If you change this

- **Hits:** [ADK bridge](../session-wire/adk-bridge.md); [Audio pipeline](../voice-client/audio-pipeline.md) (barge-in relies on `interrupted`)
- **Does not hit:** [Voice route](../session-wire/voice-route.md)

## Surfaces

| Surface | Role |
|---|---|
| `Bridge` | feeds `out`, runs the writer |
| `server/tests/test_voice_split.py` | tests ordering and interruption |

## See

- Source: [`server/app/voice/events.py`](../../../server/app/voice/events.py)
- [`server/tests/test_voice_split.py`](../../../server/tests/test_voice_split.py)
