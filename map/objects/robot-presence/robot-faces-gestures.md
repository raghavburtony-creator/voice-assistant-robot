---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-11
commit: c7d85b7
entity: web/src/otto/robot/robot.ts
description: 34 faces with eye glyphs and effects, 20 props, gestures; mouth.ts lip-sync (D-07)
---

# Faces, gestures and mouth

`robot/robot.ts` (faces, eye glyphs, resting mouths, poses, the props Otto wears), `robot/props.ts` (their pop-in and pop-out easing) and `robot/gestures.ts` (body-language moves), with `mouth.ts` for lip-sync (D-07). All pure data and math.

## Why this shape

Faces, gestures and the mouth are pure so tests and the lab can drive them without WebGL. A gesture is `sample(u, t)` offsets weighted by an envelope so nothing snaps on start, end or interrupt; the mouth keeps moving under reduced motion (D-07).

## Shape

- 34 expressions and the face shapes: [`web/src/otto/robot/robot.ts:10`](../../../web/src/otto/robot/robot.ts), [`web/src/otto/robot/robot.ts:99`](../../../web/src/otto/robot/robot.ts); poses: [`web/src/otto/robot/robot.ts:4`](../../../web/src/otto/robot/robot.ts).
- Eye glyphs and resting mouths (append-only shader ids): [`web/src/otto/robot/robot.ts:23`](../../../web/src/otto/robot/robot.ts), [`web/src/otto/robot/robot.ts:31`](../../../web/src/otto/robot/robot.ts); status faces and the mood-map coordinates of the feeling faces: [`web/src/otto/robot/robot.ts:92`](../../../web/src/otto/robot/robot.ts), [`web/src/otto/robot/robot.ts:166`](../../../web/src/otto/robot/robot.ts); tested in [`web/src/otto/robot/robot.test.ts`](../../../web/src/otto/robot/robot.test.ts).
- Face triggers outside this file: failure, glitch and crying in [`web/src/otto/awareness/reactions.ts:125`](../../../web/src/otto/awareness/reactions.ts), [`web/src/otto/awareness/reactions.ts:194`](../../../web/src/otto/awareness/reactions.ts); media, boredom and task faces in [`web/src/otto/awareness/ambient.ts:12`](../../../web/src/otto/awareness/ambient.ts), [`web/src/otto/awareness/ambient.ts:16`](../../../web/src/otto/awareness/ambient.ts), [`web/src/otto/awareness/ambient.ts:22`](../../../web/src/otto/awareness/ambient.ts); low battery in [`web/src/otto/awareness/battery.ts:20`](../../../web/src/otto/awareness/battery.ts).
- 20 props in three slots, combinable (`PROP_SLOTS`, `PROPS`, `PropSet`, `wearing`): [`web/src/otto/robot/robot.ts:61`](../../../web/src/otto/robot/robot.ts), [`web/src/otto/robot/robot.ts:83`](../../../web/src/otto/robot/robot.ts); the eased pop per slot (`createPropEase`, `stepProps`, reduced motion swaps at once): [`web/src/otto/robot/props.ts:30`](../../../web/src/otto/robot/props.ts), [`web/src/otto/robot/props.ts:74`](../../../web/src/otto/robot/props.ts); tested in [`web/src/otto/robot/props.test.ts`](../../../web/src/otto/robot/props.test.ts).
- Fourteen gesture names (four for touch: `wobble`, `wiggle`, `dangle`, `leanInto`): [`web/src/otto/robot/gestures.ts:12`](../../../web/src/otto/robot/gestures.ts); `createGestureController` and `createGestureChannel`: [`web/src/otto/robot/gestures.ts:170`](../../../web/src/otto/robot/gestures.ts), [`web/src/otto/robot/gestures.ts:309`](../../../web/src/otto/robot/gestures.ts).
- `MouthAnalyzer`: five bars from five speech bands, gated: [`web/src/otto/mouth.ts:14`](../../../web/src/otto/mouth.ts), [`web/src/otto/mouth.ts:37`](../../../web/src/otto/mouth.ts), [`web/src/otto/mouth.ts:98`](../../../web/src/otto/mouth.ts).
- The server's avatar lists must equal these: [`server/app/voice/avatar.py:22`](../../../server/app/voice/avatar.py), [`server/app/voice/avatar.py:59`](../../../server/app/voice/avatar.py) (expressions, and `PROP_SLOTS` and `PROPS`).
- `robot.ts`, `props.ts`, `gestures.ts`, `mouth.ts` are in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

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
| Showcase site (`web/src/site/Faces.tsx`, `MoodMap.tsx`, `Wardrobe.tsx`) | draws `FACE_MOOD` and `STATUS_FACES`; the wardrobe dresses Otto from `PROPS` |
| `<otto-mascot>` (`eyes-prop`, `head-prop`, `neck-prop`, `setProp`, `getProps`), `<OttoMascot>` | host API for what he wears |

## See

- Source: [`web/src/otto/robot/robot.ts`](../../../web/src/otto/robot/robot.ts)
- [`web/src/otto/mouth.test.ts`](../../../web/src/otto/mouth.test.ts)
