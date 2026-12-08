---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/useVoiceAssistant.ts
description: The WebSocket, mic upload, start/page/context messages
---

# useVoiceAssistant

`useVoiceAssistant`: the hook that owns the WebSocket, the mic upload and the `start`, `page` and `context` messages, and turns server messages into UI state and checked actions.

## Why this shape

One owner for the live session. Every server frame goes through `parseServerMessage` and every action through `toAssistantAction` before the host's `onAction` sees it; audio modules load lazily and the caps shown to the visitor come from the server's `ready`.

## Shape

- `startMessage` and `pageMessage` build the first messages: [`web/src/otto/useVoiceAssistant.ts:155`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:158`](../../../web/src/otto/useVoiceAssistant.ts); socket path: [`web/src/otto/useVoiceAssistant.ts:145`](../../../web/src/otto/useVoiceAssistant.ts).
- Hook entry and options (`createSocket`, `onAction`, `onAvatar`, `onEnvironmental`): [`web/src/otto/useVoiceAssistant.ts:193`](../../../web/src/otto/useVoiceAssistant.ts).
- Server frames: binary is speech, text is parsed: [`web/src/otto/useVoiceAssistant.ts:548`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:555`](../../../web/src/otto/useVoiceAssistant.ts).
- Actions are checked against live registries: [`web/src/otto/useVoiceAssistant.ts:634`](../../../web/src/otto/useVoiceAssistant.ts).
- Context from pages is forwarded, debounced 400 ms: [`web/src/otto/useVoiceAssistant.ts:143`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:307`](../../../web/src/otto/useVoiceAssistant.ts).
- Client messages sent (`text`, `memory_consent`, `memory_settings`, `memory_list`, `memory_forget`, `capture`, `continuity_clear`, `cancel_task`, `frame`): [`web/src/otto/useVoiceAssistant.ts:789`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:802`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:810`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:819`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:827`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:836`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:847`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:854`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:861`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:871`](../../../web/src/otto/useVoiceAssistant.ts). The memory ones belong to the [Memory panel](../memory-privacy/memory-panel.md).
- Error codes `not_configured` and `bad_start` are not retried: [`web/src/otto/useVoiceAssistant.ts:118`](../../../web/src/otto/useVoiceAssistant.ts).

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

- Source: [`web/src/otto/useVoiceAssistant.ts`](../../../web/src/otto/useVoiceAssistant.ts)
- [`web/src/otto/useVoiceAssistant.test.ts`](../../../web/src/otto/useVoiceAssistant.test.ts)
