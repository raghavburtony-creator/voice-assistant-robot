---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/bridge.py
description: connect_adk, Bridge's per-session state and pumps; each area's behaviour lives in voice/session/
---

# ADK bridge

`bridge.py`: `connect_adk` opens one ADK live session per connection, and `Bridge` holds all per-session state, dispatches browser messages and runs its pumps (browser to model, model to browser, outbox, output). The behaviour of each area (page context, capture, continuity, the Memory panel, pending items and approvals, handoff, background tasks) is in `server/app/voice/session/`, as functions over a `SessionHost` port that only the bridge calls; the bridge hands them the process-wide stores.

## Why this shape

The route owns admission; the bridge owns the conversation. Exactly one ADK agent exists per session and every tool, including extension tools, goes through one registry (D-22); the Gemini key is used only via `keyed_model`.

## Shape

- `connect_adk`: one `LlmAgent`, `Runner`, in-memory session, `save_live_blob=False`: [`server/app/voice/bridge.py:286`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:326`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:281`](../../../server/app/voice/bridge.py).
- The model comes from `keyed_model`: [`server/app/voice/bridge.py:328`](../../../server/app/voice/bridge.py).
- The session's action sink opens and closes with it: [`server/app/voice/bridge.py:346`](../../../server/app/voice/bridge.py).
- `Bridge` and its pumps: [`server/app/voice/bridge.py:371`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:611`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:732`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:778`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:784`](../../../server/app/voice/bridge.py).
- What an area may touch on a `Bridge`: [`server/app/voice/session/ports.py:14`](../../../server/app/voice/session/ports.py); the size and rate caps: [`server/app/voice/session/limits.py:7`](../../../server/app/voice/session/limits.py).
- Model pump drains the sink after every event, before that event's audio: [`server/app/voice/bridge.py:735`](../../../server/app/voice/bridge.py).
- `close()` ends tasks and unbinds the memory owner: [`server/app/voice/bridge.py:687`](../../../server/app/voice/bridge.py).
- Delegated to `session/` (the `Bridge` method stays as a thin call): page and context updates ([`server/app/voice/session/page_context.py:28`](../../../server/app/voice/session/page_context.py)), frames ([`server/app/voice/session/capture.py:30`](../../../server/app/voice/session/capture.py)), memory consent ([`server/app/voice/session/memory_panel.py:23`](../../../server/app/voice/session/memory_panel.py)), the Memory panel handlers ([`server/app/voice/session/memory_panel.py:103`](../../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:177`](../../../server/app/voice/session/memory_panel.py)), which end the session on switch-off or Forget all ([`server/app/voice/bridge.py:668`](../../../server/app/voice/bridge.py)), the visitor's approval answer ([`server/app/voice/session/inbox.py:42`](../../../server/app/voice/session/inbox.py)), task events and result cards ([`server/app/voice/session/background.py:38`](../../../server/app/voice/session/background.py)). Kept in the bridge: the task engine start, since only it may reach worker kinds ([`server/app/voice/bridge.py:570`](../../../server/app/voice/bridge.py)), `avatar` ([`server/app/voice/bridge.py:708`](../../../server/app/voice/bridge.py)).

## Connected to

- **owns:** [Typed events and output writer](../session-wire/event-output.md) (one translator, one output channel per Bridge)
- **owned-by:** [Voice route](../session-wire/voice-route.md)
- **joins:** [Gemini model and key](../session-wire/gemini-model.md); [Tool registry](../tools-policy/tool-registry.md); [Action sink](../tools-policy/action-sink.md); [Task engine and workers](../tools-policy/task-engine.md); [Extension packages](../tools-policy/extension-packages.md)
- **looks-like-but-is-not:** [Voice route](../session-wire/voice-route.md): the route admits and times; the bridge converses.

## If you change this

- **Hits:** [Typed events and output writer](../session-wire/event-output.md); [Wire protocol](../session-wire/wire-protocol.md); [Action sink](../tools-policy/action-sink.md); [Task engine and workers](../tools-policy/task-engine.md); [Avatar state](../awareness-perception/avatar-state.md)
- **Does not hit:** [Policy gate](../tools-policy/policy-gate.md) (the bridge builds the registry; it does not decide risk); [useVoiceAssistant](../voice-client/use-voice-assistant.md) (the browser end)

## Surfaces

| Surface | Role |
|---|---|
| `route.py` | calls `connect_adk` and `Bridge` |
| Browser | talks to it through the socket |
| Gemini Live | model end via ADK |

## See

- Source: [`server/app/voice/bridge.py`](../../../server/app/voice/bridge.py), [`server/app/voice/session/`](../../../server/app/voice/session/__init__.py)
- [`server/CLAUDE.md`](../../../server/CLAUDE.md)
