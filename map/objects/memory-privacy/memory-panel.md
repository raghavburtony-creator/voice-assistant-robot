---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: web/src/otto/VoiceAssistant.tsx
description: Web memory panel: proposal cards, the Use-memory switch, the list and Forget; state in useVoiceAssistant
---

# Memory panel

The browser side of memory: the proposal card (`VoiceMemoryProposal`) and the Memory section of `VoiceAssistant.tsx` (Use-memory switch, list, Forget one, Forget all), with its state and messages in `useVoiceAssistant.ts` and its message shapes in `messages.ts`.

## Why this shape

Memory is off until the visitor turns it on, and every change is the visitor's own action in the panel. The page holds no records of its own: the server sends state and the list, and the panel shows them.

## Shape

- Proposal card: title, Save or Not now, and status text per state; the copy for add, update and forget lives in `messages.ts` so a forget never reads as a save: [`web/src/otto/VoiceAssistant.tsx:104`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:90`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/messages.ts:167`](../../../web/src/otto/messages.ts).
- Memory section: the "Use memory" switch (disabled when no owner), Refresh, per-record Forget, and Forget all behind a confirm step: [`web/src/otto/VoiceAssistant.tsx:449`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:453`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:476`](../../../web/src/otto/VoiceAssistant.tsx).
- It says memory is unavailable when the browser has no owner, and that memory is cleared after a successful Forget all: [`web/src/otto/VoiceAssistant.tsx:463`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:461`](../../../web/src/otto/VoiceAssistant.tsx).
- Hook state `memoryProposals`, `memoryAvailable`, `memoryEnabled`, `memoryItems`, `memoryManageResult`, reset on teardown: [`web/src/otto/useVoiceAssistant.ts:99`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:308`](../../../web/src/otto/useVoiceAssistant.ts).
- Incoming `memory_proposal`, `memory_result`, `memory_state`, `memory_items`, `memory_manage_result`; after a successful Forget all the hook asks the server to clear the owner cookie: [`web/src/otto/session/panelMessages.ts:83`](../../../web/src/otto/session/panelMessages.ts), [`web/src/otto/session/panelMessages.ts:100`](../../../web/src/otto/session/panelMessages.ts), [`web/src/otto/session/connection.ts:31`](../../../web/src/otto/session/connection.ts).
- Outgoing `memory_consent`, `memory_settings`, `memory_list` and `memory_forget` (a record id, or `all`): [`web/src/otto/useVoiceAssistant.ts:681`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:689`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:485`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:706`](../../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:715`](../../../web/src/otto/useVoiceAssistant.ts).
- The server messages are checked by zod before use: [`web/src/otto/messages.ts:21`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:81`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:93`](../../../web/src/otto/messages.ts).

## Connected to

- **owns:** nothing on the server; no records persist in the browser
- **owned-by:** [Voice panel](../voice-client/voice-panel.md) (this panel is part of the file `VoiceAssistant.tsx`)
- **joins:** [useVoiceAssistant](../voice-client/use-voice-assistant.md) (state and sends); [Message schema](../voice-client/message-schema.md) (the memory branches); [Memory consent](../memory-privacy/memory-consent.md) (the proposals shown here); [ADK bridge](../session-wire/adk-bridge.md) (the handlers that answer)
- **looks-like-but-is-not:** [Voice panel](../voice-client/voice-panel.md) (the rest of the panel: transcript, cards, controls); [Memory service](../memory-privacy/memory-service.md) (the records themselves)

## If you change this

- **Hits:** [Voice panel](../voice-client/voice-panel.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Message schema](../voice-client/message-schema.md); [ADK bridge](../session-wire/adk-bridge.md); the lab's fake server `web/src/lab/fakeServer.ts`
- **Does not hit:** [Continuity and owner cookie](../memory-privacy/continuity.md) (the signed owner cookie is claimed by the hook but decided by the server)

## Surfaces

| Surface | Role |
|---|---|
| `VoiceAssistant.tsx` | renders the card and the section |
| `useVoiceAssistant.ts` | holds state, sends the messages |
| `messages.ts` | checks what arrives |

## See

- Source: [`web/src/otto/VoiceAssistant.tsx`](../../../web/src/otto/VoiceAssistant.tsx)
- [`web/src/otto/useVoiceAssistant.ts`](../../../web/src/otto/useVoiceAssistant.ts)
- [`web/src/otto/messages.ts`](../../../web/src/otto/messages.ts)
