---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-11
commit: 799f12a
entity: server/app/voice/avatar.py
description: The avatar message server side and awareness/avatar.ts client side
---

# Avatar state

The `avatar` message: the server tells Otto's character how things are going (server `avatar.py`, browser `awareness/avatar.ts`). Presentation only.

## Why this shape

An avatar event says what is happening, never what Otto should decide. It reuses the one event path (D-19): the browser maps each event to the Otto events it already has, so no second bus exists. Both ends check the event, and a test keeps their kind lists equal.

## Shape

- Server kinds and clean-up: [`server/app/voice/avatar.py:16`](../../../server/app/voice/avatar.py), [`server/app/voice/avatar.py:85`](../../../server/app/voice/avatar.py) (including the `prop` kind: a slot and a prop name of that slot, or `null` to take it off); kinds match the browser: [`server/tests/test_avatar.py:22`](../../../server/tests/test_avatar.py).
- Only server code can send it; it is not a tool: [`server/app/voice/bridge.py:708`](../../../server/app/voice/bridge.py).
- Browser kinds and `parseAvatarEvent`: [`web/src/otto/awareness/avatar.ts:27`](../../../web/src/otto/awareness/avatar.ts), [`web/src/otto/awareness/avatar.ts:72`](../../../web/src/otto/awareness/avatar.ts).
- `toOttoEvents` maps to existing events; `listening`, `speaking`, `interruption` map to nothing because session status already drives them: [`web/src/otto/awareness/avatar.ts:117`](../../../web/src/otto/awareness/avatar.ts).
- A `prop` event is state, not a reaction: `toOttoEvents` makes an `express` event with topic `prop`, `applyPropEvent` layers it into an overlay and `useAwareness` returns it as `worn`, kept until a later event and applied even while Otto talks or sleeps: [`web/src/otto/awareness/avatar.ts:154`](../../../web/src/otto/awareness/avatar.ts), [`web/src/otto/awareness/useAwareness.ts:159`](../../../web/src/otto/awareness/useAwareness.ts). The model cannot send it (D-02, D-16).
- Wired in `Otto.tsx`: [`web/src/otto/Otto.tsx:135`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md); [Task engine and workers](../tools-policy/task-engine.md) (emits it); [Wire protocol](../session-wire/wire-protocol.md)
- **looks-like-but-is-not:** [Environmental awareness](../awareness-perception/environmental-awareness.md) is camera-derived and also a separate message type.

## If you change this

- **Hits:** [Awareness event bus and reactions](../awareness-perception/awareness-events.md); [ADK bridge](../session-wire/adk-bridge.md); [Task engine and workers](../tools-policy/task-engine.md); [Faces, gestures and mouth](../robot-presence/robot-faces-gestures.md)
- **Does not hit:** [Policy gate](../tools-policy/policy-gate.md)

## Surfaces

| Surface | Role |
|---|---|
| `Bridge.avatar`, task engine, policy layer | send |
| `Otto.tsx` | receives and notifies |

## See

- Source: [`server/app/voice/avatar.py`](../../../server/app/voice/avatar.py)
- [`server/tests/test_avatar.py`](../../../server/tests/test_avatar.py)
