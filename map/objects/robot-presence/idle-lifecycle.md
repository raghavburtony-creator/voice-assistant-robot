---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/idle.ts
description: Idle rules; useIdleLifecycle
---

# Idle lifecycle

`idle.ts` (with `useIdleLifecycle.ts`): Otto on his own, awake while things happen, idle after a quiet spell and asleep after a long one.

## Why this shape

A pure state machine on a clock the caller passes in, so tests and the lab can fast-forward. Cursor movement and scroll keep him awake but cannot wake him; only coming over him, a click or a key does. While busy (voice session, panel open, a walk) the clock does not run.

## Shape

- States and diagram: [`web/src/otto/idle.ts:1-10`](../../../web/src/otto/idle.ts); `IdleState`: [`web/src/otto/idle.ts:13`](../../../web/src/otto/idle.ts).
- `createIdleLifecycle(times, now)` with `activity`, `wake`: [`web/src/otto/idle.ts:39`](../../../web/src/otto/idle.ts).
- The hook feeds it the cursor, scroll, clicks and keys: [`web/src/otto/useIdleLifecycle.ts:22`](../../../web/src/otto/useIdleLifecycle.ts).
- Used from the stage: [`web/src/otto/OttoStage.tsx:86`](../../../web/src/otto/OttoStage.tsx).
- `idle.ts` is in `CORE`: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md) (via OttoStage)
- **joins:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md) (asleep and talking change reactions); [Guide](../guidance/guide.md) (asleep skips unrequested guides)
- **looks-like-but-is-not:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md): events are things the app reports; idle is Otto's own clock.

## If you change this

- **Hits:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md); [Guide](../guidance/guide.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md)
- **Does not hit:** [Movement stage](../robot-presence/movement-stage.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | wakes him by hover, click or key |
| Lab | can sleep or wake him |

## See

- Source: [`web/src/otto/idle.ts`](../../../web/src/otto/idle.ts)
- [`web/src/otto/idle.test.ts`](../../../web/src/otto/idle.test.ts)
