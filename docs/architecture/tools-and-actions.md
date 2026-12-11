> **Section:** A6 · **Scope:** How a model-proposed tool call becomes a checked server capability or visitor-approved host action.
> **Responsibilities and boundaries:** The model proposes, but is not an authorisation source. Registry and policy checks gate each server call; the browser checks host actions again and the host owns final execution.
> **Relationships and contracts:** Registry schemas, risk/permission metadata, per-call checks, session audit and action sink form one chain. Environmental observations are proposals through that chain, not another action channel.
> **Status:** The current authority chain is implemented and has architecture/integration test coverage; this migration does not claim test execution.
> **Decisions:** D-02, D-14, D-16, D-19, D-22, D-30; Q-04, Q-10.
> **Implementation:** server/app/voice/tool_registry.py; policy.py; tools.py; sink.py; bridge.py; web/src/otto/messages.ts; host App.tsx onAction.
> **Tests:** server/tests/test_architecture.py; test_integration_chain.py; test_voice.py; test_environmental.py.
> **Related:** A3–A5, A7–A8; tools-and-permissions and architecture-boundaries decisions; UML 02 and 05; map/processes/tool-call-chain.md and action-to-page.md.
# A6 Tool execution and runtime authority

### Who decides at runtime

Authority is a chain, not one component (D-22). Each link can only narrow what the one before it allowed:

1. **The model proposes.** It calls a tool. What it says carries no authority: speech, transcripts, and what a frame or the page snapshot shows are never turned into an action (D-17, D-18, D-21).
2. **The registry gateway and server check.** `tool_registry.py` validates the call against the registered input schema, invokes `policy.py` for a fail-closed risk/permission decision, and normalizes its result. Unknown permissions and missing prerequisites are denied before the checked function runs. `confirmation_required` is not consent: the call returns `pending` without running, and only the browser's `approval_answer` (never model text) opens a one-call, argument-bound approval (`approvals.py`, POL-03, #173). The bounded session-local audit records request id, tool, decision, narrow action scope, dispatch outcome and verification state without raw arguments or user content. The existing function in `tools.py` still refuses arguments outside its `Literal`s or the ids the page reported (D-02, D-03, D-14, D-16). Per-session limits include the sink's cap of 16 queued actions.
3. **The browser checks again.** `toAssistantAction` and `toAssistantCard` in `messages.ts` (D-02, D-18). A test keeps the action kinds the tools send equal to the ones the browser accepts.
4. **The action is carried out.** Page actions (`navigate`, `command`) by the host's `onAction`, under its own rules. Otto's own actions (`guide`, `task`, `task_move`) by the guide, in `Otto.tsx`, and `card` by the panel; each is then passed to `onAction` too. The host controls Otto's own actions upstream, through the targets and tasks it reports.
5. **Otto decides how.** `planGuide` and the task machine decide how much of his attention a request gets, and hold back what doesn't deserve it (D-14, D-16).

**The visitor is above the chain.** Some acts are the visitor's alone, and no tool may do them, checked or not: answering the mic consent, turning on "Hey Otto" (D-08), starting a camera or screen share (D-21), starting local hand control (D-31), and pressing a card's follow-up (D-18). The visitor's Stop, Not now and the panel's undo win over anything the model proposed.

### Environmental observation proposals (D-30)
While the visitor has actively shared the camera in the current voice session, the model may call one narrow environmental-proposal tool. This is the only permitted bridge from visual interpretation to environmental awareness: speech, transcripts and ordinary model text never create an event. The server checks the closed proposal schema, current session and camera-share lifecycle, then applies per-session rate and duplicate suppression. The browser validates the proposal independently and confirms the share is still active. A valid proposal maps only to the existing `attention` event, with a bounded topic and short plain-text message, and is dispatched through the host's existing `createOttoEvents` instance. Otto's normal reaction policy remains in charge. A permitted attention reaction also announces its bounded message through the existing screen-reader status region, including when the visual reaction is only a minor glance; a suppressed reaction remains silent.

