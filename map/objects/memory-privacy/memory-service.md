---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: server/app/voice/memory_service.py
description: Identity-scoped SQLite memory: six kinds, retention, FTS5, never-relearn hashes, audit (D-26)
---

# Memory service

`memory_service.py`: the one store of what Otto remembers about an owner, in SQLite, keyed by a hash of scope and identity (D-26).

## Why this shape

Every write is a visitor decision and every record belongs to one hashed owner. The raw identity is never stored, and a fact the visitor forgot cannot be quietly learned again: forgetting keeps only a hash of it.

## Shape

- Six kinds. `user_fact`, `preference` and `instruction` stay until deleted; `episodic` lasts 30 days from creation, `session` 24 hours and `temporary` 1 hour from last update: [`server/app/voice/memory_service.py:22`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:31`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:35`](../../../server/app/voice/memory_service.py).
- Bounds: 2000 characters a record, 500 records and 1000 audit rows per identity, 1200 characters of model context: [`server/app/voice/memory_service.py:25`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:27`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:29`](../../../server/app/voice/memory_service.py).
- Key is SHA-256 of scope and identity, so the identity is never written to disk: [`server/app/voice/memory_service.py:92`](../../../server/app/voice/memory_service.py).
- Tables `memories`, `memory_audit` (metadata only), `memory_never_relearn` (content hashes only) and the FTS5 index `memories_fts`; expired rows are purged on start and before each operation: [`server/app/voice/memory_service.py:156`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:181`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:192`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:199`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:136`](../../../server/app/voice/memory_service.py).
- `remember`, `update` and `forget` raise unless `explicit=True`; `remember` redacts text, marks redacted records sensitive, refuses a hash-excluded fact and refuses at the record cap: [`server/app/voice/memory_service.py:248`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:272`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:305`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:308`](../../../server/app/voice/memory_service.py).
- `recall` leaves out sensitive records unless asked and searches with quoted FTS5 tokens, so a model cannot pass search operators: [`server/app/voice/memory_service.py:363`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:326`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:345`](../../../server/app/voice/memory_service.py).
- `forget` deletes one record and keeps its hash; `forget_identity_data` deletes records and hashes and keeps the metadata audit. `forget_all` keeps hashes too but nothing in `server/app` calls it: [`server/app/voice/memory_service.py:457`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:491`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:477`](../../../server/app/voice/memory_service.py).
- `get_context` builds the JSON the model prompt carries, cut to 1200 characters: [`server/app/voice/memory_service.py:528`](../../../server/app/voice/memory_service.py).
- A process-local map from the live session id to (scope, identity) keeps the identity out of ADK state; tools resolve it by the session id ADK injects: [`server/app/voice/memory_service.py:47`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:51`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:64`](../../../server/app/voice/memory_service.py).
- `owner_locked` records cannot be changed by `update`; nothing at this commit passes `owner_written=True`, so none is created by the app today: [`server/app/voice/memory_service.py:425`](../../../server/app/voice/memory_service.py), [`server/app/voice/memory_service.py:278`](../../../server/app/voice/memory_service.py).

## Connected to

- **owns:** the SQLite file `memory_store_path` ([`server/app/config.py:63`](../../../server/app/config.py)) and the session-to-owner map
- **owned-by:** [Memory runtime instance](../memory-privacy/memory-runtime.md) (the one shared instance)
- **joins:** [Privacy policy](../memory-privacy/privacy-policy.md) (redaction before every write); [Memory consent](../memory-privacy/memory-consent.md) (proposals become writes only here); [Forget identity](../memory-privacy/forget-identity.md) (calls `forget_identity_data`); [Policy gate](../tools-policy/policy-gate.md) (`memory_opt_in`)
- **looks-like-but-is-not:** [Continuity store](../memory-privacy/continuity-store.md) (guided-task step, not facts, and a separate database); [Memory consent](../memory-privacy/memory-consent.md) (a pending proposal that has stored nothing)

## If you change this

- **Hits:** [Memory runtime instance](../memory-privacy/memory-runtime.md); [Forget identity](../memory-privacy/forget-identity.md); [Memory consent](../memory-privacy/memory-consent.md); [Privacy policy](../memory-privacy/privacy-policy.md) (its `memory_record` rows state these numbers); [Tool implementations](../tools-policy/tool-implementations.md) (memory tools); [ADK bridge](../session-wire/adk-bridge.md) (panel and consent handlers)
- **Does not hit:** [Continuity store](../memory-privacy/continuity-store.md)

## Surfaces

| Surface | Role |
|---|---|
| `bridge.py` | writes after consent, lists, forgets one |
| `tools.py` memory tools | recall and search only; they stage proposals, never write |
| `forget.py` | deletes identity data |
| `server/tests/test_memory_*.py` | pin the rules |

## See

- Source: [`server/app/voice/memory_service.py`](../../../server/app/voice/memory_service.py)
- Decision: D-26 in [`docs/decisions/README.md`](../../../docs/decisions/README.md)
