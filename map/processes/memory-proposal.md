---
type: process
status: verified
verified: 2026-12-08
commit: 8bb3488
description: Propose, confirm and save, update or forget one memory (D-26)
consumes: [../objects/memory-privacy/memory-consent.md, ../objects/memory-privacy/memory-service.md, ../objects/memory-privacy/memory-panel.md, ../objects/memory-privacy/privacy-policy.md]
produces: [../objects/memory-privacy/memory-service.md]
---

# Memory proposal

Otto may ask to remember, change or forget one fact; nothing is stored until the visitor presses the button on the card the panel shows.

## Input → Movement → Output

Input: the visitor asks Otto to remember something and memory is on. Movement: a tool stages a redacted, expiring proposal in session state; the Bridge shows it as a card; the visitor's choice comes back as `memory_consent` and the Bridge consumes it once. Output: a record added, updated or deleted in [Memory service](../objects/memory-privacy/memory-service.md), and a `memory_result` status for the card.

## Why this shape

The model proposes and the visitor decides (D-22, D-26). The tool can only stage, the confirm function is reachable only from the visitor's message, and the Bridge checks again at confirm time, so a switch-off or forget-all in between cannot be undone by an old approval.

## Steps

1. The three tools are medium risk and need `memory_opt_in`, which the policy gate grants only while `memory_enabled` is true in session state: [`server/app/voice/tool_registry.py:65`](../../server/app/voice/tool_registry.py), [`server/app/voice/policy.py:106`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:109`](../../server/app/voice/policy.py).
2. `propose_memory` refuses unless memory is on and the session has a bound owner, and refuses a fact the visitor already forgot: [`server/app/voice/tools.py:285`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:293`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:296`](../../server/app/voice/tools.py). `propose_memory_update` and `propose_memory_forget` take an existing record id: [`server/app/voice/tools.py:308`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:330`](../../server/app/voice/tools.py).
3. `stage_memory_proposal` redacts the text, keeps at most 3 pending and stores the proposal with a 120-second life: [`server/app/voice/memory_consent.py:66`](../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:87`](../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:14`](../../server/app/voice/memory_consent.py).
4. The tool queues it on the action sink; nothing is written yet: [`server/app/voice/tools.py:301`](../../server/app/voice/tools.py).
5. The Bridge drains the sink, re-reads the pending proposal and sends `memory_proposal` only if it still matches: [`server/app/voice/bridge.py:887`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:890`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:892`](../../server/app/voice/bridge.py).
6. The browser checks the message, keeps the last 3 and shows a card with Save or Not now (Update or Forget for those operations): [`web/src/otto/messages.ts:21`](../../web/src/otto/messages.ts), [`web/src/otto/useVoiceAssistant.ts:608`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/VoiceAssistant.tsx:63`](../../web/src/otto/VoiceAssistant.tsx).
7. The visitor's button sends `memory_consent` with the request id and a boolean: [`web/src/otto/useVoiceAssistant.ts:794`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:802`](../../web/src/otto/useVoiceAssistant.ts).
8. `consume_memory_proposal` removes the proposal and returns `accepted`, `discarded` or `expired`; a repeated id returns nothing: [`server/app/voice/bridge.py:441`](../../server/app/voice/bridge.py), [`server/app/voice/memory_consent.py:148`](../../server/app/voice/memory_consent.py).
9. If accepted, the Bridge checks again that the owner is opted in, memory is enabled and the session is still bound to that owner, else the status is `unavailable`: [`server/app/voice/bridge.py:451-455`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:455`](../../server/app/voice/bridge.py).
10. It then writes off the event loop with `explicit=True` and the provenance "visitor approved in voice panel": `remember` for add, `update`, or `forget` (which keeps a hash so the fact is not relearned): [`server/app/voice/bridge.py:465`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:470`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:477`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:488`](../../server/app/voice/bridge.py).
11. On success the stored context in state is refreshed. The open model connection keeps the prompt it started with, so the new context shows in the next session; the recall tools read the store directly: [`server/app/voice/bridge.py:504`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:700-703`](../../server/app/voice/bridge.py).
12. The Bridge sends `memory_result` with `saved`, `discarded`, `expired`, `unavailable` or `failed`; the card shows it: [`server/app/voice/bridge.py:513`](../../server/app/voice/bridge.py), [`web/src/otto/useVoiceAssistant.ts:614`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:86`](../../web/src/otto/useVoiceAssistant.ts).

## Stops

- Memory off, no owner bound, an empty or over-long text, or three proposals already pending: the tool returns an error and no card appears: [`server/app/voice/tools.py:292`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:300`](../../server/app/voice/tools.py).
- A proposal not answered in 120 seconds expires; answering it returns `expired`: [`server/app/voice/memory_consent.py:164`](../../server/app/voice/memory_consent.py).
- Switching memory off drops pending proposals and, because the prompt is fixed at connect, ends the live session: [`server/app/voice/bridge.py:559`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:700`](../../server/app/voice/bridge.py).
- A write that raises (full, hash-excluded, store error) is logged by class only and the card says `failed`: [`server/app/voice/bridge.py:511`](../../server/app/voice/bridge.py).

## If you change this

- **Hits:** [Memory consent](../objects/memory-privacy/memory-consent.md); [Memory service](../objects/memory-privacy/memory-service.md); [Memory panel](../objects/memory-privacy/memory-panel.md); [Privacy policy](../objects/memory-privacy/privacy-policy.md); [Tool implementations](../objects/tools-policy/tool-implementations.md); [ADK bridge](../objects/session-wire/adk-bridge.md)
- **Does not hit:** [Forget identity](../objects/memory-privacy/forget-identity.md) (Forget all in the panel does not use a proposal; see [forget-visitor](forget-visitor.md))

## Surfaces

| Surface | Role |
|---|---|
| `tools.py` | stages a proposal |
| `memory_consent.py` | holds and consumes it |
| `bridge.py` | shows it, consumes the answer, writes |
| `VoiceAssistant.tsx`, `useVoiceAssistant.ts` | the card and the answer |
| `memory_service.py` | the store |

## See

- Objects: [Memory consent](../objects/memory-privacy/memory-consent.md), [Memory service](../objects/memory-privacy/memory-service.md), [Memory panel](../objects/memory-privacy/memory-panel.md), [Privacy policy](../objects/memory-privacy/privacy-policy.md); related: [forget-visitor](forget-visitor.md)
- Source: [`server/app/voice/memory_consent.py`](../../server/app/voice/memory_consent.py), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py), [`server/app/voice/tools.py`](../../server/app/voice/tools.py)
