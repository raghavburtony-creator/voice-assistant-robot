---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/robot/robot.ts
description: Faces and gestures; mouth.ts lip-sync (D-07)
---

# Faces, gestures and mouth

`robot/robot.ts` (faces, poses) and `robot/gestures.ts` (body-language moves), with `mouth.ts` for lip-sync (D-07). All pure data and math.

## Why this shape

Faces, gestures and the mouth are pure so tests and the lab can drive them without WebGL. A gesture is `sample(u, t)` offsets weighted by an envelope so nothing snaps on start, end or interrupt; the mouth keeps moving under reduced motion (D-07).

## Shape

- Seven expressions and the face shapes: [`web/src/otto/robot/robot.ts:5`](../../../web/src/otto/robot/robot.ts), [`web/src/otto/robot/robot.ts:31`](../../../web/src/otto/robot/robot.ts); poses: [`web/src/otto/robot/robot.ts:4`](../../../web/src/otto/robot/robot.ts).
- Ten gesture names: [`web/src/otto/robot/gestures.ts:12`](../../../web/src/otto/robot/gestures.ts); `createGestureController` and `createGestureChannel`: [`web/src/otto/robot/gestures.ts:170`](../../../web/src/otto/robot/gestures.ts), [`web/src/otto/robot/gestures.ts:309`](../../../web/src/otto/robot/gestures.ts).
- `MouthAnalyzer`: five bars from five speech bands, gated: [`web/src/otto/mouth.ts:14`](../../../web/src/otto/mouth.ts), [`web/src/otto/mouth.ts:37`](../../../web/src/otto/mouth.ts), [`web/src/otto/mouth.ts:98`](../../../web/src/otto/mouth.ts).
- The server's avatar lists must equal these: [`server/app/voice/avatar.py:22`](../../../server/app/voice/avatar.py), [`server/app/voice/avatar.py:23`](../../../server/app/voice/avatar.py).
- `robot.ts`, `gestures.ts`, `mouth.ts` are in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Robot renderer](../robot-presence/robot-renderer.md); [Avatar state](../awareness-perception/avatar-state.md); [Audio pipeline](../voice-client/audio-pipeline.md) (the voice analyser feeds the mouth)
- **looks-like-but-is-not:** [Robot renderer](../robot-presence/robot-renderer.md) draws these; it holds no rules.

## If you change this

- **Hits:** [Robot renderer](../robot-presence/robot-renderer.md); [Avatar state](../awareness-perception/avatar-state.md); [Awareness event bus and reactions](../awareness-perception/awareness-events.md); [Sound cues](../robot-presence/sound-cues.md)
- **Does not hit:** [Movement stage](../robot-presence/movement-stage.md)

## Surfaces

| Surface | Role |
|---|---|
| `ClayScene` | reads faces and samples gestures |
| Server avatar events | name them |

## See

- Source: [`web/src/otto/robot/robot.ts`](../../../web/src/otto/robot/robot.ts)
- [`web/src/otto/mouth.test.ts`](../../../web/src/otto/mouth.test.ts)
