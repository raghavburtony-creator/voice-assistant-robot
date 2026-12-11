---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-11
commit: c7d85b7
entity: web/src/otto/awareness/touch.ts
description: Touch (pet, tickle, poke, carry) and contextual props; touch.ts, useTouch.ts, contextual.ts
---

# Touch interactions and contextual props

`awareness/touch.ts` (core state machine over pointer events) with `useTouch.ts` (its hook), and `awareness/contextual.ts` (core) with `environmentalSignals.ts` (shell): how Otto reacts to being touched and what he wears to fit the moment.

## Why this shape

Touch outcomes become ordinary `express` events, so they pass the same reactor, cooldowns and damping as any app event and need no second reaction path (D-19). Everything is local; nothing reaches the model. Contextual props are a pure overlay under the host's own props, so a chosen prop always wins.

## Shape

- Thresholds and the machine (pet, tickle, poke burst, carry, tap): [`web/src/otto/awareness/touch.ts:6`](../../../web/src/otto/awareness/touch.ts), [`web/src/otto/awareness/touch.ts:29`](../../../web/src/otto/awareness/touch.ts), [`web/src/otto/awareness/touch.ts:75`](../../../web/src/otto/awareness/touch.ts).
- `touchEvent` maps an outcome to an `express` event; `useTouch` binds pointer events and calls `stage.carry` and `stage.drop`: [`web/src/otto/awareness/useTouch.ts:25`](../../../web/src/otto/awareness/useTouch.ts), [`web/src/otto/awareness/useTouch.ts:37`](../../../web/src/otto/awareness/useTouch.ts).
- Contextual props and faces, and layering under the host's props: [`web/src/otto/awareness/contextual.ts:40`](../../../web/src/otto/awareness/contextual.ts), [`web/src/otto/awareness/contextual.ts:65`](../../../web/src/otto/awareness/contextual.ts); dark scheme and fast scroll watchers: [`web/src/otto/awareness/environmentalSignals.ts:6`](../../../web/src/otto/awareness/environmentalSignals.ts), [`web/src/otto/awareness/environmentalSignals.ts:25`](../../../web/src/otto/awareness/environmentalSignals.ts). Config key `awareness.contextualProps`: [`web/src/otto/config.ts`](../../../web/src/otto/config.ts).
- `touch.ts` and `contextual.ts` are in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Awareness event bus and reactions](awareness-events.md); [Movement stage](../robot-presence/movement-stage.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Sound cues](../robot-presence/sound-cues.md)
- **looks-like-but-is-not:** [Avatar state](avatar-state.md): a server `prop` event, which skips the reactor and beats a contextual prop.

## If you change this

- **Hits:** [Awareness event bus and reactions](awareness-events.md); [Movement stage](../robot-presence/movement-stage.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md); [Sound cues](../robot-presence/sound-cues.md)
- **Does not hit:** [Wire protocol](../session-wire/wire-protocol.md)

## Surfaces

| Surface | Role |
|---|---|
| `<Otto>` | runs `useTouch`; `onReaction` passes decisions to the host |
| Showcase site Play chapter (`web/src/site/Play.tsx`, `play.ts`) | reads touches through `onReaction` |

## See

- Source: [`web/src/otto/awareness/touch.ts`](../../../web/src/otto/awareness/touch.ts)
- [`web/src/otto/awareness/touch.test.ts`](../../../web/src/otto/awareness/touch.test.ts)
