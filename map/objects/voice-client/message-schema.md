---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/messages.ts
description: messageSchema and toAssistantAction: every server message is checked here (D-02)
---

# Message schema

`messages.ts`: `messageSchema` checks every server message, and `toAssistantAction` checks every action again before the page acts (D-02).

## Why this shape

The model's server is untrusted: anything that does not fit is dropped, never guessed at. Ids must fit the runtime id rule and still be in the page's own live registry, so a model cannot invent a target, task or destination.

## Shape

- `messageSchema` (zod discriminated union on `type`): [`web/src/otto/messages.ts:12`](../../../web/src/otto/messages.ts); `parseServerMessage` returns null for bad JSON, unknown type or wrong shape: [`web/src/otto/messages.ts:88`](../../../web/src/otto/messages.ts).
- `AssistantAction` is the browser's allow-list of what Otto may make the page do: [`web/src/otto/messages.ts:99`](../../../web/src/otto/messages.ts).
- `toAssistantAction`: navigate (static page or reported destination), command (listed names only), guide, task, task_resume, task_move, card: [`web/src/otto/messages.ts:126`](../../../web/src/otto/messages.ts).
- Cards are re-capped here (title 80, body 600, code 2000, 3 follow-ups), plain text only (D-18): [`web/src/otto/messages.ts:107`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:117`](../../../web/src/otto/messages.ts).
- Page, command and move lists come from `otto.config.ts`, `guidance/task.ts` and `runtimeId.ts`: [`web/src/otto/messages.ts:5`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:6`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:7`](../../../web/src/otto/messages.ts).
- Also holds the memory message branches (`memory_proposal`, `memory_result`, `memory_state`, `memory_items`, `memory_manage_result`): [`web/src/otto/messages.ts:21`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:36`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:38`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:50`](../../../web/src/otto/messages.ts). They are shown by the [Memory panel](../memory-privacy/memory-panel.md).

## Connected to

- **owns:** nothing
- **owned-by:** [useVoiceAssistant](../voice-client/use-voice-assistant.md) (calls it on every frame)
- **joins:** [Wire protocol](../session-wire/wire-protocol.md) (server end of the same list); [Tool implementations](../tools-policy/tool-implementations.md); [App config and parity](../tools-policy/app-config-parity.md)
- **looks-like-but-is-not:** [Wire protocol](../session-wire/wire-protocol.md) is the contract's source (the `route.py` docstring); this is the browser's checker of it.

## If you change this

- **Hits:** [Wire protocol](../session-wire/wire-protocol.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Tool implementations](../tools-policy/tool-implementations.md); [Guided task](../guidance/guided-task.md); [`web/src/lab/fakeServer.ts`](../../../web/src/lab/fakeServer.ts)
- **Does not hit:** [Voice route](../session-wire/voice-route.md); [Policy gate](../tools-policy/policy-gate.md)

## Surfaces

| Surface | Role |
|---|---|
| `useVoiceAssistant` | reads |
| Host `onAction` | receives only checked actions |

## See

- Source: [`web/src/otto/messages.ts`](../../../web/src/otto/messages.ts)
- [`web/src/otto/messages.test.ts`](../../../web/src/otto/messages.test.ts)