The proposal cannot set a page location, selector, guidance target, help target, arbitrary data, or action. It cannot report success, failure, permission, task, expression, movement, or trigger navigation/page commands. Unknown, uncertain, malformed, stale, duplicate, over-rate, cross-session and post-Stop proposals are dropped. Stop, hidden-tab stop, session end, disconnect and consent withdrawal invalidate pending proposals. Camera consent and the visible indicator remain D-21's responsibility; screen sharing alone does not enable this first slice. No frames or derived visual data are retained. See D-30 in [decision register](../decisions/README.md).

**Every action path has every link.** `otto-mascot/gemini` has no action path: its proxy transport drops `action` messages, and its live transport declares no tools. The live transport has no server between the model and the browser, so it can't gain a tool that acts until a decision says what replaces the server's check.

Issue #6 called this chain "Otto's orchestrator". Q-04 asked whether it should become one component, and D-22 keeps it a chain. A new capability adds a link to the chain or extends an existing one. It never adds a path around it. How each planned capability fits:

| Capability | Who proposes | Which links decide | Anything the chain can't express? |
|---|---|---|---|
| Task awareness and voice moves (E1) | the model, via `start_guided_task` and `move_guided_task` | server (reported ids, fixed moves), browser (the same again), Otto (the task machine) | No. It shipped this way |
| Continuity (E2) | no one: a saved task resumes by a core rule | Otto (`resumeFrom`, D-20) | Across devices or apps, an identity is needed. That is Q-03, not a question of authority |
| Cross-application (E2) | the model, with a different allow-list per app | server and browser, against lists each app reports; the host routes to the app | No. D-23: what only shows or moves the visitor comes from lists each app reports. Commands stay registered by the deployment. A limit across apps needs Q-03 |
| Model-proposed reactions (not filed) | the model, via a tool with a `Literal` of reactions | server, browser, then Otto's own judgement, which may hold the reaction back | No. Adding the tool needs its own decision, since D-18 refused a celebrate tool |
| Multimodal input and environmental intelligence (E3, E5) | the visitor starts the input; frames are data | the visitor (D-21); any action they lead to still goes through links 1 to 5 | No |
| Spatial / AR (E6) | no new proposer | Otto, through the same robot state | No. The Android phone AR adapter (D-28) adds no tool or action, and its hit-test poses and anchors stay in the browser

Engineering agents (`.claude/agents/`) have no runtime authority and no architectural authority. They work inside the decisions in [decision register](../decisions/README.md), and a person reviews their pull requests, except that the owner has authorised an agent to review and squash-merge a PR it opened for them under the gate in [CLAUDE.md](../../CLAUDE.md#review-and-merge); decisions, answers to a `Q-xx` and edits to that gate stay with a person.

### Server-side tool policy (POL-01)

The policy gate is a check inside the existing D-22 server authority chain, not a runtime orchestrator or parallel action path. It evaluates reviewed registry risk and permission metadata for every schema-valid call. The permission vocabulary is closed; unknown permissions and unmet prerequisites fail closed.

## Runtime chain

1. The model requests a registered capability with structured arguments.
2. `ToolRegistry` resolves metadata, validates and normalizes arguments, then invokes the policy gateway.
3. `PermissionPolicy` evaluates the reviewed risk and required permissions and records bounded session audit metadata.
4. A checked implementation in `tools.py` runs, or the call is denied/fails with a structured result.
5. When a tool proposes a browser action, `sink.py` carries it to the browser; `toAssistantAction` validates the message again and the host application performs the action.

No prose, transcript, avatar state or model observation directly executes an action. The visitor retains control of consent and visitor-only actions (D-22).

## Boundaries and checks

- New tool registration belongs in `tool_registry.py`; permission/risk semantics belong in `policy.py`; concrete behaviour belongs in `tools.py`; browser action delivery belongs in `sink.py` and the host callback.
- Extension tools use the same registry and policy path; see [A8](extensions-and-tasks.md).
- Environmental proposal validation is a separate input adapter into the existing awareness vocabulary, not a second action route.
- The map's [tool call chain](../../map/processes/tool-call-chain.md), [action to page](../../map/processes/action-to-page.md) and effects index show implementation impact; the decision log and this specification remain authoritative.
