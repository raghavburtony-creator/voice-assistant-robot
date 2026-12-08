---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/guidance/targets.ts
description: Host-listed targets; observe.ts and hidden.ts
---

# Guide targets

`guidance/targets.ts` (with `observe.ts`, `hidden.ts`): the host-listed targets and tasks Otto may show, and the observers that watch what the visitor does.

## Why this shape

Otto can only point at what the page reports. A target is registered in markup (`data-otto-target`) or code, and the voice's `show_target` accepts only ids the page reported. Private subtrees and Otto's own panel are never listed to the model.

## Shape

- Register, find, list targets: [`web/src/otto/guidance/targets.ts:56`](../../../web/src/otto/guidance/targets.ts), [`web/src/otto/guidance/targets.ts:64`](../../../web/src/otto/guidance/targets.ts), [`web/src/otto/guidance/targets.ts:84`](../../../web/src/otto/guidance/targets.ts).
- Register and list tasks: [`web/src/otto/guidance/targets.ts:130`](../../../web/src/otto/guidance/targets.ts), [`web/src/otto/guidance/targets.ts:137`](../../../web/src/otto/guidance/targets.ts).
- A hidden target is flagged; private elements excluded: [`web/src/otto/guidance/hidden.ts:4`](../../../web/src/otto/guidance/hidden.ts), [`web/src/otto/guidance/hidden.ts:12`](../../../web/src/otto/guidance/hidden.ts).
- `observeGuidance` turns clicks, typing and app events into observations for the active task and passes help targets to the help judge: [`web/src/otto/guidance/observe.ts:27`](../../../web/src/otto/guidance/observe.ts).
- `Otto.tsx` publishes both lists as page context, capped: [`web/src/otto/Otto.tsx:197`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:205`](../../../web/src/otto/Otto.tsx).
- Server tool that accepts only reported ids: [`server/app/voice/tools.py:139`](../../../server/app/voice/tools.py).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Page context and budget](../voice-client/page-context.md); [Guide](../guidance/guide.md); [Page snapshot](../awareness-perception/page-snapshot.md)
- **looks-like-but-is-not:** [Page snapshot](../awareness-perception/page-snapshot.md) lists targets inside the page snapshot; this is where they are registered.

## If you change this

- **Hits:** [Guide](../guidance/guide.md); [Guided task](../guidance/guided-task.md); [Task runner](../guidance/task-runner.md); [Page context and budget](../voice-client/page-context.md); [Tool implementations](../tools-policy/tool-implementations.md)
- **Does not hit:** [Spotlight](../guidance/spotlight.md)

## Surfaces

| Surface | Role |
|---|---|
| Host markup and code | register |
| Voice model | chooses among reported ids |

## See

- Source: [`web/src/otto/guidance/targets.ts`](../../../web/src/otto/guidance/targets.ts)
- [`web/src/otto/guidance/task.test.ts`](../../../web/src/otto/guidance/task.test.ts)
