---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Server action to checked message to host onAction
consumes: [../objects/tools-policy/action-sink.md, ../objects/session-wire/event-output.md, ../objects/voice-client/message-schema.md, ../objects/voice-client/use-voice-assistant.md, ../objects/packages-host/demo-app.md]
produces: [../objects/voice-client/message-schema.md]
---

# Action to page

An action a tool queued is sent to the browser, checked again against the page's own lists, and only then handed to the host's `onAction`.

## Input → Movement → Output

Input: a checked action dict on the sink. Movement: the bridge drains it, wraps it as an `action` message on the output channel, the browser parses it, allow-lists it, records it and passes it on. Output: one `AssistantAction` for Otto and the host app, or nothing if the browser's check refuses it.

## Why this shape

The model is not trusted and neither is the wire (D-02): the browser repeats the check against what the page itself registered. The kit never imports the host, so the one `onAction` callback is how a page learns what Otto did.

## Steps

1. A tool queued the action with `_send` (see [tool-call-chain](tool-call-chain.md)): [`server/app/voice/tools.py:57`](../../server/app/voice/tools.py), [`server/app/voice/sink.py:26`](../../server/app/voice/sink.py).
2. After every model event the bridge drains the sink, oldest first. Memory, task and camera items have their own branches; everything else becomes an `Action` event: [`server/app/voice/bridge.py:735`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:761`](../../server/app/voice/bridge.py), [`server/app/voice/sink.py:39`](../../server/app/voice/sink.py).
3. `_deliver` queues it as `{"type": "action", ...payload}`; the single writer sends it in order with the audio, and an interruption keeps it: [`server/app/voice/bridge.py:730`](../../server/app/voice/bridge.py), [`server/app/voice/output.py:89`](../../server/app/voice/output.py), [`server/app/voice/output.py:58`](../../server/app/voice/output.py).
4. Browser: the text frame is parsed against the message schema; an unknown type or shape is dropped: [`web/src/otto/useVoiceAssistant.ts:468`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/messages.ts:188`](../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:17`](../../web/src/otto/messages.ts).
5. `toAssistantAction` is the browser's allow-list: `navigate` needs a configured page or a destination the page still reports, `command` a known command, `guide` and `task` an id in the live registries, `task_move` a fixed move, `card` a title and body capped to the same limits as the server: [`web/src/otto/messages.ts:226`](../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:228`](../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:227`](../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:232`](../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:236`](../../web/src/otto/messages.ts).
6. A passing action is recorded (with its inverse, for Undo), a `navigate` first flushes pending page context, a `card` is added to the panel, then it goes to the `onAction` callback: [`web/src/otto/useVoiceAssistant.ts:511`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:515`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:517`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:518`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:519`](../../web/src/otto/useVoiceAssistant.ts).
7. `Otto` acts on `guide`, `task` and `task_move` itself, then forwards every action to the host: [`web/src/otto/Otto.tsx:118`](../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:119`](../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:129`](../../web/src/otto/Otto.tsx).
8. The demo host handles `navigate` (sets the hash for a configured page) and the two commands; `guide`, `task`, `task_move` and `card` need nothing from it: [`web/src/App.tsx:48`](../../web/src/App.tsx), [`web/src/App.tsx:49`](../../web/src/App.tsx), [`web/src/App.tsx:54`](../../web/src/App.tsx), [`web/src/App.tsx:55`](../../web/src/App.tsx).

## Stops

- Sink full or session closed: the action is never queued and the tool is told only that it was not sent (the log names the kind): [`server/app/voice/sink.py:35`](../../server/app/voice/sink.py).
- An action the browser's check refuses (unknown page, target no longer on the page, command not in the list) returns `null` and is dropped silently: [`web/src/otto/messages.ts:227`](../../web/src/otto/messages.ts), [`web/src/otto/useVoiceAssistant.ts:513`](../../web/src/otto/useVoiceAssistant.ts).
- A runtime destination the page stopped reporting is refused even if the model was told about it earlier: [`web/src/otto/context.ts:53`](../../web/src/otto/context.ts).

## If you change this

- **Hits:** [Action sink](../objects/tools-policy/action-sink.md); [Message schema](../objects/voice-client/message-schema.md); [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md); [Demo host app](../objects/packages-host/demo-app.md); every host that implements `onAction`
- **Does not hit:** [Policy gate](../objects/tools-policy/policy-gate.md) (the decision was made before the action was queued); [Wire protocol](../objects/session-wire/wire-protocol.md) message list in `route.py` is documentation, `messages.ts` is the check

## Surfaces

| Surface | Role |
|---|---|
| `sink.py`, `bridge.py` | queue and drain on the server |
| `output.py` | ordered delivery |
| `messages.ts` | the browser allow-list |
| `useVoiceAssistant.ts`, `Otto.tsx` | record, dispatch |
| `App.tsx` | the host callback |

## See

- Objects: [Action sink](../objects/tools-policy/action-sink.md), [Typed events and output writer](../objects/session-wire/event-output.md), [Message schema](../objects/voice-client/message-schema.md), [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md), [Demo host app](../objects/packages-host/demo-app.md)
- Source: [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py), [`web/src/otto/messages.ts`](../../web/src/otto/messages.ts), [`web/src/otto/useVoiceAssistant.ts`](../../web/src/otto/useVoiceAssistant.ts)
