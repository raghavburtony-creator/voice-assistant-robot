---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/guidance/friction.ts
description: Friction signals and their observer (D-16)
---

# Friction detection

`guidance/friction.ts` (with `frictionObserver.ts`): when the visitor seems stuck on a form and whether Otto should offer a hand (D-16). Opt-in.

## Why this shape

Proactive help is quiet and off by default. An offer is the smallest helpful thing: a curious look and "Need a hand with this?", never speech, focus or a sound of its own, at most one per cooldown, and none without a target to show.

## Shape

- Signals `failedSubmit`, `stalled`, `fixed` and the rules: [`web/src/otto/guidance/friction.ts:1-13`](../../../web/src/otto/guidance/friction.ts); `createFrictionJudge`: [`web/src/otto/guidance/friction.ts:24`](../../../web/src/otto/guidance/friction.ts).
- Offer text: [`web/src/otto/guidance/friction.ts:22`](../../../web/src/otto/guidance/friction.ts).
- `observeFriction` listens to forms; private forms and fields are never looked at; off unless `proactiveHelpEnabled`: [`web/src/otto/guidance/frictionObserver.ts:41`](../../../web/src/otto/guidance/frictionObserver.ts), [`web/src/otto/guidance/frictionObserver.ts:10-13`](../../../web/src/otto/guidance/frictionObserver.ts).
- Started from `observeGuidance`: [`web/src/otto/guidance/observe.ts:27`](../../../web/src/otto/guidance/observe.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Guide](../guidance/guide.md) (decides how much of the offer to show); [Help offers](../guidance/help-offers.md)
- **looks-like-but-is-not:** [Help offers](../guidance/help-offers.md) reacts to app events that name a help target; this reacts to form behaviour.

## If you change this

- **Hits:** [Guide](../guidance/guide.md); [Help offers](../guidance/help-offers.md)
- **Does not hit:** [Page snapshot](../awareness-perception/page-snapshot.md); [Guided task](../guidance/guided-task.md)

## Surfaces

| Surface | Role |
|---|---|
| Page forms | observed passively |
| Visitor | sees an offer with Show me and Not now |

## See

- Source: [`web/src/otto/guidance/friction.ts`](../../../web/src/otto/guidance/friction.ts)
- [`web/src/otto/guidance/friction.test.ts`](../../../web/src/otto/guidance/friction.test.ts)
