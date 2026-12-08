---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/awareness/events.ts
description: Event bus, reactions and busy detection feeding Otto's body
---

# Awareness event bus and reactions

`awareness/events.ts` (with `reactions.ts`, `busy.ts`, `useAwareness.ts`): the app's event bus, Otto's judgement of how much to react, and what the app is busy with.

## Why this shape

The app says what happened and Otto decides whether and how to react, so hosts never name a face or gesture. Reaction size is the smallest that says enough, with a fixed list of damping rules so he is never annoying.

## Shape

- `createOttoEvents` (`notify`, `task`, `subscribe`) and the event types: [`web/src/otto/awareness/events.ts:88`](../../../web/src/otto/awareness/events.ts), [`web/src/otto/awareness/events.ts:44`](../../../web/src/otto/awareness/events.ts).
- Reaction sizes and the damping order (rules, hidden tab, asleep, talking, repeat, cooldown, per-minute cap): [`web/src/otto/awareness/reactions.ts:26`](../../../web/src/otto/awareness/reactions.ts), [`web/src/otto/awareness/reactions.ts:276`](../../../web/src/otto/awareness/reactions.ts), [`web/src/otto/awareness/reactions.ts:290`](../../../web/src/otto/awareness/reactions.ts); `createReactor`: [`web/src/otto/awareness/reactions.ts:194`](../../../web/src/otto/awareness/reactions.ts).
- `useAwareness` carries a reaction out through face, gesture, movement and voice: [`web/src/otto/awareness/useAwareness.ts:45`](../../../web/src/otto/awareness/useAwareness.ts).
- `nextBusy` folds events into running and ended tasks; `Otto.tsx` publishes it as context key `app_tasks`: [`web/src/otto/awareness/busy.ts:33`](../../../web/src/otto/awareness/busy.ts), [`web/src/otto/Otto.tsx:239`](../../../web/src/otto/Otto.tsx).
- Pure files are in `CORE`: [`web/src/otto/layers.test.ts:12`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:15`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Avatar state](../awareness-perception/avatar-state.md) (converted into these events); [Movement stage](../robot-presence/movement-stage.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md)
- **looks-like-but-is-not:** [Help offers](../guidance/help-offers.md): Otto offering help is a guidance rule, not an app event.

## If you change this

- **Hits:** [Avatar state](../awareness-perception/avatar-state.md); [Otto component](../robot-presence/otto-component.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Movement stage](../robot-presence/movement-stage.md); [Page context and budget](../voice-client/page-context.md)
- **Does not hit:** [Wire protocol](../session-wire/wire-protocol.md); [Perception gateway](../awareness-perception/perception-gateway.md)

## Surfaces

| Surface | Role |
|---|---|
| Host app | calls `events.notify` / `events.task` |
| `Otto.tsx` | subscribes and owns the reactor |

## See

- Source: [`web/src/otto/awareness/events.ts`](../../../web/src/otto/awareness/events.ts)
- [`web/src/otto/awareness/reactions.test.ts`](../../../web/src/otto/awareness/reactions.test.ts)
