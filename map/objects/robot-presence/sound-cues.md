---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/sound.ts
description: Synthesised, gesture-gated sound (D-11); soundCues, useGestureSounds
---

# Sound cues

`sound.ts` (with `soundCues.ts`, `useGestureSounds.ts`): tiny robot chirps synthesised with Web Audio, and nothing plays before a user gesture (D-11).

## Why this shape

No audio files. Cues are oscillator notes under 0.6 s so they never talk over Otto, are fired by gesture events (never from voice state or a render loop), and until the visitor has clicked or pressed a key no AudioContext is made and cues are dropped, because a late chirp is worse than none.

## Shape

- Autoplay rule: [`web/src/otto/sound.ts:83`](../../../web/src/otto/sound.ts).
- `CUE_NOTES` and `SoundController`: [`web/src/otto/sound.ts:17`](../../../web/src/otto/sound.ts), [`web/src/otto/sound.ts:50`](../../../web/src/otto/sound.ts).
- Cue names: [`web/src/otto/soundCues.ts:3`](../../../web/src/otto/soundCues.ts).
- Four touch cues (`chirpPurr`, `chirpGiggle`, `chirpDizzy`, `chirpSqueak`) are named by `leanInto`, `wiggle`, `wobble` and `dangle` in `SOUND_SETTINGS.gestureCues`: [`web/src/otto/sound.ts`](../../../web/src/otto/sound.ts), [`web/src/otto/config.ts`](../../../web/src/otto/config.ts).
- `useGestureSounds` maps gestures to cues from settings: [`web/src/otto/useGestureSounds.ts:15`](../../../web/src/otto/useGestureSounds.ts); used in [`web/src/otto/Otto.tsx:133`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md) (gesture events trigger cues)
- **looks-like-but-is-not:** [Audio pipeline](../voice-client/audio-pipeline.md) plays Otto's voice; these are separate synthesised cues.

## If you change this

- **Hits:** [Otto component](../robot-presence/otto-component.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md)
- **Does not hit:** [Audio pipeline](../voice-client/audio-pipeline.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | hears cues after first interaction |
| Config | `volume`, `enabled`, per-gesture cues |

## See

- Source: [`web/src/otto/sound.ts`](../../../web/src/otto/sound.ts)
- [`web/src/otto/sound.test.ts`](../../../web/src/otto/sound.test.ts)
