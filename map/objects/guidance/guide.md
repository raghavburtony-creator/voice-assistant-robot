---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/guidance/guide.ts
description: Host says what, Otto decides how (D-14)
---

# Guide

`guidance/guide.ts`: the host says what to show; Otto decides how much (D-14). `planGuide` is the pure judgement, `createOttoGuide` the channel the host and Otto share.

## Why this shape

A request gets the smallest guide that says enough: skip, offer, glance, point, approach or explain. The visitor asking, or a task step, gets point or approach; the app suggesting respects attention first and its explicit mode is capped at point unless major. Each decision records why.

## Shape

- Sizes and the header table: [`web/src/otto/guidance/guide.ts:1-22`](../../../web/src/otto/guidance/guide.ts); `GuideSize`, `GuidePlan`: [`web/src/otto/guidance/guide.ts:72`](../../../web/src/otto/guidance/guide.ts), [`web/src/otto/guidance/guide.ts:73`](../../../web/src/otto/guidance/guide.ts).
- `planGuide(request, target, situation, settings)`: [`web/src/otto/guidance/guide.ts:77`](../../../web/src/otto/guidance/guide.ts).
- Request shape and reasons (`asked`, `task`, `app`): [`web/src/otto/guidance/guide.ts:32`](../../../web/src/otto/guidance/guide.ts), [`web/src/otto/guidance/guide.ts:36`](../../../web/src/otto/guidance/guide.ts).
- The channel the host uses: `OttoGuide` and `createOttoGuide`: [`web/src/otto/guidance/guide.ts:155`](../../../web/src/otto/guidance/guide.ts), [`web/src/otto/guidance/guide.ts:176`](../../../web/src/otto/guidance/guide.ts).
- Listed in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** [Guided task](../guidance/guided-task.md) (via `startTask`)
- **owned-by:** nothing
- **joins:** [Task runner](../guidance/task-runner.md) (carries the plan out); [Guide targets](../guidance/guide-targets.md); [Help offers](../guidance/help-offers.md); [Friction detection](../guidance/friction.md)
- **looks-like-but-is-not:** [Task runner](../guidance/task-runner.md) does the plan; this decides it.

## If you change this

- **Hits:** [Task runner](../guidance/task-runner.md); [Guided task](../guidance/guided-task.md); [Help offers](../guidance/help-offers.md); [Friction detection](../guidance/friction.md); [Otto component](../robot-presence/otto-component.md); host code that calls `guide.show`, `App.tsx`
- **Does not hit:** [Task engine and workers](../tools-policy/task-engine.md); [Awareness event bus and reactions](../awareness-perception/awareness-events.md)

## Surfaces

| Surface | Role |
|---|---|
| Host app | calls `show`, `startTask`, subscribes |
| `Otto.tsx` | attaches the runner |

## See

- Source: [`web/src/otto/guidance/guide.ts`](../../../web/src/otto/guidance/guide.ts)
- [`web/src/otto/guidance/guide.test.ts`](../../../web/src/otto/guidance/guide.test.ts)
