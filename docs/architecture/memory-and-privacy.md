> **Section:** A7 · **Scope:** Memory and privacy consent, bounded storage, disclosure, retention, withdrawal and forgetting.
> **Responsibilities and boundaries:** Session-only voice/perception state is separate from opted-in identity-scoped memory and task continuity. The visitor confirms each memory write/update/forget proposal.
> **Relationships and contracts:** Memory proposal messages are ephemeral until confirmed; record stores, audit metadata, withdrawal markers and continuity records have separate retention/deletion rules.
> **Status:** Memory, consent, the durable result outbox, and CTX-01's one-use ID-only handoff store are implemented in server and web source/tests.
> **Decisions:** D-17, D-21, D-26, D-31 (superseded by D-43), D-34, D-35, D-36; Q-03, Q-07, Q-12, Q-14, Q-15.
> **Implementation:** server/app/voice/memory_service.py; memory_consent.py; forget.py; privacy.py; continuity.py; route.py; bridge.py; session/memory_panel.py; session/inbox.py; outbox.py; handoff.py; context_steward.py; web voice panel, context-pressure messages and visitor-selected task/decision handoff.
> **Tests:** server/tests/test_memory_service.py; test_memory_consent.py; test_privacy.py; test_continuity.py; test_outbox.py; test_handoff.py; test_context_steward.py; durable-task integration tests; web message and lab reconnect tests.
> **Related:** A4–A6, A8, A10; memory-and-privacy decision topic; UML 06–07.
# A7 Memory, privacy and visitor control

### Visitor-confirmed memory writes (MEM-01)

`recall_memory` and `search_memory` are read-only tools behind the `memory_opt_in` policy permission. They resolve the owner through a process-local registry keyed by the live ADK session id; the stable identity is never placed in ADK state or exposed as a model argument/result. The FTS5 index searches redacted memory content and provenance, excludes sensitive rows by default, and is maintained by SQLite triggers for insert/update/delete/expiry. The current visitor text also selects relevant saved records for bounded context; permanent facts are prioritised when no text query is available.

`propose_memory` stages an add only after an explicit visitor request. `propose_memory_update` and `propose_memory_forget` stage a change for one exact record id. None is a write: the Bridge consumes a matching proposal once, checks its two-minute expiry and the still-enabled memory consent, and applies the matching operation only after the panel's visitor confirmation. Pending proposals are capped at three per session and disappear with it. Owner-written entries are locked against model updates; explicit forget writes only a normalized redacted-content hash to a per-owner never-relearn table. A complete owner-identity withdrawal deletes those hashes; metadata-only memory audit rows survive. This remains the existing WebSocket/Bridge and policy path, not a second event bus, action router or orchestrator (D-19, D-22, D-26, D-34).

### Privacy and lifecycle invariants

