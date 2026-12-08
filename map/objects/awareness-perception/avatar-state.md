---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/avatar.py
description: The avatar message server side and awareness/avatar.ts client side
---

# Avatar state

The `avatar` message: the server tells Otto's character how things are going (server `avatar.py`, browser `awareness/avatar.ts`). Presentation only.

## Why this shape

An avatar event says what is happening, never what Otto should decide. It reuses the one event path (D-19): the browser maps each event to the Otto events it already has, so no second bus exists. Both ends check the event, and a test keeps their kind lists equal.

## Shape

- Server kinds and clean-up: [`server/app/voice/avatar.py:16`](../../../server/app/voice/avatar.py), [`server/app/voice/avatar.py:43`](../../../server/app/voice/avatar.py); kinds match the browser: [`server/tests/test_avatar.py:22`](../../../server/tests/test_avatar.py).
- Only server code can send it; it is not a tool: [`server/app/voice/bridge.py:735`](../../../server/app/voice/bridge.py).
- Browser kinds and `parseAvatarEvent`: [`web/src/otto/awareness/avatar.ts:26`](../../../web/src/otto/awareness/avatar.ts), [`web/src/otto/awareness/avatar.ts:69`](../../../web/src/otto/awareness/avatar.ts).
- `toOttoEvents` maps to existing events; `listening`, `speaking`, `interruption` map to nothing because session status already drives them: [`web/src/otto/awareness/avatar.ts:108`](../../../web/src/otto/awareness/avatar.ts).
- Wired in `Otto.tsx`: [`web/src/otto/Otto.tsx:126`](../../../web/src/otto/Otto.tsx).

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
