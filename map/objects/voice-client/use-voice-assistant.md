---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: web/src/otto/useVoiceAssistant.ts
description: The WebSocket, mic upload, lifecycle messages; its parts in otto/session/
---

# useVoiceAssistant

`useVoiceAssistant`: the hook that owns the WebSocket, the mic upload and the `start`, `page` and `context` messages, and turns server messages into UI state and checked actions. It handles the lifecycle messages itself (`ready`, `transcript`, `interrupted`, `turn_complete`, `action`, `error`, `ended`); its parts live in `web/src/otto/session/` (shell files, re-exported from `useVoiceAssistant.ts`): the panel-only messages, panel reducers, outgoing messages, wording and connection.

## Why this shape

One owner for the live session. Every server frame goes through `parseServerMessage` and every action through `toAssistantAction` before the host's `onAction` sees it; audio modules load lazily and the caps shown to the visitor come from the server's `ready`.

## Shape

- `startMessage` and `pageMessage` build the first messages: [`web/src/otto/session/outgoing.ts:18`](../../../web/src/otto/session/outgoing.ts), [`web/src/otto/session/outgoing.ts:21`](../../../web/src/otto/session/outgoing.ts); socket path: [`web/src/otto/session/connection.ts:5`](../../../web/src/otto/session/connection.ts).
- Hook entry and options (`createSocket`, `onAction`, `onAvatar`, `onEnvironmental`): [`web/src/otto/useVoiceAssistant.ts:89`](../../../web/src/otto/useVoiceAssistant.ts).
- Server frames: binary is speech, text is parsed: [`web/src/otto/useVoiceAssistant.ts:461`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:468`](../../../web/src/otto/useVoiceAssistant.ts).
- Panel-only server messages (avatar, environmental, memory, work, handoff, tasks, pending items, approvals, outbox) go to `applyPanelMessage`: [`web/src/otto/useVoiceAssistant.ts:471`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/session/panelMessages.ts:19`](../../../web/src/otto/session/panelMessages.ts), [`web/src/otto/session/panelMessages.ts:63`](../../../web/src/otto/session/panelMessages.ts).
- Actions are checked against live registries: [`web/src/otto/useVoiceAssistant.ts:511`](../../../web/src/otto/useVoiceAssistant.ts).
- Context from pages is forwarded, debounced 400 ms: [`web/src/otto/useVoiceAssistant.ts:78`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:212`](../../../web/src/otto/useVoiceAssistant.ts).
- Client messages sent (`text`, `memory_consent`, `memory_settings`, `memory_list`, `memory_forget`, `capture`, `continuity_clear`, `cancel_task`, `frame`): [`web/src/otto/useVoiceAssistant.ts:668`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:681`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:689`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:698`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:706`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:715`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:726`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:733`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:740`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:800`](../../../web/src/otto/useVoiceAssistant.ts). The memory ones belong to the [Memory panel](../memory-privacy/memory-panel.md).
- Error codes `not_configured` and `bad_start` are not retried: [`web/src/otto/session/wording.ts:54`](../../../web/src/otto/session/wording.ts).

## Connected to

- **owns:** [Audio pipeline](../voice-client/audio-pipeline.md); [Speech gate and mic policy](../voice-client/speech-gate.md) (uses them)
- **owned-by:** [Otto component](../robot-presence/otto-component.md) (calls it)
- **joins:** [Wire protocol](../session-wire/wire-protocol.md); [Message schema](../voice-client/message-schema.md); [Page context and budget](../voice-client/page-context.md); [Avatar state](../awareness-perception/avatar-state.md)
- **looks-like-but-is-not:** [Voice panel](../voice-client/voice-panel.md) renders what this hook returns; it holds no socket.

## If you change this

- **Hits:** [Voice panel](../voice-client/voice-panel.md); [Otto component](../robot-presence/otto-component.md); [Wire protocol](../session-wire/wire-protocol.md); [`web/src/lab/fakeServer.ts`](../../../web/src/lab/fakeServer.ts)
- **Does not hit:** [Gemini package](../packages-host/gemini-package.md)

## Surfaces

| Surface | Role |
|---|---|
| Server socket | talks |
| Host `onAction` | calls with checked actions |
| `Otto.tsx`, `VoiceAssistant.tsx` | read its state |

## See

- Source: [`web/src/otto/useVoiceAssistant.ts`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/session/`](../../../web/src/otto/session/panelMessages.ts)
- [`web/src/otto/session/panelMessages.test.ts`](../../../web/src/otto/session/panelMessages.test.ts)
- [`web/src/otto/useVoiceAssistant.test.ts`](../../../web/src/otto/useVoiceAssistant.test.ts)