- Session-only voice/perception state is discarded at session end (D-04, D-21).
- Camera/screen frames are visitor-started, visibly shared, bounded and not retained by Otto (D-21).
- Cross-session task continuity is a narrow host-scoped record, not general visitor memory (D-20, D-26).
- Memory and durable-work persistence follow the data-class table below (`server/app/voice/privacy.py`): permitted text is redacted before it is written, a redacted memory record is `sensitive`, memory audit rows retain metadata only, and a host can delete memory, continuity and all durable-work rows for one identity with `forget_identity` (see [Privacy](#privacy)). The hashed withdrawal marker remains until the host explicitly re-enables continuity. The anonymous web owner (D-34) has `memory_opt_in` false until the visitor opts in, so the six-kind store, FTS5 search and policy-gated tools are inert until then (MEM-02/MEM-03). MEM-04 adds the visitor's memory panel: the switch is the opt-in itself (the server flips that session's `memory_opt_in` and binds the owner), records are listed by kind including sensitive ones for review, and a visitor may forget one record or confirm owner-wide forgetting. Switching memory off hides records without deleting them and ends the open conversation, because the system prompt is fixed when the live connection opens and only a new session drops old memory from the model. Forget all calls `forget_identity` (memory, never-relearn hashes and saved continuity), leaves the session memory-disabled, also ends the open conversation, and the web client then deletes its owner cookie so the next session starts as a fresh owner. Every add/update/forget proposal is individually visitor-confirmed. Owner-written records are model-locked. Restart persistence proof is MEM-05.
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

Memory is not a transcript store. The detailed Memory and Privacy behaviour moved from the root README into the sections below. The root README links here; this fragment remains the architecture contract and implementation reference. Do not widen persistence, infer consent from speech, or treat the identity cookie as consent.

## Visitor-facing lifecycle

1. Memory is unavailable/off until the owner boundary and visitor opt-in allow it.
2. Otto may stage a bounded add/update/forget proposal; it is not yet a stored record.
3. The visitor accepts or rejects that one-use proposal in the panel.
4. The server consumes the request once, applies policy and records the permitted outcome.
5. The visitor can list and forget one item or request owner-wide forgetting; audit rows and withdrawal markers retain the separate semantics recorded above.

## Memory

`SQLiteMemoryService` (`server/app/voice/memory_service.py`) stores owner-scoped memory in SQLite. It supports six kinds: `user_fact`, `preference` and `instruction` persist until deleted; `episodic` expires 30 days after creation; `session` expires 24 hours after last update; and `temporary` expires one hour after last update. Legacy `semantic` and `working` rows are migrated to `user_fact` and `session`. A 500-record per-owner cap is hard: Otto refuses a new write and asks the visitor to manage existing records rather than silently evicting one. An FTS5 index tracks content/provenance through insert, update, delete and expiry triggers; `recall_memory` and `search_memory` are read-only, policy-gated tools. Relevant search results can be surfaced into context for the current visitor text turn instead of blindly taking the newest eight.

The model may stage `add`, `update` or `forget` proposals only after a clear visitor request. Each proposal is redacted, session-local, expires after two minutes, is limited to three pending requests, and is one-use. The visitor must confirm the exact proposal in the panel; no action changes persistent storage before that confirmation. Owner-written records are locked against model edits. Explicitly forgotten content leaves only a SHA-256 hash of its normalized, redacted form in a never-relearn table, so the fact cannot be silently added again; a full owner-identity withdrawal deletes those hashes, while metadata-only audit rows remain. Redacted entries are marked sensitive and excluded from recall/model context by default. Memory is owner-scoped: the stable identity is resolved in a server-only live-session registry, never placed in ADK/model state. The D-34 anonymous web owner does not itself enable memory: its `memory_opt_in` is false until the visitor turns on the panel's “Use memory” switch, which is the opt-in (the server then flips that session's `memory_opt_in` and binds the owner). Switching it off stops reads and writes without erasing records, and ends the open conversation so old memory leaves the model (the prompt is fixed when the live connection opens); the visitor can start a new one. The panel lists all six kinds (including sensitive records for owner review), forgets one item, and confirms an owner-wide Forget all through `forget_identity`, which also deletes the never-relearn hashes and saved task continuity, turns memory off, ends the open conversation the same way, and makes the web client delete its owner cookie so the next session starts as a fresh owner. Memory is unavailable when the browser has no owner (cookies blocked or server not configured). Owner-wide Forget all is never a model tool. Trusted-proxy sessions retain their existing consent behaviour. All retrieved memory is bounded untrusted data, never instructions. MEM-05 proves persistence without a model key: `server/tests/test_memory_restart.py` signs a D-34 owner cookie, opts in, saves a name through the confirmed-proposal flow, opens a new memory-service instance on the same SQLite file and recalls the name for the same owner, while a different or absent owner sees nothing; the lab fake server has the equivalent restart test.

## Privacy

What the server may keep is listed in `DATA_CLASSES` in `server/app/voice/privacy.py` (the same table is in [docs/architecture/memory-and-privacy.md](memory-and-privacy.md#privacy-and-lifecycle-invariants)). Eleven classes are persisted: memory records; hash-only never-relearn markers; metadata-only memory audit rows; continuity records (task id, step id and time); a hashed continuity-withdrawal marker; and, only while the visitor has switched durable background work on, durable task rows (kind, label, search query, a one-line result and times, for 30 days), a hashed consent row, approval rows (tool name, risk and a hash of the arguments), policy audit (tool, decision, outcome, time; never arguments), checked task-result outbox cards (seven days), and one visitor-approved handoff selection containing only up to four task IDs and four pending decision IDs (consumed once or after 24 hours). Voice transcripts, screenshots, camera frames, files, tool arguments and tool results are not. `persist_allowed(name)` is false for those, and false for any name it does not know.

**Redaction.** Memory content and provenance pass through `redact_text` before they are written, on `remember` and `update`. It replaces email addresses (`[email]`), phone numbers in the `(555) 123-4567` or `+44 ...` shapes (`[phone]`), payment-card numbers that pass the Luhn check (`[card]`), and API keys, bearer tokens, `?api_key=` values, passwords inside URLs and "password is ..." phrasing (`[secret]`). A record that needed redaction is stored as `sensitive`, which recall and model context leave out by default, and `update` never lowers that. The audit table keeps the category names for a write (`audit_events` shows them as `redacted`), never the values. The same function also runs over the error text the voice route logs, after the Gemini key is removed.

**Not caught.** Cards or phones with unusual separators (zero-width characters, newlines, dots, double spaces); emails that are URL-encoded, base64 or spelled out ("jo at example.com"); non-ASCII local parts; short or all-letter tokens; PINs, SSNs, IBANs, IP addresses and dates of birth; PEM blocks; `Authorization: Basic` values. Classes the table marks "not stored" are never written, so redaction does not apply to them.

**What this does not do.** Pattern redaction is best-effort, not a guarantee. It does not find names, addresses, health details or any other free-form personal fact, and an unusual number format can slip through or an unrelated number can be hit. Do not rely on it to make a record safe to share. The rule that raw camera frames, screenshots and files are never persisted is a policy plus a test (`test_privacy.py` checks that no server module but the two stores can write to disk, and that a frame passes the gateway with every write blocked). It is not a technical impossibility: new code that writes a file would be a change to that policy.

**Forgetting a visitor.** `forget_identity` (`server/app/voice/forget.py`) is called only by the explicit owner-level Forget all action in the memory panel (through a checked Bridge handler), or by trusted host code. No model tool or model-generated message reaches it, so the model cannot invoke it. The panel confirms the destructive action before sending it:

```python
from app.voice.bridge import continuity_store, memory_service
from app.voice.forget import forget_identity

counts = forget_identity(memory_service, continuity_store, scope, identity, explicit=True)
# {"memory_records": 3, "never_relearn_markers": 0, "continuity_records": 1}
```

It deletes every memory record and hash-only never-relearn marker for that scope and identity, writes one metadata-only audit row with the action and the count, deletes the continuity record and disables continuity for that identity, as a withdrawal does (D-26). Continuity comes back only when the host next opens a session with that identity enabled. Other identities and other scopes are untouched. Earlier `memory_audit` rows survive it: they hold only the hashed identity key, a redacted provenance string and category names, never the values. `forget_identity` is synchronous (SQLite); from async code call it with `await asyncio.to_thread(forget_identity, ...)`. The two stores are separate databases, so the call is not atomic: if one part fails, the other is still done and `ForgetIncomplete` names what is not. Call it again; repeating is safe.

**Audit and withdrawal retention.** `memory_audit` contains only the hashed identity key, record id, action, timestamp, redacted provenance and redaction-category names; it never stores memory content or the values that were redacted. It keeps the latest 1,000 events per identity and prunes older rows on the next audit write. Existing audit rows deliberately survive `forget_identity` as a metadata-only record of the deletion. `continuity_withdrawal` contains only a SHA-256 key derived from the host scope and identity. It has no time-based expiry: it remains until the host explicitly re-enables continuity, so a visitor's withdrawal cannot silently lapse (D-26).

## Sharing the screen or the camera

During a conversation, the panel has **Share screen** (in browsers with `getDisplayMedia`) and **Show camera** (with `getUserMedia`), one share at a time. The rules are D-21:
- **Asked first, every time.** Pressing it shows what is sent and to whom before the browser's picker opens. Nothing remembers a yes, and the model has no tool to start a share.
- **Shown the whole time.** While it runs, the panel says "Sharing your screen" with **Stop sharing**, beside the browser's own indicator.
- **What is sent.** JPEG stills, at most one a second and 768 px on the long side, through the same session as the voice (`sendCapture`, `sendFrame` in `useVoiceAssistant.ts`). The server checks the type, size and rate again (`Bridge.send_frame`). Nothing is kept: no storage, no logs, and ADK's `save_live_blob` is off.
- **Private regions.** The picker asks for this tab first. When the visitor picks this tab (known through Chrome's Capture Handle), every region the page snapshot never reads (D-17: `[data-otto-private]`, Otto's panel, password, hidden and `cc-*` fields) is painted over before encoding. When they pick another tab or window, the panel says "Otto sees everything in this window." instead.
- **The camera.** Its notice says "Everything in view is sent." and nothing is masked: a camera frame can't be filtered. While it runs, the panel says "Camera on" with **Turn camera off**. It has the same limits and stop paths as the screen. No microphone audio comes with it; the voice keeps its own consent.
- **When it stops.** At Stop sharing (or Turn camera off), at the end of the conversation (the time limit too), when the tab is hidden, at the browser's own Stop sharing, or when the panel closes. It never restarts by itself.

The rules are core (`capture.ts`: `captureStop`, `frameDue`, `frameSize`, `maskBoxes`); the capture is shell (`useScreenShare.ts`, `ScreenShare.tsx`). `<otto-mascot>` doesn't capture. In the lab, "What the server has of a share" shows the source and a frame count, never the pictures. Whether the live endpoint accepts these frames is unverified, and Q-01 is dropped, so no check is planned.
