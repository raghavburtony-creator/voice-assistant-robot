---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/guidance/spotlight.ts
description: Highlighting a target on the page
---

# Spotlight

`guidance/spotlight.ts`: a soft ring around what Otto is showing (`createSpotlight`).

## Why this shape

It is decorative and never in the visitor's way: `pointer-events: none`, no focus, dismissible with Escape or a press, aria-hidden because the words are in the panel (D-06), and no fade under reduced motion (D-07).

## Shape

- `createSpotlight` and its options: [`web/src/otto/guidance/spotlight.ts:39`](../../../web/src/otto/guidance/spotlight.ts), [`web/src/otto/guidance/spotlight.ts:17`](../../../web/src/otto/guidance/spotlight.ts).
- One fixed-position element made on first show and removed by `dispose()`; a frame loop runs only while the ring is up: [`web/src/otto/guidance/spotlight.ts:49`](../../../web/src/otto/guidance/spotlight.ts), [`web/src/otto/guidance/spotlight.ts:71`](../../../web/src/otto/guidance/spotlight.ts), [`web/src/otto/guidance/spotlight.ts:106`](../../../web/src/otto/guidance/spotlight.ts).
- The runner rings a target only for point, approach or explain: [`web/src/otto/guidance/runner.ts:93`](../../../web/src/otto/guidance/runner.ts).
- Created in `Otto.tsx`: [`web/src/otto/Otto.tsx:166`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Task runner](../guidance/task-runner.md)
- **joins:** nothing
- **looks-like-but-is-not:** [Guide targets](../guidance/guide-targets.md) says what can be shown; this draws the ring.

## If you change this

- **Hits:** [Task runner](../guidance/task-runner.md)
- **Does not hit:** [Guide](../guidance/guide.md); [Robot renderer](../robot-presence/robot-renderer.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | sees the ring, dismisses it |
| Screen readers | none |

## See

- Source: [`web/src/otto/guidance/spotlight.ts`](../../../web/src/otto/guidance/spotlight.ts)
- [`web/src/otto/guidance/spotlight.test.ts`](../../../web/src/otto/guidance/spotlight.test.ts)
