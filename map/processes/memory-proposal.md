---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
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

1. The three tools are medium risk and need `memory_opt_in`, which the policy gate grants only while `memory_enabled` is true in session state: [`server/app/voice/tool_registry.py:66`](../../server/app/voice/tool_registry.py), [`server/app/voice/policy.py:110`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:113`](../../server/app/voice/policy.py).
2. `propose_memory` refuses unless memory is on and the session has a bound owner, and refuses a fact the visitor already forgot: [`server/app/voice/tools.py:285`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:293`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:296`](../../server/app/voice/tools.py). `propose_memory_update` and `propose_memory_forget` take an existing record id: [`server/app/voice/tools.py:308`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:330`](../../server/app/voice/tools.py).
3. `stage_memory_proposal` redacts the text, keeps at most 3 pending and stores the proposal with a 120-second life: [`server/app/voice/memory_consent.py:66`](../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:87`](../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:14`](../../server/app/voice/memory_consent.py).
4. The tool queues it on the action sink; nothing is written yet: [`server/app/voice/tools.py:301`](../../server/app/voice/tools.py).
5. The Bridge drains the sink, re-reads the pending proposal and sends `memory_proposal` only if it still matches: [`server/app/voice/bridge.py:736`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:739`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:741`](../../server/app/voice/bridge.py).
6. The browser checks the message, keeps the last 3 and shows a card with Save or Not now (Update or Forget for those operations): [`web/src/otto/messages.ts:21`](../../web/src/otto/messages.ts), [`web/src/otto/session/panelMessages.ts:83`](../../web/src/otto/session/panelMessages.ts), [`web/src/otto/VoiceAssistant.tsx:104`](../../web/src/otto/VoiceAssistant.tsx).
7. The visitor's button sends `memory_consent` with the request id and a boolean: [`web/src/otto/useVoiceAssistant.ts:673`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:681`](../../web/src/otto/useVoiceAssistant.ts).
8. `consume_memory_proposal` removes the proposal and returns `accepted`, `discarded` or `expired`; a repeated id returns nothing: [`server/app/voice/session/memory_panel.py:28`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/memory_consent.py:148`](../../server/app/voice/memory_consent.py).
9. If accepted, the Bridge checks again that the owner is opted in, memory is enabled and the session is still bound to that owner, else the status is `unavailable`: [`server/app/voice/session/memory_panel.py:38-42`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:42`](../../server/app/voice/session/memory_panel.py).
10. It then writes off the event loop with `explicit=True` and the provenance "visitor approved in voice panel": `remember` for add, `update`, or `forget` (which keeps a hash so the fact is not relearned): [`server/app/voice/session/memory_panel.py:52`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:57`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:64`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/session/memory_panel.py:75`](../../server/app/voice/session/memory_panel.py).
11. On success the stored context in state is refreshed. The open model connection keeps the prompt it started with, so the new context shows in the next session; the recall tools read the store directly: [`server/app/voice/session/memory_panel.py:91`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/bridge.py:668-671`](../../server/app/voice/bridge.py).
12. The Bridge sends `memory_result` with `saved`, `discarded`, `expired`, `unavailable` or `failed`; the card shows it: [`server/app/voice/session/memory_panel.py:100`](../../server/app/voice/session/memory_panel.py), [`web/src/otto/session/panelMessages.ts:89`](../../web/src/otto/session/panelMessages.ts), [`web/src/otto/session/panelState.ts:17`](../../web/src/otto/session/panelState.ts).

## Stops

- Memory off, no owner bound, an empty or over-long text, or three proposals already pending: the tool returns an error and no card appears: [`server/app/voice/tools.py:292`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:300`](../../server/app/voice/tools.py).
- A proposal not answered in 120 seconds expires; answering it returns `expired`: [`server/app/voice/memory_consent.py:164`](../../server/app/voice/memory_consent.py).
- Switching memory off drops pending proposals and, because the prompt is fixed at connect, ends the live session: [`server/app/voice/session/memory_panel.py:147`](../../server/app/voice/session/memory_panel.py), [`server/app/voice/bridge.py:668`](../../server/app/voice/bridge.py).
- A write that raises (full, hash-excluded, store error) is logged by class only and the card says `failed`: [`server/app/voice/session/memory_panel.py:98`](../../server/app/voice/session/memory_panel.py).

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
