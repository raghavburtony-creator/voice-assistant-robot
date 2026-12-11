---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/movement/stage.ts
description: Where Otto stands on the page; useStage
---

# Movement stage

`movement/stage.ts` (with `useStage.ts`): where Otto stands on the page, where he is going and how he gets there. `createStage` is the pure state, `useStageHost` feeds it the DOM.

## Why this shape

The app says what should happen and the stage decides how. One destination is kept until the next command and obstacles (the voice panel) only bend it, so Otto walks aside when the panel opens and back when it closes. Under reduced motion he snaps, still clear of obstacles.

## Shape

- Command list and the turning, walking, arriving cycle: [`web/src/otto/movement/stage.ts:80-83`](../../../web/src/otto/movement/stage.ts), [`web/src/otto/movement/stage.ts:258`](../../../web/src/otto/movement/stage.ts), [`web/src/otto/movement/stage.ts:446`](../../../web/src/otto/movement/stage.ts).
- `createStage` and the `StageController`: [`web/src/otto/movement/stage.ts:128`](../../../web/src/otto/movement/stage.ts), [`web/src/otto/movement/stage.ts:79`](../../../web/src/otto/movement/stage.ts).
- `useStageHost` feeds size and obstacles and moves the element; `useOwnStage` is the default: [`web/src/otto/movement/useStage.ts:48`](../../../web/src/otto/movement/useStage.ts), [`web/src/otto/movement/useStage.ts:130`](../../../web/src/otto/movement/useStage.ts).
- The runner walks him to guided targets: [`web/src/otto/guidance/runner.ts:22`](../../../web/src/otto/guidance/runner.ts).
- `carry(x)` lifts him to follow the pointer (`StageFrame.carried`) and `drop()` settles him clear of obstacles, snapping under reduced motion; used by [Touch interactions](../awareness-perception/touch-interactions.md): [`web/src/otto/movement/stage.ts:91`](../../../web/src/otto/movement/stage.ts).
- `stage.ts` is in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [Task runner](../guidance/task-runner.md); [Robot renderer](../robot-presence/robot-renderer.md) (reads `frame`)
- **looks-like-but-is-not:** [Spotlight](../guidance/spotlight.md) rings a target; this moves Otto's body.

## If you change this

- **Hits:** [Robot renderer](../robot-presence/robot-renderer.md); [Task runner](../guidance/task-runner.md); [Otto component](../robot-presence/otto-component.md)
- **Does not hit:** [Idle lifecycle](../robot-presence/idle-lifecycle.md)

## Surfaces

| Surface | Role |
|---|---|
| Host app | can call `stage.moveToElement` |
| Voice panel | acts as an obstacle |

## See

- Source: [`web/src/otto/movement/stage.ts`](../../../web/src/otto/movement/stage.ts)
- [`web/src/otto/movement/stage.test.ts`](../../../web/src/otto/movement/stage.test.ts)
