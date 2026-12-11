> **Section:** A7 · **Scope:** Memory and privacy consent, bounded storage, disclosure, retention, withdrawal and forgetting.
> **Responsibilities and boundaries:** Session-only voice/perception state is separate from opted-in identity-scoped memory and task continuity. The visitor confirms each memory write/update/forget proposal.
> **Relationships and contracts:** Memory proposal messages are ephemeral until confirmed; record stores, audit metadata, withdrawal markers and continuity records have separate retention/deletion rules.
> **Status:** Memory, consent, the durable result outbox, and CTX-01's one-use ID-only handoff store are implemented in server and web source/tests.
> **Decisions:** D-17, D-21, D-26, D-31, D-34, D-35, D-36; Q-03, Q-07, Q-12, Q-14, Q-15.
> **Implementation:** server/app/voice/memory_service.py; memory_consent.py; forget.py; privacy.py; continuity.py; route.py; bridge.py; session/memory_panel.py; session/inbox.py; outbox.py; handoff.py; context_steward.py; web voice panel, context-pressure messages and visitor-selected task/decision handoff.
> **Tests:** server/tests/test_memory_service.py; test_memory_consent.py; test_privacy.py; test_continuity.py; test_outbox.py; test_handoff.py; test_context_steward.py; durable-task integration tests; web message and lab reconnect tests.
> **Related:** A4–A6, A8, A10; memory-and-privacy decision topic; UML 06–07; map/objects/memory-privacy/ and memory processes.
# A7 Memory, privacy and visitor control

### Visitor-confirmed memory writes (MEM-01)

`recall_memory` and `search_memory` are read-only tools behind the `memory_opt_in` policy permission. They resolve the owner through a process-local registry keyed by the live ADK session id; the stable identity is never placed in ADK state or exposed as a model argument/result. The FTS5 index searches redacted memory content and provenance, excludes sensitive rows by default, and is maintained by SQLite triggers for insert/update/delete/expiry. The current visitor text also selects relevant saved records for bounded context; permanent facts are prioritised when no text query is available.

`propose_memory` stages an add only after an explicit visitor request. `propose_memory_update` and `propose_memory_forget` stage a change for one exact record id. None is a write: the Bridge consumes a matching proposal once, checks its two-minute expiry and the still-enabled memory consent, and applies the matching operation only after the panel's visitor confirmation. Pending proposals are capped at three per session and disappear with it. Owner-written entries are locked against model updates; explicit forget writes only a normalized redacted-content hash to a per-owner never-relearn table. A complete owner-identity withdrawal deletes those hashes; metadata-only memory audit rows survive. This remains the existing WebSocket/Bridge and policy path, not a second event bus, action router or orchestrator (D-19, D-22, D-26, D-34).

### Privacy and lifecycle invariants

