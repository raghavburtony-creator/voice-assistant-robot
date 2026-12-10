---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Delete one record, or everything stored for one owner, from the memory panel (D-26, D-34)
consumes: [../objects/memory-privacy/forget-identity.md, ../objects/memory-privacy/memory-service.md, ../objects/memory-privacy/continuity-store.md]
produces: [../objects/memory-privacy/forget-identity.md]
---

# Forget visitor

The visitor deletes one saved memory, or everything the server keeps for their owner, from the Memory panel; no model tool can do either.

## Input → Movement → Output

Input: a `memory_forget` message from the panel, either one record id or `all`. Movement: the Bridge checks memory is on, then deletes one record through [Memory service](../objects/memory-privacy/memory-service.md), or calls [Forget identity](../objects/memory-privacy/forget-identity.md) to clear memory, hashes and the saved task. Output: a `memory_manage_result` and fresh panel state; after Forget all the server ends the live session and the browser drops its owner cookie.

## Why this shape

Forgetting is the visitor's action, never the model's, so it is a plain function the Bridge calls from a visitor message. Forget all also ends the session because the model's prompt was fixed when the connection opened and would still hold the old memory.

## Steps

1. The panel lists records and offers Forget per record, and Forget all behind a confirm step: [`web/src/otto/VoiceAssistant.tsx:509`](../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:476`](../../web/src/otto/VoiceAssistant.tsx).
2. The hook sends `memory_forget` with a record id, or `all: true`: [`web/src/otto/useVoiceAssistant.ts:706`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:715`](../../web/src/otto/useVoiceAssistant.ts).
3. The Bridge routes it to `forget_panel_memory`; with no owner or memory off the answer is `unavailable`: [`server/app/voice/bridge.py:676`](../../server/app/voice/bridge.py), [`server/app/voice/session/memory_panel.py:177`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:186`](../../server/app/voice/session/memory_panel.py).
4. One record: the id must look like a record id, then `forget` deletes it and keeps its hash so it is not learned again; the session goes on: [`server/app/voice/session/memory_panel.py:217`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/memory_service.py:472`](../../server/app/voice/memory_service.py).
5. All: the Bridge calls `forget_identity` off the event loop with `explicit=True`: [`server/app/voice/session/memory_panel.py:191`](../../server/app/voice/session/memory_panel.py).
6. `forget_identity` deletes the owner's records and never-relearn hashes (metadata audit rows stay) and disables the continuity record, so a saved task cannot return: [`server/app/voice/forget.py:53`](../../server/app/voice/forget.py), [`server/app/voice/forget.py:61`](../../server/app/voice/forget.py).
7. On success the Bridge withdraws continuity, drops the owner from the live session, clears the memory context and pending proposals, and reports the count: [`server/app/voice/session/memory_panel.py:194`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:196`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:199`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:203`](../../server/app/voice/session/memory_panel.py).
8. It sends `memory_manage_result`, `memory_state` and `memory_items`, flushes the output and returns from the browser pump, which ends the session, because the open model connection still holds the old memory: [`server/app/voice/bridge.py:677`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:682`](../../server/app/voice/bridge.py), [`server/app/voice/route.py:154`](../../server/app/voice/route.py).
9. The browser shows the result and, after a successful Forget all, asks the server to clear the owner cookie so the next session is a fresh owner: [`web/src/otto/session/panelMessages.ts:100`](../../web/src/otto/session/panelMessages.ts), [`web/src/otto/session/connection.ts:31`](../../web/src/otto/session/connection.ts), [`server/app/voice/route.py:241`](../../server/app/voice/route.py).

## Stops

- A part that fails raises `ForgetIncomplete`; the Bridge answers `failed`, keeps the session and the owner, and the visitor can press again, which is safe: [`server/app/voice/forget.py:16`](../../server/app/voice/forget.py), [`server/app/voice/session/memory_panel.py:206`](../../server/app/voice/session/memory_panel.py).
- Without `explicit=True` neither store is touched: [`server/app/voice/forget.py:42`](../../server/app/voice/forget.py).
- Not removed: the metadata-only audit rows and the hashed withdrawal marker: [`server/app/voice/privacy.py:79`](../../server/app/voice/privacy.py), [`server/app/voice/privacy.py:85`](../../server/app/voice/privacy.py).

## If you change this

- **Hits:** [Forget identity](../objects/memory-privacy/forget-identity.md); [Memory service](../objects/memory-privacy/memory-service.md); [Continuity store](../objects/memory-privacy/continuity-store.md); [Memory panel](../objects/memory-privacy/memory-panel.md); [Continuity and owner cookie](../objects/memory-privacy/continuity.md) (the owner cookie); [ADK bridge](../objects/session-wire/adk-bridge.md)
- **Does not hit:** [Memory consent](../objects/memory-privacy/memory-consent.md) (a model-staged forget of one record is a proposal; see [memory-proposal](memory-proposal.md))

## Surfaces

| Surface | Role |
|---|---|
| `VoiceAssistant.tsx`, `useVoiceAssistant.ts` | the buttons, the message, the cookie clear |
| `bridge.py` | `forget_panel_memory`, ends the session |
| `forget.py` | the two-store delete |
| `route.py` | `DELETE /owner` |

## See

- Objects: [Forget identity](../objects/memory-privacy/forget-identity.md), [Memory service](../objects/memory-privacy/memory-service.md), [Continuity store](../objects/memory-privacy/continuity-store.md); related: [memory-proposal](memory-proposal.md)
- Source: [`server/app/voice/forget.py`](../../server/app/voice/forget.py), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py)
