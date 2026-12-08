---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/guidance/help.ts
description: Otto offers help himself (D-16); core rules
---

# Help offers

`guidance/help.ts`: when an app event is something the visitor may need help with, Otto offers it himself (D-16). Pure judge in the core rules.

## Why this shape

Most events only get a reaction; help is for events that name a `help` target. One failure may be a slip, so the same failure within the window, or a major one, earns an offer; success clears the failures.

## Shape

- Event table (attention, failure, waiting, success): [`web/src/otto/guidance/help.ts:5-13`](../../../web/src/otto/guidance/help.ts).
- `createHelpJudge(settings)`: [`web/src/otto/guidance/help.ts:21`](../../../web/src/otto/guidance/help.ts); uses `helpAfterFailures` and `helpWindowMs`: [`web/src/otto/guidance/help.ts:16`](../../../web/src/otto/guidance/help.ts).
- Fed by `observeGuidance`: [`web/src/otto/guidance/observe.ts:27`](../../../web/src/otto/guidance/observe.ts).
- In `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Guide](../guidance/guide.md); [Awareness event bus and reactions](../awareness-perception/awareness-events.md) (the events it judges)
- **looks-like-but-is-not:** [Friction detection](../guidance/friction.md): that watches forms; this judges named app events.

## If you change this

- **Hits:** [Guide](../guidance/guide.md)
- **Does not hit:** [Friction detection](../guidance/friction.md); [Otto component](../robot-presence/otto-component.md)

## Surfaces

| Surface | Role |
|---|---|
| Host app | names `help` targets on events |
| Visitor | sees an offer |

## See

- Source: [`web/src/otto/guidance/help.ts`](../../../web/src/otto/guidance/help.ts)
- [`web/src/otto/guidance/help.test.ts`](../../../web/src/otto/guidance/help.test.ts)
