---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/sink.py
description: Checked actions waiting for one browser session, outside serialisable ADK state
---

# Action sink

`ActionSink` (`sink.py`): the queue of checked actions a tool leaves for one browser session, drained by the bridge.

## Why this shape

ADK session state must stay serialisable, so a tool cannot park a pending action there. The sink is a per-session, bounded queue beside it; a model that calls tools faster than the browser takes them loses the newest action, never blocks.

## Shape

- Queue bound: [`server/app/voice/sink.py:12`](../../../server/app/voice/sink.py); `put` returns False when the session is not open or the queue is full and never raises: [`server/app/voice/sink.py:26`](../../../server/app/voice/sink.py).
- `open`, `drain` (oldest first, never blocks), `close`: [`server/app/voice/sink.py:22`](../../../server/app/voice/sink.py), [`server/app/voice/sink.py:39`](../../../server/app/voice/sink.py), [`server/app/voice/sink.py:47`](../../../server/app/voice/sink.py); one shared instance: [`server/app/voice/sink.py:52`](../../../server/app/voice/sink.py).
- Tools write through `_send`: [`server/app/voice/tools.py:57`](../../../server/app/voice/tools.py).
- The bridge opens it in `connect_adk` and drains after every model event: [`server/app/voice/bridge.py:241`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:762`](../../../server/app/voice/bridge.py).

## Connected to

- **owns:** nothing
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md)
- **joins:** [Tool implementations](../tools-policy/tool-implementations.md) (writers)
- **looks-like-but-is-not:** [Typed events and output writer](../session-wire/event-output.md): the sink holds actions before the bridge forwards them; `OutputChannel` is what is sent to the socket.

## If you change this

- **Hits:** [Tool implementations](../tools-policy/tool-implementations.md); [ADK bridge](../session-wire/adk-bridge.md)
- **Does not hit:** [Policy gate](../tools-policy/policy-gate.md) (decides whether a tool runs, not where its action waits)

## Surfaces

| Surface | Role |
|---|---|
| `tools.py` | writes |
| `Bridge.model_to_browser` | drains |

## See

- Source: [`server/app/voice/sink.py`](../../../server/app/voice/sink.py)
