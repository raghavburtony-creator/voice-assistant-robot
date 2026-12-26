# Tools and permissions
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [tools-and-actions.md](../architecture/tools-and-actions.md)
## Accepted decisions
## D-02 Every action is checked twice

**Decision:** A tool checks its arguments on the server, and `toAssistantAction` checks the action again in the browser before `onAction` runs it.
**Why:** The model's output is untrusted. Two checks mean one bug on either side can't run an unknown action.
**Where:** `server/app/voice/tools.py`, `web/src/otto/messages.ts`; test `test_run_command_only_allows_known_commands`.

## D-14 Guidance: the host says what, Otto decides how

**Decision:** The host names a target (`guide.show`, a task step, or the voice); Otto picks the size (skip, offer, glance, point, approach, explain) from the request and the situation, and holds back unrequested ones (cooldown, asleep, tab hidden, in a conversation, explicit modes capped at point unless major). The rules are core: `planGuide` in `guidance/guide.ts` and the task machine in `guidance/task.ts` are pure, and both are in `CORE`. The shell does the work: `guidance/runner.ts` carries out a plan, `guidance/targets.ts` reads the page's targets. The voice's `show_target` tool accepts only target ids the page reported to the server, and the browser checks the id against the page again (D-02).
**Why:** The host knows what matters; Otto knows how much of his attention it deserves. Keeping the judgement pure makes it testable without a browser, and the model can't point at something the page never offered.
**Where:** `web/src/otto/guidance/guide.ts`, `task.ts`, `runner.ts`, `targets.ts` and their tests; `web/src/otto/layers.test.ts`; `show_target` in `server/app/voice/tools.py`, test `test_show_target_only_allows_reported_targets`; `toAssistantAction` in `web/src/otto/messages.ts`; README, "Interactive guidance".

## D-16 Otto sees task progress and offers help himself; the voice can start offered tasks

**Decision:**
- **Observed progress.** A task step may name what finishes it (`doneWhen`) and what undoes it (`undoneWhen`), and the task what abandons it (`cancelWhen`). The signals are the visitor activating or typing in a target, or an app event in the awareness vocabulary.
- **The rules are core.** `observe` in `guidance/task.ts` maps an observation to next, skip, back, cancel or nothing. The shell (`guidance/observe.ts`) watches clicks and typing on targets and the app's events, only while a task runs.
- **Help.** An event can name a `help` target. `guidance/help.ts` (core) turns it into a guide request only when help is likely needed: the same failure again within `helpWindowMs`, a major failure, attention, or major waiting. The guide's own judgement (D-14) still decides how much to show, and no offer is made while a task runs.
- **Voice.** The voice's `start_guided_task` tool accepts only task ids the page reported in `guide_tasks` (`registerGuideTask`), and the browser checks the id again (D-02).

**Why:** Guiding means seeing that the visitor did the step, not waiting for the host to say so. Telling "something happened" apart from "something happened they need help with" needs a rule, and repetition is the cheapest honest signal. The model can't start a task the page never offered.
**Where:** `web/src/otto/guidance/task.ts`, `help.ts`, `observe.ts`, `targets.ts` (`registerGuideTask`) and their tests; `web/e2e/guidance.spec.ts`; `start_guided_task` in `server/app/voice/tools.py`, test `test_start_guided_task_only_allows_reported_tasks`; `toAssistantAction` in `web/src/otto/messages.ts`; README, "Interactive guidance".

## D-30 Environmental observations may propose bounded awareness events through the checked pipeline

**Superseded by D-48 (2026-12-16).** Environmental awareness needed camera sharing, and both left Otto for their own repository; this record stays as history.

