---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/audio.ts
description: 16 kHz mic capture and 24 kHz playback
---

# Audio pipeline

`audio.ts`: microphone to 16 kHz PCM16 frames, and 24 kHz PCM16 speech to the speakers (`startRecorder`, `SpeechPlayer`).

## Why this shape

Gemini Live uses these two rates, so the browser converts: the recorder resamples whatever rate the browser picked down to 16 kHz inside an inlined worklet (no asset to serve), and the player schedules chunks back to back so barge-in can cut them off instantly.

## Shape

- Rates: [`web/src/otto/audio.ts:6`](../../../web/src/otto/audio.ts), [`web/src/otto/audio.ts:7`](../../../web/src/otto/audio.ts); frame size: [`web/src/otto/audio.ts:9`](../../../web/src/otto/audio.ts).
- `startRecorder` returns a `Recorder` with `stop`, `setMuted` and the live stream: [`web/src/otto/audio.ts:48`](../../../web/src/otto/audio.ts), [`web/src/otto/audio.ts:68`](../../../web/src/otto/audio.ts).
- `SpeechPlayer` queues chunks even while the context is suspended (autoplay), resumes on gestures: [`web/src/otto/audio.ts:129`](../../../web/src/otto/audio.ts).
- Echo tail after playback: [`web/src/otto/audio.ts:112`](../../../web/src/otto/audio.ts).
- Loaded lazily by the hook: [`web/src/otto/useVoiceAssistant.ts:185`](../../../web/src/otto/useVoiceAssistant.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **joins:** [Speech gate and mic policy](../voice-client/speech-gate.md) (decides which mic frames go out); [Typed events and output writer](../session-wire/event-output.md) (the 24 kHz source)
- **looks-like-but-is-not:** [Gemini package](../packages-host/gemini-package.md) has its own channels for the direct-to-Gemini path; this is the server-socket path.

## If you change this

- **Hits:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Speech gate and mic policy](../voice-client/speech-gate.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md) (the mouth reads the player's analyser); [Wake word](../voice-client/wake-word.md)
- **Does not hit:** [Sound cues](../robot-presence/sound-cues.md)

## Surfaces

| Surface | Role |
|---|---|
| Microphone and speakers | reads and plays |
| `useVoiceAssistant` | owns both ends |

## See

- Source: [`web/src/otto/audio.ts`](../../../web/src/otto/audio.ts)
- [`web/src/otto/audio.test.ts`](../../../web/src/otto/audio.test.ts)
