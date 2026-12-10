---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/forget.py
description: Forgetting one owner across the memory and continuity stores (D-17, D-26)
---

# Forget identity

`forget.py`: `forget_identity` deletes one owner's memory records, never-relearn hashes and continuity record, and is reachable only from the visitor's Forget all.

## Why this shape

Forgetting must be whole and must not be asked for by the model. It is a plain function that takes both stores as arguments, so it sits above them and no tool can reach it. The two stores are separate databases, so a half failure is reported and the call is safe to repeat.

## Shape

- `explicit=True` is required and checked before either store is touched: [`server/app/voice/forget.py:26`](../../../server/app/voice/forget.py), [`server/app/voice/forget.py:43`](../../../server/app/voice/forget.py).
- Memory: records and never-relearn hashes go; the metadata audit rows stay: [`server/app/voice/forget.py:53`](../../../server/app/voice/forget.py), [`server/app/voice/memory_service.py:491`](../../../server/app/voice/memory_service.py).
- Continuity is disabled, not only deleted, so a saved task cannot silently return until a host re-enables the identity: [`server/app/voice/forget.py:61`](../../../server/app/voice/forget.py), [`server/app/voice/continuity_store.py:110`](../../../server/app/voice/continuity_store.py).
- Not atomic: each part is tried, and a failure raises `ForgetIncomplete` naming what is not done: [`server/app/voice/forget.py:16`](../../../server/app/voice/forget.py), [`server/app/voice/forget.py:71`](../../../server/app/voice/forget.py).
- Only caller is the Bridge's panel handler; on success the Bridge drops the owner, clears memory state and ends the live session: [`server/app/voice/session/memory_panel.py:191`](../../../server/app/voice/session/memory_panel.py), [`server/app/voice/bridge.py:681`](../../../server/app/voice/bridge.py).

## Connected to

- **owns:** nothing; it deletes through the two stores
- **owned-by:** nothing
- **joins:** [Memory service](../memory-privacy/memory-service.md); [Continuity store](../memory-privacy/continuity-store.md); [ADK bridge](../session-wire/adk-bridge.md) (`forget_panel_memory`, the only caller); [Privacy policy](../memory-privacy/privacy-policy.md) (states what survives)
- **looks-like-but-is-not:** `SQLiteMemoryService.forget` (one record, keeps its hash) and `forget_all` (keeps every hash; no caller in `server/app`); the `continuity_clear` message (see [Continuity store](../memory-privacy/continuity-store.md)), which withdraws the saved task only.

## If you change this

- **Hits:** [Memory service](../memory-privacy/memory-service.md); [Continuity store](../memory-privacy/continuity-store.md); [Memory panel](../memory-privacy/memory-panel.md) (Forget all); [ADK bridge](../session-wire/adk-bridge.md)
- **Does not hit:** [Tool registry](../tools-policy/tool-registry.md) (no tool can call it)

## Surfaces

| Surface | Role |
|---|---|
| `bridge.py` `forget_panel_memory` | calls it after the visitor confirms |
| `server/tests/test_forget*.py` | pin the rules |

## See

- Source: [`server/app/voice/forget.py`](../../../server/app/voice/forget.py)
- Used by: [Forget visitor](../../processes/forget-visitor.md)