**Decision:**
- **Allow visitor-shared camera observations to propose an awareness event.** While the visitor has explicitly started camera sharing for the active voice session, the model may use a dedicated, narrow tool to propose that Otto pay attention to a notable environmental observation. The model's visual interpretation remains untrusted and uncertain; it is a proposal, not a fact or an instruction.
- **Use one event vocabulary and one event bus.** The first implementation maps an accepted proposal to the existing `attention` event through `createOttoEvents`. It does not create a new event type, bus, conversation, or reaction engine. The first slice must not accept `success`, `failure`, `permission`, `task`, `express`, movement, navigation, guidance, or arbitrary host actions as environmental proposals.
- **Keep the proposal narrow and location-free.** The tool accepts only a closed, documented topic/category allow-list and a short plain-text explanation. It cannot provide a DOM selector, coordinates, `where`, `help`, arbitrary `data`, URLs, or an action target. Text is length-capped and stripped of control characters; the browser drops unknown fields and values. The first slice does not infer identity, face, emotion, health, protected or other sensitive traits.
- **Preserve every authority check.** The model calls the dedicated tool; the server validates the schema, active session, current camera-share state and per-session rate/duplicate limits; the browser independently validates the event and confirms camera sharing is still active; only then may the host dispatch the mapped `attention` event to `createOttoEvents`. Otto's existing reaction rules, cooldowns, repeat suppression, hidden-tab behaviour and host configuration decide whether and how to react. A proposal can never directly invoke a page, navigation, guidance or other action.
- **Camera consent remains visitor-owned.** The visitor must start camera sharing through the existing D-21 flow, see the active indicator and retain the Stop control. The model cannot start, restart, widen or prolong capture. Proposals are accepted only during that active share and voice session; Stop, session end, hidden-tab stop, disconnect or consent withdrawal invalidates pending proposals. Screen sharing alone does not enable environmental proposals in this first slice.
- **Bound uncertainty and failure.** The tool may abstain; malformed, unsupported, low-confidence, stale, duplicate, over-rate, cross-session or post-Stop proposals are dropped without reaction. No queued proposal survives a session or share lifecycle boundary. No frames, crops, embeddings or model reasoning are retained by this feature or written to logs, analytics, browser storage or continuity state. A provider's own handling remains subject to the disclosures and terms already required by D-21.
- **No speech shortcut.** Spoken output, transcripts and free-form model text never create an awareness event. Only the validated tool proposal can enter this path.

**Why:** E5 needs a way to let visitor-authorised visual context influence Otto's existing awareness system, but the model's description of a frame cannot itself become authority. A dedicated proposal with a closed event mapping preserves D-22's checks, D-19's single pipeline, D-21's visitor-controlled capture and D-18's existing presentation channels. Restricting the first slice to a location-free `attention` event prevents visual observations from being converted into arbitrary actions or high-impact app outcomes.

**First implementation slice:** Add a provider-neutral environmental proposal contract and deterministic fake adapter; expose one camera-session-scoped tool that emits only the bounded proposal; validate it server-side and again in the browser; map accepted proposals to `events.notify({ type: 'attention', topic, message, importance: 'minor' })`; add rate, duplicate, lifecycle, malformed-input and cross-session tests. No new model, provider, capture rate, raw-frame buffer, event bus or action is part of this slice. The exact topic allow-list and confidence representation must be declared in the contract and tested; unknown categories abstain.

**Where:** D-02, D-18, D-19, D-21 and D-22; `web/src/otto/awareness/events.ts` and `reactions.ts`; `web/src/otto/awareness/avatar.ts` and `messages.ts` for browser-side validation patterns; `server/app/voice/tools.py`, `sink.py` and `bridge.py` for the checked server path; `web/src/otto/useVoiceAssistant.ts` and `useScreenShare.ts` for the camera-share lifecycle; and the new environmental proposal contract and tests. Q-10 is answered by D-30. This decision authorises a bounded proposal path; it does not claim that environmental recognition has shipped.
## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-10 | How may visitor-shared environmental observations produce Otto awareness/reaction events without turning model observations or speech into authority, bypassing the checked action chain, or introducing ambient capture? Define the permitted proposer, event vocabulary, checks, consent/session boundary and failure behaviour. | Environmental-intelligence event/reaction path | project owner | answered by D-30 |
| Q-17 | May Otto fill in a form field for a visitor who dictates it? It would help most the people who can't type easily. But filling changes the page's state, so under D-23 the page's own report isn't enough authority, and D-17 says no typed value is read. The answer says who registers a fillable field (the deployment, in `site.json`, as commands are), whether the visitor confirms each value in the panel before it is written, which fields are never fillable (password, payment, one-time code, consent boxes), whether a value may be read back, that Otto never submits, and how it is undone. Until then Otto points at the field and the visitor types. | Voice form filling | project owner | open |
