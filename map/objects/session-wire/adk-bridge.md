---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/bridge.py
description: connect_adk and the three pumps (browser to model, model to browser, output)
---

# ADK bridge

`bridge.py`: `connect_adk` opens one ADK live session per connection, and `Bridge` runs its three pumps (browser to model, model to browser, output).

## Why this shape

The route owns admission; the bridge owns the conversation. Exactly one ADK agent exists per session and every tool, including extension tools, goes through one registry (D-22); the Gemini key is used only via `keyed_model`.

## Shape

- `connect_adk`: one `LlmAgent`, `Runner`, in-memory session, `save_live_blob=False`: [`server/app/voice/bridge.py:173`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:215`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:238`](../../../server/app/voice/bridge.py).
- The model comes from `keyed_model`: [`server/app/voice/bridge.py:217`](../../../server/app/voice/bridge.py).
- The session's action sink opens and closes with it: [`server/app/voice/bridge.py:241`](../../../server/app/voice/bridge.py).
- `Bridge` and its three pumps: [`server/app/voice/bridge.py:277`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:535`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:759`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:790`](../../../server/app/voice/bridge.py).
- Model pump drains the sink after every event, before that event's audio: [`server/app/voice/bridge.py:762`](../../../server/app/voice/bridge.py).
- `close()` ends tasks and unbinds the memory owner: [`server/app/voice/bridge.py:718`](../../../server/app/voice/bridge.py).
- Also here: page and context updates ([`server/app/voice/bridge.py:334`](../../../server/app/voice/bridge.py)), frames ([`server/app/voice/bridge.py:510`](../../../server/app/voice/bridge.py)), memory consent ([`server/app/voice/bridge.py:436`](../../../server/app/voice/bridge.py)), the Memory panel handlers ([`server/app/voice/bridge.py:515`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:574`](../../../server/app/voice/bridge.py)), which end the session on switch-off or Forget all ([`server/app/voice/bridge.py:700`](../../../server/app/voice/bridge.py)), the task engine start ([`server/app/voice/bridge.py:667`](../../../server/app/voice/bridge.py)), `avatar` ([`server/app/voice/bridge.py:735`](../../../server/app/voice/bridge.py)).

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

- Source: [`server/app/voice/bridge.py`](../../../server/app/voice/bridge.py)
- [`server/CLAUDE.md`](../../../server/CLAUDE.md)
