---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-10
commit: 56ab245
entity: web/src/otto/awareness/events.ts
description: Event bus, reactions and busy detection feeding Otto's body
---

# Awareness event bus and reactions

`awareness/events.ts` (with `reactions.ts`, `busy.ts`, `useAwareness.ts`, `ambient.ts`, `battery.ts`): the app's event bus, Otto's judgement of how much to react, and what the app is busy with.

## Why this shape

The app says what happened and Otto decides whether and how to react, so hosts never name a face or gesture. Reaction size is the smallest that says enough, with a fixed list of damping rules so he is never annoying.

## Shape

- `createOttoEvents` (`notify`, `task`, `subscribe`) and the event types: [`web/src/otto/awareness/events.ts:88`](../../../web/src/otto/awareness/events.ts), [`web/src/otto/awareness/events.ts:44`](../../../web/src/otto/awareness/events.ts).
- Reaction sizes and the damping order (rules, hidden tab, asleep, talking, repeat, cooldown, per-minute cap): [`web/src/otto/awareness/reactions.ts:26`](../../../web/src/otto/awareness/reactions.ts), [`web/src/otto/awareness/reactions.ts:286`](../../../web/src/otto/awareness/reactions.ts), [`web/src/otto/awareness/reactions.ts:300`](../../../web/src/otto/awareness/reactions.ts); `createReactor`: [`web/src/otto/awareness/reactions.ts:200`](../../../web/src/otto/awareness/reactions.ts).
- `useAwareness` carries a reaction out through face, gesture, movement and voice: [`web/src/otto/awareness/useAwareness.ts:48`](../../../web/src/otto/awareness/useAwareness.ts). It also shows device signals: audible media (musical), a low battery and a long quiet (bored), with the rules in [`web/src/otto/awareness/ambient.ts`](../../../web/src/otto/awareness/ambient.ts) (core) and the battery watch in [`web/src/otto/awareness/battery.ts:20`](../../../web/src/otto/awareness/battery.ts) (shell): [`web/src/otto/awareness/useAwareness.ts:221`](../../../web/src/otto/awareness/useAwareness.ts), [`web/src/otto/awareness/useAwareness.ts:234`](../../../web/src/otto/awareness/useAwareness.ts).
- `nextBusy` folds events into running and ended tasks; `Otto.tsx` publishes it as context key `app_tasks`: [`web/src/otto/awareness/busy.ts:33`](../../../web/src/otto/awareness/busy.ts), [`web/src/otto/Otto.tsx:239`](../../../web/src/otto/Otto.tsx).
- Pure files are in `CORE`: [`web/src/otto/layers.test.ts:10`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:13`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:16`](../../../web/src/otto/layers.test.ts).

- Touch and contextual props are separate cards: [Touch interactions](touch-interactions.md); `<Otto onReaction>` passes `ReactionListener` through to `useAwareness`: [`web/src/otto/awareness/useAwareness.ts:22`](../../../web/src/otto/awareness/useAwareness.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Touch interactions](touch-interactions.md) (`express` events); [Avatar state](../awareness-perception/avatar-state.md) (converted into these events); [Movement stage](../robot-presence/movement-stage.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md)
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