- Session-only voice/perception state is discarded at session end (D-04, D-21).
- Camera/screen frames are visitor-started, visibly shared, bounded and not retained by Otto (D-21).
- Cross-session task continuity is a narrow host-scoped record, not general visitor memory (D-20, D-26).
- Memory and durable-work persistence follow the data-class table below (`server/app/voice/privacy.py`): permitted text is redacted before it is written, a redacted memory record is `sensitive`, memory audit rows retain metadata only, and a host can delete memory, continuity and all durable-work rows for one identity with `forget_identity` (README, “Privacy”). The hashed withdrawal marker remains until the host explicitly re-enables continuity. The anonymous web owner (D-34) has `memory_opt_in` false until the visitor opts in, so the six-kind store, FTS5 search and policy-gated tools are inert until then (MEM-02/MEM-03). MEM-04 adds the visitor's memory panel: the switch is the opt-in itself (the server flips that session's `memory_opt_in` and binds the owner), records are listed by kind including sensitive ones for review, and a visitor may forget one record or confirm owner-wide forgetting. Switching memory off hides records without deleting them and ends the open conversation, because the system prompt is fixed when the live connection opens and only a new session drops old memory from the model. Forget all calls `forget_identity` (memory, never-relearn hashes and saved continuity), leaves the session memory-disabled, also ends the open conversation, and the web client then deletes its owner cookie so the next session starts as a fresh owner. Every add/update/forget proposal is individually visitor-confirmed. Owner-written records are model-locked. Restart persistence proof is MEM-05.
- A saved phone AR spot (#220) is a browser-only record: after the visitor's "Remember this spot", the runtime's opaque anchor handle, the mode and the time stay in that browser's `localStorage` and are never sent to the server. The spot can be restored for 30 days; after that, or after "Forget" outside a session, only a mark to delete the handle stays, for at most 30 more days. No pose, frame, depth, mesh, label or location is kept, and "Forget" deletes it from the runtime and the device ([A2](frontend.md), "Placement persistence").
- Research and extension outputs remain untrusted data. They do not widen tool permissions or become actions without the normal checked path.

| Data class | May persist | Sensitivity | Retention (existing rule) | Redaction |
|---|---|---|---|---|
| Voice transcript | no | sensitive | Not stored by the kit; session only (D-04); never in continuity (D-26) | not stored |
| Screenshot | no | sensitive | Forwarded and dropped (D-21) | not stored |
| Camera frame | no | sensitive | Forwarded and dropped (D-21, D-30) | not stored |
| File | no | sensitive | The kit stores no files | not stored |
| Tool arguments | no | sensitive | Not stored; the session audit keeps decision and outcome | not stored |
| Tool results | no | normal | Not stored beyond the session | not stored |
| Memory record | yes | normal, or sensitive when redacted | user_fact/preference/instruction until deleted; episodic 30 days from creation; session 24 h and temporary 1 h after last update; maximum 500 per identity (new writes refused at cap) | applied before write |
| Memory never-relearn hash | yes | sensitive | SHA-256 of normalized, redacted content only; retained for single-item/clear-all forget, removed on full owner withdrawal | No free text |
| Memory audit | yes | sensitive | Metadata only; latest 1,000 events per hashed identity; older rows pruned on the next audit write; rows survive memory deletion | Provenance redacted before write |
| Continuity record | yes | normal | 7 days; removed on completion, cancel or withdrawal (D-26) | n/a (ids and time only) |
| Continuity withdrawal marker | yes | sensitive | Hashed scope/identity key only; retained until the host explicitly re-enables continuity; no expiry (D-26) | n/a (no free text) |
| Durable task | yes | normal | Opt-in only (D-35); closed kind/spec/state, bounded safe title, one-line result and times; expires after 30 days | Redaction applied before write |
| Work consent | yes | normal | Hashed owner key and times only; 365-day rolling expiry; deleted on switch-off or Forget all | n/a (no free text) |
| Approval request | yes | normal | Opt-in only (D-35); tool/risk/state/times and canonical argument hash, never arguments; pending task approval expires in 24 hours | n/a (no free text) |
| Policy audit | yes | normal | Opt-in only (D-35); newest 1,000 rows per owner, 30 days; metadata only | n/a (no free text) |
| Task-result outbox event | yes | normal | Opt-in only (D-35); checked, redacted card; deleted on acknowledgement or after 7 days (D-36) | Redaction applied before write |
| Handoff selection | yes | normal | Opt-in only (D-35); visitor selects up to four current task IDs and four pending decision IDs; consumed once by next matching web session or after 24 hours; switch-off/Forget all deletes it (D-37) | No free text |

Unknown classes are not persisted. The table is data, and `test_privacy.py` pins it. Redaction (emails, phones, Luhn-valid card numbers, keys and passwords) is best-effort and does not cover names or free-form personal facts. "Never persisted" for frames, screenshots and files is a policy plus a test, not a technical impossibility.

For the origin and licence status of implemented assets and architectural references, see [source attribution register](../source-attribution.md).

## Current implementation and boundaries

The server memory store is implemented in `server/app/voice/memory_service.py`; proposal staging and one-use confirmation are in `memory_consent.py`; owner-wide and single-item forgetting are in `forget.py`; redaction and data classes are in `privacy.py`. CTX-01's handoff store contains only owner-validated task and pending decision IDs, selected in the voice panel and consumed once.

Memory is not a transcript store. The root README's Memory and Privacy sections remain the detailed public behaviour description. This fragment preserves the architecture contract and links the implementation. Do not widen persistence, infer consent from speech, or treat the identity cookie as consent.

## Visitor-facing lifecycle

1. Memory is unavailable/off until the owner boundary and visitor opt-in allow it.
2. Otto may stage a bounded add/update/forget proposal; it is not yet a stored record.
3. The visitor accepts or rejects that one-use proposal in the panel.
4. The server consumes the request once, applies policy and records the permitted outcome.
5. The visitor can list and forget one item or request owner-wide forgetting; audit rows and withdrawal markers retain the separate semantics recorded above.

Implementation map: [memory/privacy objects](../../map/objects/memory-privacy/_index.md), [memory proposal](../../map/processes/memory-proposal.md), [forget visitor](../../map/processes/forget-visitor.md), [effects index](../../map/effects/CONTEXT.md).
