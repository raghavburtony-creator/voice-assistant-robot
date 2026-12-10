---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/memory_consent.py
description: Visitor-confirmed add, update and forget proposals, staged in session state
---

# Memory consent

`memory_consent.py`: the short-lived, one-use proposals a memory tool stages and only the visitor can accept; staging never writes memory.

## Why this shape

The model may ask but not decide. A proposal lives in ADK session state, expires, and is consumed once by a function the Bridge calls on a visitor message, so no model or tool input can approve its own request.

## Shape

- At most 3 pending proposals, 600 characters, 120-second life, the last 16 resolved ids remembered: [`server/app/voice/memory_consent.py:13`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:14`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:15`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:12`](../../../server/app/voice/memory_consent.py).
- Operations `add`, `update`, `forget`; an update or forget needs a valid record id, an add must have none: [`server/app/voice/memory_consent.py:17`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:78`](../../../server/app/voice/memory_consent.py).
- `stage_memory_proposal` redacts the text and keeps only the redaction categories, then stores the proposal under `memory_pending`: [`server/app/voice/memory_consent.py:66`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:87`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:10`](../../../server/app/voice/memory_consent.py).
- `pending_memory_proposal` re-reads a proposal so the Bridge can confirm what it is about to show: [`server/app/voice/memory_consent.py:109`](../../../server/app/voice/memory_consent.py).
- `consume_memory_proposal` is one-use: it returns `accepted` with the data, `discarded`, or `expired`, and a repeat of a resolved id returns nothing: [`server/app/voice/memory_consent.py:148`](../../../server/app/voice/memory_consent.py), [`server/app/voice/memory_consent.py:152`](../../../server/app/voice/memory_consent.py).
- Callers: tools stage ([`server/app/voice/tools.py:298`](../../../server/app/voice/tools.py)); only the Bridge consumes ([`server/app/voice/session/memory_panel.py:28`](../../../server/app/voice/session/memory_panel.py)).

## Connected to

- **owns:** the `memory_pending` and `memory_resolved` keys in session state
- **owned-by:** nothing
- **joins:** [Privacy policy](../memory-privacy/privacy-policy.md) (redaction at staging); [Memory service](../memory-privacy/memory-service.md) (the write after acceptance); [Memory panel](../memory-privacy/memory-panel.md) (shows the proposal and sends the choice)
- **looks-like-but-is-not:** [Memory service](../memory-privacy/memory-service.md) (stores records; this stores only unconfirmed requests); [Policy gate](../tools-policy/policy-gate.md) (a tool-call permission decision, not the visitor's choice)

## If you change this

- **Hits:** [Memory panel](../memory-privacy/memory-panel.md); [Memory service](../memory-privacy/memory-service.md); [Tool implementations](../tools-policy/tool-implementations.md) (the three `propose_memory*` tools); [ADK bridge](../session-wire/adk-bridge.md)
- **Does not hit:** [Forget identity](../memory-privacy/forget-identity.md) (the panel's Forget buttons are visitor actions and do not use a proposal)

## Surfaces

| Surface | Role |
|---|---|
| `tools.py` `propose_memory*` | stage a proposal |
| `bridge.py` `resolve_memory_consent` | consumes it on a `memory_consent` message |

## See

- Source: [`server/app/voice/memory_consent.py`](../../../server/app/voice/memory_consent.py)
