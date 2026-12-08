---
type: process
status: verified
verified: 2026-12-08
commit: aaf7a44
description: Mic audio up, speech and transcripts down, barge-in
consumes: [../objects/voice-client/audio-pipeline.md, ../objects/voice-client/speech-gate.md, ../objects/session-wire/adk-bridge.md, ../objects/session-wire/event-output.md]
produces: [../objects/session-wire/event-output.md]
---

# Voice turn

The visitor's speech goes up as 16 kHz PCM, the model's speech and transcripts come back down through one writer, and speaking over Otto cuts his speech off on both sides.

## Input → Movement → Output

Input: microphone frames (50 ms, 16 kHz). Movement: the browser decides per frame whether to send, hold or drop it; the server forwards audio to Gemini, turns each model event into typed events and queues them on one output channel. Output: 24 kHz speech and `transcript`, `interrupted` and `turn_complete` messages in the order the model made them.

## Why this shape

Two gates sit in the browser so a fan or Otto's own echo is not streamed (and billed) as speech. On the server the model side only queues and one writer sends, so a stalled browser cannot stop the model from being read, and an interruption can still drop audio that was already queued.

## Steps

1. The recorder yields 50 ms frames of 16 kHz PCM16: [`web/src/otto/audio.ts:6`](../../web/src/otto/audio.ts), [`web/src/otto/audio.ts:9`](../../web/src/otto/audio.ts), [`web/src/otto/audio.ts:68`](../../web/src/otto/audio.ts).
2. Each frame is routed by `micFrameRoute`: `idle` (not transmitting) is dropped, `echo-tail` is discarded, `barge-in` is held for the gate, `send` goes up: [`web/src/otto/micFramePolicy.ts:37`](../../web/src/otto/micFramePolicy.ts), [`web/src/otto/useVoiceAssistant.ts:453`](../../web/src/otto/useVoiceAssistant.ts).
3. While Otto is quiet, an open mic sends only a validated turn (`OpenMicGate`, with a short pre-roll); push-to-talk sends frames while Talk is pressed: [`web/src/otto/useVoiceAssistant.ts:481`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:482`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/speechGate.ts:285`](../../web/src/otto/speechGate.ts).
4. While Otto is audible, frames are held until `BargeInGate` sees sustained speech above the room's noise floor; then the page cuts Otto off and the held frames go first: [`web/src/otto/useVoiceAssistant.ts:470`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:471`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/speechGate.ts:212`](../../web/src/otto/speechGate.ts).
5. Server `browser_to_model` reads each binary frame; a frame of 1 to 64 KiB goes to Gemini as PCM, anything else is skipped: [`server/app/voice/bridge.py:647`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:654`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:156`](../../server/app/voice/bridge.py).
6. Releasing Talk or muting sends `mic_off`, which ends the audio stream: [`web/src/otto/useVoiceAssistant.ts:336`](../../web/src/otto/useVoiceAssistant.ts), [`server/app/voice/bridge.py:685`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:168`](../../server/app/voice/bridge.py).
7. `model_to_browser` reads ADK events and turns each into typed events: [`server/app/voice/bridge.py:884`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:910`](../../server/app/voice/bridge.py). `EventTranslator` emits `Interrupted`, `Speech` from inline audio, user and assistant `Transcript` (a finished transcript is dropped if its chunks already went out) and `TurnComplete`: [`server/app/voice/events.py:72`](../../server/app/voice/events.py), [`server/app/voice/events.py:78`](../../server/app/voice/events.py), [`server/app/voice/events.py:63`](../../server/app/voice/events.py), [`server/app/voice/events.py:81`](../../server/app/voice/events.py).
8. `_deliver` queues each on the output channel and never waits on the socket: [`server/app/voice/bridge.py:870`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:873`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:877`](../../server/app/voice/bridge.py). `interrupt()` drops queued audio, keeps control messages, then queues `interrupted`: [`server/app/voice/output.py:55`](../../server/app/voice/output.py), [`server/app/voice/output.py:58`](../../server/app/voice/output.py).
9. The one writer sends the queue in order, bytes for audio and JSON for the rest: [`server/app/voice/output.py:75`](../../server/app/voice/output.py), [`server/app/voice/output.py:87`](../../server/app/voice/output.py), [`server/app/voice/bridge.py:914`](../../server/app/voice/bridge.py).
10. Browser: binary frames go to `SpeechPlayer` (24 kHz) and set status `speaking`; `transcript` extends the open line; `interrupted` flushes the player; `turn_complete` ends the turn: [`web/src/otto/audio.ts:7`](../../web/src/otto/audio.ts), [`web/src/otto/useVoiceAssistant.ts:551`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:574`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:580`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:581`](../../web/src/otto/useVoiceAssistant.ts).
11. A barge-in on the page stops playback at once and drops the rest of the turn still arriving, until the server's `interrupted` or `turn_complete` ends the turn: [`web/src/otto/useVoiceAssistant.ts:717`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/audio.ts:260`](../../web/src/otto/audio.ts), [`web/src/otto/audio.ts:236`](../../web/src/otto/audio.ts).

## Stops

- A frame over 64 KiB, or empty, is dropped without a message: [`server/app/voice/bridge.py:654`](../../server/app/voice/bridge.py).
- Queued audio is capped at 2 MiB; past it the oldest audio is dropped, control messages stay: [`server/app/voice/output.py:24`](../../server/app/voice/output.py), [`server/app/voice/output.py:64`](../../server/app/voice/output.py).
- A closed socket ends the writer quietly and a browser `disconnect` or `stop` ends the browser pump: [`server/app/voice/output.py:90`](../../server/app/voice/output.py), [`server/app/voice/bridge.py:650`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:716`](../../server/app/voice/bridge.py).
- When the model pump ends cleanly, everything queued is flushed before `ended`: [`server/app/voice/bridge.py:912`](../../server/app/voice/bridge.py).
- An open mic turns itself off after 60 quiet seconds: [`web/src/otto/useVoiceAssistant.ts:167`](../../web/src/otto/useVoiceAssistant.ts).

## If you change this

- **Hits:** [Audio pipeline](../objects/voice-client/audio-pipeline.md); [Speech gate and mic policy](../objects/voice-client/speech-gate.md); [ADK bridge](../objects/session-wire/adk-bridge.md); [Typed events and output writer](../objects/session-wire/event-output.md); [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md)
- **Does not hit:** [Wire protocol](../objects/session-wire/wire-protocol.md) (the message shapes are unchanged by how audio is gated); [Tool registry](../objects/tools-policy/tool-registry.md) (tool calls ride the same model events but are their own flow, see tool-call-chain)

## Surfaces

| Surface | Role |
|---|---|
| `audio.ts` | recorder and speech player |
| `speechGate.ts`, `micFramePolicy.ts` | decide what is sent and when Otto is cut off |
| `bridge.py` | forwards audio, translates events |
| `events.py`, `output.py` | typed events and the one writer |

## See

- Objects: [Audio pipeline](../objects/voice-client/audio-pipeline.md), [Speech gate and mic policy](../objects/voice-client/speech-gate.md), [ADK bridge](../objects/session-wire/adk-bridge.md), [Typed events and output writer](../objects/session-wire/event-output.md)
- Source: [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py), [`server/app/voice/output.py`](../../server/app/voice/output.py), [`web/src/otto/useVoiceAssistant.ts`](../../web/src/otto/useVoiceAssistant.ts)
