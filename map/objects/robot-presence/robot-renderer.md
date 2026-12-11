---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-11
commit: 799f12a
entity: web/src/otto/robot/OttoRobot.tsx
description: Vendored WebGL shader robot (D-10, D-12); ClayScene, clay-robot.tsx
---

# Robot renderer

The vendored WebGL shader robot: Originkit's `clay-robot.tsx` with marked Otto changes, driven by `ClayScene.tsx` and lazy-loaded by `OttoRobot.tsx` (D-10, D-12).

## Why this shape

The robot keeps its own life and Otto drives it from outside through one `control` hook, once per frame. It is only a picture: hidden from screen readers and the Tab order, and where WebGL 2 is missing nothing is drawn while the rest of Otto still works (D-06).

## Shape

- `OttoRobot` lazy-loads `ClayScene` and is hidden from assistive tech: [`web/src/otto/robot/OttoRobot.tsx:13`](../../../web/src/otto/robot/OttoRobot.tsx), [`web/src/otto/robot/OttoRobot.tsx:98`](../../../web/src/otto/robot/OttoRobot.tsx).
- `ClayScene` drives pose, expression, mouth, gestures, locomotion and sleep: [`web/src/otto/robot/ClayScene.tsx:82`](../../../web/src/otto/robot/ClayScene.tsx); the animated glyphs that freeze under reduced motion: [`web/src/otto/robot/ClayScene.tsx:56`](../../../web/src/otto/robot/ClayScene.tsx); imports the vendored robot at [`web/src/otto/robot/ClayScene.tsx:17`](../../../web/src/otto/robot/ClayScene.tsx).
- What Otto wears: `ClayScene` steps the prop easing each frame ([`web/src/otto/robot/ClayScene.tsx:238`](../../../web/src/otto/robot/ClayScene.tsx)) and hands the ids to a props variant of the shader that is compiled only when something is worn (`PROPS_GLSL`: [`web/src/components/originkit/ui/clay-robot.tsx:1131`](../../../web/src/components/originkit/ui/clay-robot.tsx)); `OttoRobot` exposes `data-worn`, a test hook, and stays `aria-hidden`: [`web/src/otto/robot/OttoRobot.tsx:105`](../../../web/src/otto/robot/OttoRobot.tsx).
- WebGL check: [`web/src/otto/robot/environment.ts`](../../../web/src/otto/robot/environment.ts).
- Vendored file with `Otto:` markers (re-apply after `npx originkit add clay-robot`): [`web/src/components/originkit/ui/clay-robot.tsx:176`](../../../web/src/components/originkit/ui/clay-robot.tsx), [`web/src/components/originkit/ui/clay-robot.tsx:241`](../../../web/src/components/originkit/ui/clay-robot.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md) (through OttoDock and OttoStage)
- **joins:** [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md) (the faces and moves it plays); [Movement stage](../robot-presence/movement-stage.md) (locomotion)
- **looks-like-but-is-not:** [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md) holds the pure data; this card is the drawing.

## If you change this

- **Hits:** [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Movement stage](../robot-presence/movement-stage.md)
- **Does not hit:** [Spotlight](../guidance/spotlight.md); [Audio pipeline](../voice-client/audio-pipeline.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | sees; screen readers skip it |
| Host | none |

## See

- Source: [`web/src/otto/robot/OttoRobot.tsx`](../../../web/src/otto/robot/OttoRobot.tsx)
- [`docs/source-attribution.md`](../../../docs/source-attribution.md)
