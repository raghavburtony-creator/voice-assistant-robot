---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/guidance/runner.ts
description: Runs a guided task against the page
---

# Task runner

`guidance/runner.ts`: carries out what the guide asks, by reading the target's rect, scrolling, marking it and driving Otto's body (`attachGuide`).

## Why this shape

The judgement is core and the doing is shell. A new command cancels the plan in flight between steps and restores the face at once; a target that is on the page but not drawn counts as missing with reason `hidden`.

## Shape

- `attachGuide(guide, deps)` returns a detach function: [`web/src/otto/guidance/runner.ts:55`](../../../web/src/otto/guidance/runner.ts); dependencies (stage, gesture, face, speak, settings, situation): [`web/src/otto/guidance/runner.ts:22`](../../../web/src/otto/guidance/runner.ts).
- The target carries `data-otto-guiding` while shown: [`web/src/otto/guidance/runner.ts:6`](../../../web/src/otto/guidance/runner.ts).
- It asks `planGuide` for each request: [`web/src/otto/guidance/runner.ts:16`](../../../web/src/otto/guidance/runner.ts).
- Attached by `Otto.tsx` with a spotlight: [`web/src/otto/Otto.tsx:166`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:167`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [Guide](../guidance/guide.md); [Spotlight](../guidance/spotlight.md); [Guide targets](../guidance/guide-targets.md); [Movement stage](../robot-presence/movement-stage.md)
- **looks-like-but-is-not:** [Guide](../guidance/guide.md) decides how much to show; this shows it.

## If you change this

- **Hits:** [Spotlight](../guidance/spotlight.md); [Movement stage](../robot-presence/movement-stage.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md)
- **Does not hit:** [Guided task](../guidance/guided-task.md); [Task engine and workers](../tools-policy/task-engine.md)

## Surfaces

| Surface | Role |
|---|---|
| Page DOM | reads rects, scrolls, sets an attribute |
| Otto's body | drives |

## See

- Source: [`web/src/otto/guidance/runner.ts`](../../../web/src/otto/guidance/runner.ts)
- [`web/src/otto/guidance/runner.test.ts`](../../../web/src/otto/guidance/runner.test.ts)
