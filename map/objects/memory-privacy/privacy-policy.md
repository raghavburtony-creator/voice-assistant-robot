---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: server/app/voice/privacy.py
description: What may be stored, as a data-class table, and the redactor for stored text (D-17, D-21, D-26)
---

# Privacy policy

`privacy.py`: a table of data classes saying what the server may persist, and `redact_text`, a best-effort redactor for card, email, phone and secret patterns.

## Why this shape

It is pure standard-library code with no settings and no storage, so any layer can use it and the rules stay in one reviewable table. Redaction is best-effort: it does not catch names or addresses, and the file says so.

## Shape

- One `DataClassPolicy` per class with `may_persist`, sensitivity, retention text and redaction note; transcripts, screenshots, camera frames, files and tool arguments are never stored: [`server/app/voice/privacy.py:20`](../../../server/app/voice/privacy.py), [`server/app/voice/privacy.py:36`](../../../server/app/voice/privacy.py), [`server/app/voice/privacy.py:44`](../../../server/app/voice/privacy.py).
- Stored classes are `memory_record`, `memory_never_relearn`, `continuity_record`, `memory_audit` and `continuity_withdrawal`: [`server/app/voice/privacy.py:60`](../../../server/app/voice/privacy.py), [`server/app/voice/privacy.py:85`](../../../server/app/voice/privacy.py).
- `persist_allowed` fails closed for an unknown or non-string class: [`server/app/voice/privacy.py:99`](../../../server/app/voice/privacy.py).
- `redact_text` returns clean text and sorted category names from the closed list; matched values are not returned: [`server/app/voice/privacy.py:107`](../../../server/app/voice/privacy.py), [`server/app/voice/privacy.py:172`](../../../server/app/voice/privacy.py).
- The retention table is documentation that a test pins; nothing reads it at run time: [`server/app/voice/privacy.py:26`](../../../server/app/voice/privacy.py).
- Users: memory writes ([`server/app/voice/memory_service.py:20`](../../../server/app/voice/memory_service.py)) and proposal staging ([`server/app/voice/memory_consent.py:8`](../../../server/app/voice/memory_consent.py)).

## Connected to

- **owns:** nothing; the policy table is data
- **owned-by:** nothing
- **joins:** [Memory service](../memory-privacy/memory-service.md); [Memory consent](../memory-privacy/memory-consent.md); [Continuity store](../memory-privacy/continuity-store.md) (the `continuity_record` row states its 7-day limit)
- **looks-like-but-is-not:** [Policy gate](../tools-policy/policy-gate.md) (permissions for tool calls) and the browser page-snapshot privacy filter ([Page snapshot](../awareness-perception/page-snapshot.md)); this card is about what the server stores.

## If you change this

- **Hits:** [Memory service](../memory-privacy/memory-service.md); [Memory consent](../memory-privacy/memory-consent.md); [Continuity store](../memory-privacy/continuity-store.md) (retention text)
- **Does not hit:** [Perception gateway](../awareness-perception/perception-gateway.md) (frames are dropped by it, not by this table)

## Surfaces

| Surface | Role |
|---|---|
| `memory_service.py`, `memory_consent.py` | call `redact_text` |
| `server/tests/test_privacy.py` | pins the table and the redactor |

## See

- Source: [`server/app/voice/privacy.py`](../../../server/app/voice/privacy.py)
