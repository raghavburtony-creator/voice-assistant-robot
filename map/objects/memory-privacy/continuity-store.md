---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/continuity_store.py
description: SQLite guided-task record, one per owner, seven days (D-20)
---

# Continuity store

`continuity_store.py`: a small SQLite store of one bounded record per owner, the guided task and step they were on, so a task can resume in a later session.

## Why this shape

It keeps ids and a time, never words, and never the raw identity: the key is a hash and the payload has exactly four fields. A withdrawal is a separate marker that survives deletion, so a task cannot silently come back.

## Shape

- `ContinuityRecord` is exactly scope, task, step and savedAt: [`server/app/voice/continuity_store.py:21`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:72`](../../../server/app/voice/continuity_store.py).
- Retention 7 days; ids at most 64 characters of letters, digits and `_.:-`: [`server/app/voice/continuity_store.py:16`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:17`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:43`](../../../server/app/voice/continuity_store.py).
- Key is SHA-256 of scope and identity; tables `continuity` and `continuity_disabled`: [`server/app/voice/continuity_store.py:39`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:55`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:56`](../../../server/app/voice/continuity_store.py).
- `load` deletes a record that is malformed, wrong scope or expired and returns nothing: [`server/app/voice/continuity_store.py:67`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:79`](../../../server/app/voice/continuity_store.py).
- `save` does nothing while the owner is disabled; `disable` deletes the record and adds the marker; `enable` removes the marker: [`server/app/voice/continuity_store.py:90`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:110`](../../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:116`](../../../server/app/voice/continuity_store.py).
- The Bridge keeps its own module-level instance (`continuity_store`), not the memory runtime: [`server/app/voice/bridge.py:112`](../../../server/app/voice/bridge.py).
- It saves while a task runs, deletes on completion or an invalid step, offers a resume once the page registers its tasks, and disables on `continuity_clear`: [`server/app/voice/session/continuity_flow.py:11`](../../../server/app/voice/session/continuity_flow.py), [`server/app/voice/session/continuity_flow.py:52`](../../../server/app/voice/session/continuity_flow.py), [`server/app/voice/session/continuity_flow.py:72`](../../../server/app/voice/session/continuity_flow.py).

## Connected to

- **owns:** the SQLite file `continuity_store_path` ([`server/app/config.py:63`](../../../server/app/config.py))
- **owned-by:** nothing
- **joins:** [Continuity and owner cookie](../memory-privacy/continuity.md) (identity and `tasks_opt_in`); [Guided task](../guidance/guided-task.md) (the task and step ids it keeps); [Forget identity](../memory-privacy/forget-identity.md) (disables it); [Privacy policy](../memory-privacy/privacy-policy.md) (`continuity_record` row)
- **looks-like-but-is-not:** [Memory service](../memory-privacy/memory-service.md) (remembered facts, a different database); the browser's own per-tab saved task in session storage (see [Guided task](../guidance/guided-task.md)).

## If you change this

- **Hits:** [Guided task](../guidance/guided-task.md) (resume); [Forget identity](../memory-privacy/forget-identity.md); [ADK bridge](../session-wire/adk-bridge.md); [Privacy policy](../memory-privacy/privacy-policy.md)
- **Does not hit:** [Memory service](../memory-privacy/memory-service.md)

## Surfaces

| Surface | Role |
|---|---|
| `bridge.py` | saves, loads, deletes, disables |
| `forget.py` | disables it on Forget all |
| `server/tests/test_continuity*.py` | pin it |

## See

- Source: [`server/app/voice/continuity_store.py`](../../../server/app/voice/continuity_store.py)
