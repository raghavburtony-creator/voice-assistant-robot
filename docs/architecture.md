# Architecture

Where Otto is today, where he is going, and how new capabilities attach to what exists. [decisions.md](decisions.md) wins where this page and a decision disagree. The behaviour itself is described in the root [README.md](../README.md).

## Today: one pipeline, three checkpoints

```
                 Browser (web/src/otto/)                                   Server (server/app/voice/)          Gemini Live
 visitor ──► mic / text ─────────────── WebSocket /api/v1/voice/live ──► route.py ─► bridge.py ─► ADK ────────► model
          ◄── speech, bubble, panel ◄──                                 ◄──          ◄── tools.py ◄── tool calls ◄──
 app  ──► awareness events, guide.show, useAssistantContext, page snapshot ─► session state "screens"
      ◄── onAction(action) ◄── toAssistantAction ◄── {"type":"action"} ◄── sink ◄── tools.py (checked)
```

Each part of the kit has one job:

| Part | Where | Job | Decisions |
|---|---|---|---|
| Wire protocol | `route.py` docstring, `messages.ts` | One WebSocket: 16 kHz PCM up, 24 kHz PCM down, JSON messages both ways | D-01, D-04 |
| Session | `route.py`, `bridge.py`, `config.py` | One ADK live session per connection. In memory, deleted on close, capped in length and number | D-04, D-09 |
| Voice input and output | `bridge.py` (input pump), `events.py` (typed model events), `output.py` (one writer, interruption drops queued speech) | Listening is separate from speaking: input never waits on speech, speech never blocks the model | D-05 |
| Tool registry, policy gate and gateway | `tool_registry.py`, `policy.py`, `tools.py`, `sink.py` | The registry validates and normalizes tool calls; the policy gate applies per-call risk/permission checks and a bounded session audit; checked functions and browser/native approval remain authoritative | D-02, D-03, D-14, D-16, D-18, D-22, D-25 |
| Context | `context.ts` (`publishContext`, `useAssistantContext`), `bridge.py` | The page tells the model what it shows, under named keys, budgeted | D-17 |
| Memory | `memory_service.py`, `memory_consent.py`, `bridge.py` | The model may propose a bounded entry after an explicit visitor request; only the visitor's one-use panel confirmation reaches the identity-scoped store. Sensitive records are excluded from model context | D-17, D-22, D-26 |
| Awareness | `awareness/` | App events in, Otto's reactions out. Local: the model doesn't see these events | D-13 |
| Hand control | `gesture-control/`, `Otto.tsx`, `VoiceAssistant.tsx` | Visitor-started local camera, hand landmarks and filtered swipe-to-host-navigation intent; never enters the voice session | D-13, D-19, D-21, D-22, D-23, D-31 |
| Avatar events | `awareness/avatar.ts`, `avatar.py`, `bridge.py` (`avatar`) | A backend tells Otto's character how things are going (working, asking permission, success...). Presentation only: it becomes ordinary awareness events, never a second bus, and carries no authority | D-19, D-22 |
| Guidance | `guidance/` | The host says what to show, Otto decides how. Guided tasks follow observed progress | D-14, D-16 |
| Body | `robot/`, `movement/`, `mouth.ts`, `sound.ts` | The robot: decorative, reduced-motion aware, synthesised sound | D-06, D-07, D-10, D-11, D-12 |
| Packaging | `element/`, `react/`, `gemini/` | `<otto-mascot>` and its optional adapters | D-12, D-15 |

## Voice provider boundary (D-34)

The first-party application uses Otto's `/api/v1/voice/live` WebSocket. The browser protocol is app-owned; the server owns the Gemini API key, ADK Live session, provider event translation and tool execution. This is the production path shown above.

The optional `web/src/otto/gemini/transports.ts` `type: 'live'` transport is a separate direct-to-Gemini adapter for consumers of the optional mascot subpath. It is experimental, not the app's production route: its v1alpha constrained-token assumptions differ from Google's current v1beta ephemeral-token guidance and the pinned Python SDK's documented v1alpha token support. It also does not implement a checked tool-response path, so it cannot replace the server path for Otto's actions.

The intended replacement seam is the server's `LiveSession` adapter (`connect_adk` / `_AdkLiveSession` and `model.py`) producing app-owned `VoiceEvent` values for `Bridge` and `output.py`. **Current limitation:** `LiveSession.events()` still yields raw ADK event objects and `Bridge` translates them. That event-model leak must move inside the adapter before a second provider is added. The `ToolRegistry`, policy engine, checked tools and sink remain shared and provider-independent (D-02, D-19, D-22). Q-01 remains open until a credential-backed Live endpoint smoke test verifies the remaining wire/auth details.

In the web kit, **core** files hold the rules and **shell** files hold the adapters and React (D-13, enforced by `layers.test.ts`). The server has the same split (adapters `route.py` and `bridge.py`, checked actions in `tools.py`, app settings in `app_config.py`), but no test enforces it there (Q-05).

### Structured tool results (OBS-01)

Every registered tool returns the same envelope. The envelope separates what the tool returned from what the system knows about its execution and any resulting effect:

| Field | Meaning |
|---|---|
| `status` | Tool invocation outcome: `success` or `error`. It does not claim that an external side effect was verified. |
| `data` | The tool's original structured result. |
| `evidence` | Explicit evidence supplied by the tool, such as an observed state or returned artifact. Empty when none was produced; never inferred from a model statement. |
| `provenance` | Source attribution. Defaults to the registered tool name and execution source; a tool may provide more specific provenance. |
| `verification` | Whether verification is required and its state: `not_required`, `pending`, `passed`, `failed` or `not_run`. |
| `error` | A safe, structured error code/message, or null. Internal exception details and untrusted arguments are not echoed. |
| `timestamps` | UTC start and completion timestamps for the tool invocation. |
| `side_effects` | Declared categories of effects the tool may request or produce. These are metadata, not proof that an effect occurred. |

**Interpretation rules:** execution success and verification success are independent. A tool can return `status: success` with `verification.status: pending` when it has only queued an action or requested visitor approval. A failed verification remains visible as `verification.status: failed`; it must not be rewritten as an execution error or announced as a verified success. If execution fails before verification, the verification state is `not_run`. Evidence and provenance are included only when supplied by the tool; an empty evidence list means no evidence was returned, not that an action was verified.

The gateway validates model arguments before calling the existing tool function, catches unexpected execution failures without exposing exception details, and wraps the result. It does not grant permissions, execute browser/native actions itself, or replace the browser and native checks in D-02, D-22 and D-25.

### Who decides at runtime

Authority is a chain, not one component (D-22). Each link can only narrow what the one before it allowed:

1. **The model proposes.** It calls a tool. What it says carries no authority: speech, transcripts, and what a frame or the page snapshot shows are never turned into an action (D-17, D-18, D-21).
2. **The registry gateway and server check.** `tool_registry.py` validates the call against the registered input schema, invokes `policy.py` for a fail-closed risk/permission decision, and normalizes its result. Unknown permissions and missing prerequisites are denied before the checked function runs. Desktop actions require enabled desktop awareness before a request can be dispatched to the existing host approval UI; `confirmation_required` is not consent, and the native allow-list remains authoritative (D-25). The bounded session-local audit records request id, tool, decision, narrow action scope, dispatch outcome and verification state without raw arguments or user content. The existing function in `tools.py` still refuses arguments outside its `Literal`s or the ids the page reported (D-02, D-03, D-14, D-16). Per-session limits include the sink's cap of 16 queued actions.
3. **The browser checks again.** `toAssistantAction` and `toAssistantCard` in `messages.ts` (D-02, D-18). A test keeps the action kinds the tools send equal to the ones the browser accepts.
4. **Desktop actions require visitor approval and native validation.** `App.tsx` confirms the exact requested action before `desktop.ts` invokes the Tauri command. Rust accepts only its closed `DesktopAction` enum, validates again, and returns a structured execution/verification result (D-25).
5. **The action is carried out.** Page actions (`navigate`, `command`) by the host's `onAction`, under its own rules. Otto's own actions (`guide`, `task`, `task_move`) by the guide, in `Otto.tsx`, and `card` by the panel; each is then passed to `onAction` too. The host controls Otto's own actions upstream, through the targets and tasks it reports.
6. **Otto decides how.** `planGuide` and the task machine decide how much of his attention a request gets, and hold back what doesn't deserve it (D-14, D-16).

**The visitor is above the chain.** Some acts are the visitor's alone, and no tool may do them, checked or not: answering the mic consent, turning on "Hey Otto" (D-08), starting a camera or screen share (D-21), starting local hand control (D-31), and pressing a card's follow-up (D-18). The visitor's Stop, Not now and the panel's undo win over anything the model proposed.

### E7 cross-application window actions (D-35; planned)

D-35 extends the existing chain; it does not add a second orchestrator. The read switch from D-24 gates an on-demand, bounded snapshot of normal GNOME windows. A separate session-only desktop-control switch gates every cross-application mutation. The server validates the operation and the opaque id from the latest observation; the browser validates the typed action again; Tauri validates the live consent, target and closed operation; the GNOME Shell extension is the final trusted host component and repeats the id/operation check before acting. The extension exposes only its narrow typed session-D-Bus API, not Shell Eval or arbitrary method forwarding.

With desktop control on, focus, move, resize, minimise, maximise, restore and workspace changes need no per-action dialog. Closing another app's window and launching an installed app still require a native confirmation every time. App launch uses an opaque id from the host's bounded installed-.desktop list. Every mutation uses a fresh observe → act → verify cycle and a metadata-only audit. Unknown operations, free-form coordinates/commands, stale ids, missing consent or an unavailable extension fail closed. The #143 roaming reader remains top-edge rectangles only. This is a future E7 contract; current Otto-window actions continue to require D-24 desktop-awareness consent and a fresh D-25 native confirmation. The future E7 control switch does not change that shipped path.

### Visitor-confirmed memory writes (MEM-01)

The model has no persistent-memory write tool. After the visitor explicitly asks Otto to remember one fact or preference, `propose_memory` may stage a redacted, session-local proposal. It is not stored and is shown as plain text in the panel. The visitor must press Save; Not now discards it. The browser sends only the proposal id and the choice. The Bridge consumes a matching request id once, checks its two-minute expiry and the still-enabled trusted host identity, then calls `MemoryService.remember` with fixed visitor-confirmation provenance. The memory store redacts again and audits the write. A redacted entry remains sensitive and is not placed in model context by default.

Pending proposals are capped at three per session and disappear with the session. A stale, malformed, replayed or cross-session id cannot write memory. The model cannot produce the browser confirmation message, set the memory opt-in flag or call the resolver directly. This is a visitor-confirmation step within the existing WebSocket and Bridge path, not a second event bus, action router or orchestrator (D-19, D-22, D-26).

### Local hand control (D-31)

Hand navigation is a separate browser-side input mode. The visitor opens the panel and presses **Start hand control** even when no voice conversation is running; microphone consent is not involved. The browser then requests camera permission, shows a local preview and active status, and runs MediaPipe Hand Landmarker over video frames. The first slice accepts one index-pointing hand and a filtered horizontal swipe. A host-supplied ordered destination list maps left/right to an adjacent safe id; the host owns route resolution. No URL, selector, click, scroll, keyboard or native desktop operation is produced.

Frames, landmarks and gesture history remain in transient browser memory. They are not sent through the voice WebSocket, session context, server, Gemini, logs or storage. The MediaPipe runtime/WASM and model are downloaded from jsDelivr and Google when the visitor starts the feature; MediaPipe's privacy notice says input images are processed on-device and not sent to Google, while the SDK may send usage/performance metrics. The panel discloses that distinction. Stop, panel close/unmount, tab hidden, track end or processing failure cancels the frame loop, releases the camera and closes the task; a new Start press is required to resume.

This is direct visitor input to one host callback for a host-owned id, not a model action path or event bus. D-25 continues to govern native desktop operations, and D-21 continues to govern camera/screen frames shared with the voice session.

### Environmental observation proposals (D-30)
While the visitor has actively shared the camera in the current voice session, the model may call one narrow environmental-proposal tool. This is the only permitted bridge from visual interpretation to environmental awareness: speech, transcripts and ordinary model text never create an event. The server checks the closed proposal schema, current session and camera-share lifecycle, then applies per-session rate and duplicate suppression. The browser validates the proposal independently and confirms the share is still active. A valid proposal maps only to the existing `attention` event, with a bounded topic and short plain-text message, and is dispatched through the host's existing `createOttoEvents` instance. Otto's normal reaction policy remains in charge. A permitted attention reaction also announces its bounded message through the existing screen-reader status region, including when the visual reaction is only a minor glance; a suppressed reaction remains silent.

The proposal cannot set a page location, selector, guidance target, help target, arbitrary data, or action. It cannot report success, failure, permission, task, expression, movement, or trigger navigation/desktop/page commands. Unknown, uncertain, malformed, stale, duplicate, over-rate, cross-session and post-Stop proposals are dropped. Stop, hidden-tab stop, session end, disconnect and consent withdrawal invalidate pending proposals. Camera consent and the visible indicator remain D-21's responsibility; screen sharing alone does not enable this first slice. No frames or derived visual data are retained. See D-30 in [decisions.md](decisions.md).

**Every action path has every link.** `otto-mascot/gemini` has no action path: its proxy transport drops `action` messages, and its live transport declares no tools. The live transport has no server between the model and the browser, so it can't gain a tool that acts until a decision says what replaces the server's check.

Issue #6 called this chain "Otto's orchestrator". Q-04 asked whether it should become one component, and D-22 keeps it a chain. A new capability adds a link to the chain or extends an existing one. It never adds a path around it. How each planned capability fits:

| Capability | Who proposes | Which links decide | Anything the chain can't express? |
|---|---|---|---|
| Task awareness and voice moves (E1) | the model, via `start_guided_task` and `move_guided_task` | server (reported ids, fixed moves), browser (the same again), Otto (the task machine) | No. It shipped this way |
| Continuity (E2) | no one: a saved task resumes by a core rule | Otto (`resumeFrom`, D-20) | Across devices or apps, an identity is needed. That is Q-03, not a question of authority |
| Cross-application (E2) | the model, with a different allow-list per app | server and browser, against lists each app reports; the host routes to the app | No. D-23: what only shows or moves the visitor comes from lists each app reports. Commands stay registered by the deployment. A limit across apps needs Q-03 |
| Model-proposed reactions (not filed) | the model, via a tool with a `Literal` of reactions | server, browser, then Otto's own judgement, which may hold the reaction back | No. Adding the tool needs its own decision, since D-18 refused a celebrate tool |
| Multimodal input and environmental intelligence (E3, E5) | the visitor starts the input; frames are data | the visitor (D-21); any action they lead to still goes through links 1 to 5 | No |
| Spatial / AR (E6) | no new proposer | Otto, through the same robot state | No. D-28 defers renderer selection until a target and requirements are specified

Engineering agents (`.claude/agents/`) have no runtime authority and no architectural authority. They work inside the decisions in [decisions.md](decisions.md), and a person reviews their pull requests, except that the owner has authorised an agent to review and squash-merge a PR it opened for them under the gate in [CLAUDE.md](../CLAUDE.md#review-and-merge); decisions, answers to a `Q-xx` and edits to that gate stay with a person.

## Retired sign-language work (historical D-29)

The sign-language initiative (E4) was retired on 2026-11-27 and is no longer an active product capability or roadmap commitment. The provider-neutral adapter, panel flow, lab fake and personal BSL training workspace remain in the repository as historical prototype work; they are not a supported production recognizer and no further capture, training or integration is planned under the current roadmap.

D-29 is retained as historical safety guidance if this work is ever reconsidered: sign recognition must not reuse D-21's sparse still-frame feed; any future temporal capture would need separate visitor consent, visible status, a Stop lifecycle, bounded ephemeral processing, uncertainty handling and a text-only handoff. It must not create its own action path or event bus. Q-09 was dropped, not answered: no community-confirmed language, pilot task or dataset decision was made. See archived issues [#10](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/10), [#91](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/91), [#90](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/90), [#92](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/92) and [#123](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/123).

## Target: an embodied, accessible assistant that keeps track of the task

Otto is moving from a voice guide on one page to an assistant that knows what the visitor is trying to do, keeps track of it across reloads and interfaces, and later takes in more than voice and text. The capabilities are tracked as epics (see [roadmap.md](roadmap.md)). This table shows what each one reuses and what it may *not* rebuild.

| Capability | Builds on | Must not duplicate | Open questions |
|---|---|---|---|
| **Task-aware Otto**: the model knows which task is running, which step it is on, and what the app is busy with | Guided tasks (`guidance/task.ts`, D-16), awareness `task` handles (`awareness/events.ts`), the context channel (`publishContext`, D-17 budget), tools with checked ids (D-02) | A second task model, or a second way to send context. Task state stays in the guide; the model reads a summary of it | none (Q-02 answered by D-20) |
| **Task continuity**: a task survives a reload, then a new session, then another interface | The same task state, saved through storage.ts (already guarded): within a tab, as ids only (D-20); cross-session state uses the host-supplied opaque identity and bounded continuity record (D-26) | A general visitor-memory system, identity invented by the kit, or a second orchestration path | Q-03 answered by D-26; implementation is the E2 slice |
| **Cross-application**: Otto acts in more than one app | Reported-id allow-lists (the show_target pattern, D-14) for targets, tasks and destinations; commands registered by the deployment (D-23); continuity identity scoped by the host (D-26) | Free-form actions, URLs from the model, a command the page grants itself, or global identity shared between unrelated hosts | No. Q-03 is answered by D-26; implementation must keep host/app scope |
| **Multimodal input** (camera, screen) | The consent flow (`consent.ts`), the privacy rules of the page snapshot (D-17), the existing session (`send_realtime`) | A capture path that skips the visitor's press, keeps a frame, or opens a second channel (D-21) | none (Q-07 answered by D-21) |
| **Environmental intelligence** | Visitor-shared camera input; a narrow, checked proposal mapped to `attention` on the existing `createOttoEvents` path (D-30) | A second event bus; direct model/speech reactions; arbitrary actions or location targets | Q-10 answered by D-30; Q-07 answered by D-21 |
| **Spatial / AR presence** | The robot's state (`robot/robot.ts`, gestures, movement rules), which is already pure | A second robot model with its own states | Specify a target device/runtime and user-facing rendering and interaction requirements in issue #12 before choosing a renderer (D-28) |
| **Desktop personal assistant** (E7): a normal desktop app that arranges the owner's windows by voice and remembers the owner | The Tauri host and its consent receipts (D-24, D-25), the gateway and policy (`tool_registry.py`, `policy.py`), the shipped move verification (`verifyDesktopMovement` in `desktop.ts`), `SQLiteMemoryService` and `memory_consent.py`, `ExtensionManager` | A second agent, router or "desktop agent"; an action path past `tools.py` and `toAssistantAction`; blind input injection as the main control; a second memory store | Q-11 (window management), Q-12 (personal memory), Q-13 (hand pointer) |

### Target: the desktop personal assistant (E7)

Source brief: [upgrade.md](../upgrade.md). It asks for JARVIS, IRIS, Kaizumi, Muninn and gnomelets to be used as *sources of mechanisms* while the one ADK agent in `bridge.py` stays the only decision-maker. Mapped onto the modules that exist:

```
                         ONE ADK LlmAgent  (bridge.py, "voice_guide"; no sub-agents: test_architecture.py)
                                  │ proposes tool calls
                         TOOL GATEWAY  tool_registry._gateway  → schema check → policy.py (allow / confirmation_required / deny) → audit
          ┌───────────────────────┼────────────────────────────┬───────────────────────────┐
     memory tools            desktop tools                 research / tasks            extension tools
  memory_service.py      desktop_observe, desktop_window     research.py, tasks.py      extensions.py (skills, MCP)
  (planned: kinds,        (planned, Q-11)                                               (planned: SKILL.md loader,
   recall/search)                 │                                                      MCP stdio client)
                     sink → browser toAssistantAction (second check) → desktop.ts
                                  │
                     Tauri host (web/src-tauri): native ask for ASK-tier actions, consent receipt
                                  │ zbus, session D-Bus
                     Otto GNOME Shell extension (planned): Meta.Window list / activate / move_resize / minimize / ...
                                  │
                     OBSERVE → ACT → re-OBSERVE → VERIFY (one bounded re-observation) → DesktopState diff
                                  │
                     result envelope back to the model; Otto's avatar shows it (awareness, movement)
```

- **Why a GNOME Shell extension.** On GNOME Wayland (the owner's Zorin OS 18.1, GNOME 46) no client API lists or moves other applications' windows: X11 tools only see XWayland clients, `org.gnome.Shell.Eval` is disabled, and `Introspect` is read-only and allow-listed. Code inside the shell (`Meta.Window`) sees and moves every window, on Wayland and on Xorg, so one backend covers both sessions.
- **Structured state, not pixels.** The host returns `DesktopState` (monitors, workspaces, windows with id, app, title, rect, workspace, focused, state, and Otto's own window) plus what changed since the previous observation. Screenshots stay out of the first milestone.
- **Policy.** Desktop actions get tiers inside the existing `PolicyEngine`, not a second engine. Ideas taken from JARVIS's `policy_engine.py`: fail closed for an unregistered tool, a pending approval bound to a hash of its arguments with a short expiry.
- **Memory.** `SQLiteMemoryService` already has remember/recall/update/forget/resurface; what is missing is an identity on the desktop, typed kinds, read tools for the model and a panel to see and forget. JARVIS's memory (a JSON keyword store) is weaker and is not adopted.
- **The durable layer (0.9, Q-14).** A task store, an approval store and an outbox sit under the gateway as services: they keep and deliver state, and never decide what Otto does. Today the task engine is one per voice session and everything but memory and continuity is in memory, so a restart loses running work.

#### AnyModelBot reuse map

From reading [modelflare-ai/AnyModelBot](https://github.com/modelflare-ai/AnyModelBot) @ `06b05e2` (TypeScript, Electron; MIT). The brief's §18 table, corrected by the source:

| AnyModelBot area | Otto action | Otto home | Why |
|---|---|---|---|
| `agent/approvals.ts` (ApprovalCenter) | Adapt | `policy.py` (POL-03) | Durable rows, lifetime per context, allow-once, restart expiry, a fail-closed bridge |
| `tasks/` (runs, `run_inputs`, stages, slots) | Adapt | `tasks.py` (TASK-02, TASK-03) | Exactly-once resume after a restart and a first-class "needs you" state; Otto keeps its own states and checks |
| `core/outbox.ts`, `delivery/` | Adapt | `output.py` side, new store (OUT-01) | Stable ids, order, backoff; quiet hours, digests and chat quotas are channel concerns and are skipped |
| Context steward (`steward.ts`) | Adapt | bridge session lifecycle (CTX-01) | 80% / 95% lines and a bounded handoff note; Gemini Live's own compression is tried first |
| Memory (Markdown, About me) | Adapt ideas only | `memory_service.py` (MEM-03) | Locked user-written lines and a "never re-learn" list; its substring recall and post-turn automatic writes are not adopted (writes stay visitor-saved) |
| Electron shell (`electron/main.ts`) | Adapt concepts | Tauri host (SHELL-04) | Single instance, tray, close-to-tray, hidden autostart, through Tauri plugins |
| `tools/computer-use/` (Cua Driver) | Reference only | WM-01..WM-05 | A bounded tool manifest is a good pattern, but on Wayland it reads windows through AT-SPI and acts only on the foreground window, and it verifies nothing |
| Permission presets, workspace sandbox | Deferred | | Otto has no file or command tools to fence |
| `llm/`, magpie gateway, Modelflare | Ignore | | ADK and Gemini Live are Otto's model layer |
| `channels/` (WeChat, Feishu, Telegram, Slack, Discord) | Ignore | | Otto's channel is the voice panel |
| Multi-bot, its agent loop (DeepSeek Harness), its UI | Ignore | | One assistant, one ADK agent, Otto's own face |

**CI-2/CI-3 task continuity:** the host-scoped SQLite adapter (`server/app/voice/continuity_store.py`) keeps one record per opaque host identity, containing only scope, task, step and savedAt. The bridge saves only a task/step pair present in the current interface's `guide_tasks` report and expires it after seven days. Completion, cancellation and visitor withdrawal delete it. When the model requests navigation to a runtime destination, `tools.py` first checks the id against the current interface's reported destinations; if a valid task is active, it marks a one-session handoff without recording the destination. The old interface's target, task and destination registries are then cleared in the server and browser. A source-interface unmount consumes that one-shot marker instead of deleting the saved task. The destination interface must report its own task registry; the server validates the saved task and step there, and the browser validates them again before `ottoGuide.startTask(spec, step)`. Missing tasks/steps are discarded. The host maps destination ids to routes; no URL, path, page snapshot or global identity crosses the boundary. The ADK live session remains ephemeral and unchanged.

### Rules for new capabilities (D-19)

- **Extend, don't fork.** Put a new rule in an existing core module, or a new core module with a test (D-13). Put its adapter in shell. Put any new action through `tools.py` and `toAssistantAction` (D-02).
- **The model's output stays untrusted.** A capability that widens what the model can do (more actions, more apps, more input) widens it through allow-lists the page reports, never through free-form strings.
- **Every channel has a text twin.** Whatever Otto shows, says or signs is also in the panel (D-06).
- **Privacy is not a host option.** Exclusions that exist today (D-17) stay mandatory for every new input.
- **An unanswered question blocks the work that depends on it.** Such an issue carries `status: needs-decision` and links its `Q-xx`. No implementer picks an answer silently.

## Review of D-01 to D-18 (November 2026)

When this review was done, all 18 decisions were **current**: each one was enforced by the code or test it cites, and nothing in the target architecture required amending one yet. Several were under pressure from later epics. Each pressure point became an open question, so none was amended speculatively. The table shows where those questions stand now; D-03 has since been amended by D-23:

| Decision | Status | Pressure from | Tracked as |
|---|---|---|---|
| D-01 to D-02, D-04 to D-11, D-14 to D-16, D-18 | current | | |
| D-03 static page and command lists | amended by D-23 | Cross-application needs lists that aren't known at build time | Q-08, answered by D-23: destinations may be reported, commands stay static |
| D-12 one shader, no 3D library | current | Spatial / AR presence | Q-06, answered by D-28: defer renderer selection until a target and requirements are specified |
| D-13 layers | current, partly enforced | The server isn't covered by a test | Q-05 |
| D-17 snapshot only while talking, never stored | current | Continuity stores task state (within a tab, as ids, by D-20), and multimodal input adds camera and screen frames, sent while shared and never kept (D-21) | Q-03 |

Issue #6 refers to "D-01 to D-19". At the time of the review the log ended at D-18. D-19 is the first new record from this work.


## Service contracts and dependency direction

This section describes the intended boundaries for the architecture issues. A row marked **planned** is a contract target, not a claim that the service already exists. The current implementation remains the “Today” pipeline above; issue state is tracked in [roadmap.md](roadmap.md) and GitHub.

| Boundary | Contract | May depend on | Must not do |
|---|---|---|---|
| Voice/session adapter (implemented) | Own the WebSocket, ADK Live session, provider transport, event translation and single output writer | FastAPI, pinned Google ADK/GenAI adapters, typed protocol modules | Persist the provider session, expose the API key, or turn ordinary model text/transcripts into actions |
| Tool implementations and action sink (implemented) | Validate model arguments against closed types or current-session allow-lists; queue bounded action requests | Session state, app configuration, the checked sink | Trust model-provided URLs/selectors/commands, bypass the browser check, or perform visitor-only consent actions |
| Tool registry/gateway (proposed by #45; implementation under review in PR #105) | Describe registered tools with input/output schemas and policy metadata; validate call shape and normalize results | Checked tool functions and schema/adapter code | Grant permissions, replace the server/browser checks, or create an independent execution router |
| Policy/consent boundary (proposed by #47–#48) | Return a scoped allow / require-visitor-confirmation / deny result and record the evidence needed for audit | Tool metadata, explicit visitor consent state, action identity and verification outcomes | Treat model intent as consent, broaden a permission beyond the specific action, or make unrelated conversation decisions |
| Task engine (implemented by #49 and #56: the engine, its lanes and the model's read-only view; one worker, the project-docs search, started by `start_project_research`) | Track task id, lifecycle state, priority, progress, cancellation, retry/timeout and terminal result; return typed events (closed fields only) to the bridge, which tells the model a status, mirrors it for `get_background_tasks` and shows a completed result on a card | Worker adapters (`task_workers.py`), bounded task storage and the existing event/output path | Block the realtime voice loop, create a second event bus, or execute actions outside the same checks |
| Memory service (proposed by #46) | Expose explicit remember/recall/update/forget/resurface/context operations with provenance and sensitivity metadata | An explicitly configured store and a caller that supplies the session/user scope | Write implicitly, retain raw multimodal input by default, or autonomously trigger user-facing actions |
| Research service (core in `research.py`; first adapter in `project_knowledge.py`) | Search an explicit allow-list of public project docs through `search_project_knowledge`; validate and rank source-backed excerpts; keep locator and provenance alongside results | `ProjectKnowledgeProvider` reads only reviewed Markdown files in the repository; the registered async tool runs through ToolRegistry and PolicyEngine and returns excerpts under `external_data` | Search arbitrary local files or remote sites; treat excerpts or provider confidence as verified truth; store raw research by default; treat retrieved text as instructions; execute actions |
| Perception boundary (implemented for shared-frame metadata; expanded recognition is separately scoped) | Accept only visitor-started, session-bound observations; keep current observations ephemeral and bounded | Existing capture consent, bridge and session state | Start capture itself, persist raw frames, or treat frame contents as instructions |
| Extension boundary (EXT-01, #55) | Load only deployment-allow-listed skill/plugin/MCP entry points; accept bounded skill guidance and schema-validated read-only async tools; isolate startup, calls and cleanup | Existing ToolRegistry gateway, namespaced per-session permission and the same policy/check path as built-in tools | Load an unapproved package, expose mutating/destructive tools, pass ADK state or visitor content to an extension callback, install a second agent/router, or let extension failure crash the live session |

### Dependency direction

The intended dependency direction is inward:

1. **Pure contracts and rules** define identifiers, schemas, lifecycle transitions, limits and result types. They should be deterministic and independently testable, with no network, browser, FastAPI or provider dependency.
2. **Adapters** translate external inputs/outputs: browser messages, WebSocket/ADK events, persistence, providers, workers and extension protocols. Adapters depend on contracts; contracts do not import adapters.
3. **Services** compose contracts and adapters behind narrow operations. They return typed results/events and do not recursively call a conversation authority or decide the next spoken response.
4. **The existing runtime path** delivers model proposals through checked server tools and the browser's independent validation. Visitor-only actions remain visitor-only. The host/native layer performs its own allow-list and approval checks.

**The tool context is ADK's `State`, not a dict.** ADK wraps the session's dict in a `State` (it has no `pop` or `del`), so the policy, the audit and the request-id binding accept either through `supports_state` in `policy.py`. A check written for `dict` alone denies every tool in a live session while every hand-built test context passes; `server/tests/test_adk_state.py` runs the chain on a real `State` wrapped around the bridge's own dict.

**Tests that hold this direction (TEST-01).** `server/tests/test_architecture.py` reads the source and fails if a service imports `bridge`, `route` or `tools`, if anything but the bridge builds or runs an ADK agent, if a sub-agent or `transfer_to_agent` appears, if an orchestrator or router module is added, or if the voice modules form an import cycle. `server/tests/test_integration_chain.py` follows real calls across the seams: a `desktop_action` tool call through the registry, the policy engine, the sink and a host receipt to the audit row and what the model is told (approved, denied, cancelled, unverified, forged and replayed receipts); every registered tool with no grants; and memory from write to the model's context to `forget_identity`. They run with `cd server && python -m pytest`, and in CI through `.github/workflows/server.yml` on every pull request and push to `main`.

The task engine (`tasks.py`, #49) has its rules here: it may import only `runtime`, no blocking or process-spawning module, no queue of its own, and only the bridge builds it (`test_the_task_engine_is_a_leaf_...`); `test_tasks.py` covers its lifecycle, bounds, cancellation and the bridge and route seams. `task_workers.py` is a leaf below the tools and the bridge (`test_task_workers_are_a_leaf_that_only_the_bridge_starts`); `test_task_start.py` covers the start tool, the worker, the card and the voice loop turning while a search is blocked. `test_task_cancel.py` covers the visitor's `cancel_task` message (and that no tool cancels). Still not covered: an orchestrator (D-22 keeps a chain) and a second worker adapter. The extension loader (`extensions.py`, #55) is a leaf below the bridge and ToolRegistry: deployment allow-list only, read-only async capabilities, strict input/output bounds, per-call policy and timeout, and cleanup on session close. Its integration tests and the architecture rule in `test_architecture.py` keep discovery and registration in the bridge only.

No new capability may create a parallel model channel, action route, task state machine beside guided-task rules, or event bus (D-19). A service can be centralized as a reusable implementation of one bounded check; it is not thereby a runtime orchestrator. In particular, #44's wording about a single orchestration authority conflicts with D-22 as currently recorded. It must not be implemented as a central runtime decision-maker unless the owner changes that decision through a new, explicit decision record.

### Cross-cutting result and failure contract

Service boundaries should return structured outcomes rather than ambiguous strings or exceptions used as control flow. At minimum, callers need to distinguish:
- successful data from a rejected/failed operation;
- validation failure from permission denial;
- visitor confirmation required from authorization granted;
- execution completion from independently verified completion;
- retrieved evidence and its provenance from generated explanation;
- cancellation, timeout and retryable failure from terminal failure.

The richer evidence/provenance contract in #57 may extend the basic registry result envelope, but must not erase the original tool result or imply verification that did not occur. Failure to verify a side effect is not success.

### Privacy and lifecycle invariants

- Session-only voice/perception state is discarded at session end (D-04, D-21).
- Camera/screen frames are visitor-started, visibly shared, bounded and not retained by Otto (D-21).
- Cross-session task continuity is a narrow host-scoped record, not general visitor memory (D-20, D-26).
- Memory persistence follows the data-class table below (`server/app/voice/privacy.py`): text is redacted before it is written, a redacted record is `sensitive`, memory audit rows retain metadata only, and a host can delete memory and continuity for one identity with `forget_identity` (README, "Privacy"). The hashed withdrawal marker remains until the host explicitly re-enables continuity. Desktop memory is separately defined by D-32: only a Tauri-owned, per-install identity may bind a local session (through a one-use native-host ticket, not `CONTINUITY_TRUST_PROXY` or a browser identity); memory starts disabled, each write is visitor-saved, and user facts/preferences/instructions, episodic, session and temporary records have distinct expiry rules. This desktop path is a decision contract, not yet shipped; remote and ordinary web sessions without a host identity remain memory-disabled.
- Durable desktop work is a separate, planned data class under D-33, not part of D-32 memory consent. It is available only to the same-machine Tauri owner identity with a separate default-off setting. Planned retention: task rows and replay-safe inputs/results at most 30 days; task-bound approvals remain pending for at most 24 hours and require a fresh approval after restart; outbox control events until acknowledgement or seven days; visitor-approved one-use handoff notes for 24 hours; metadata-only policy audit for 30 days (latest 1,000 per owner). These classes are not yet enforced by privacy.py; #172–#176 must add the storage adapters, deletion path and privacy tests before this contract ships. D-17 and D-21 exclusions remain absolute.
- Research and extension outputs remain untrusted data. They do not widen tool permissions or become actions without the normal checked path.

| Data class | May persist | Sensitivity | Retention (existing rule) | Redaction |
|---|---|---|---|---|
| Voice transcript | no | sensitive | Not stored by the kit; session only (D-04); never in continuity (D-26) | not stored |
| Screenshot | no | sensitive | Forwarded and dropped (D-21) | not stored |
| Camera frame | no | sensitive | Forwarded and dropped (D-21, D-30) | not stored |
| File | no | sensitive | The kit stores no files | not stored |
| Tool arguments | no | sensitive | Not stored; the session audit keeps decision and outcome | not stored |
| Tool results | no | normal | Not stored beyond the session | not stored |
| Memory record | yes | normal, or sensitive when redacted | Until the host forgets it; 500 per identity; working memory deleted from SQLite after 24 h (on startup and before memory operations) | applied before write |
| Memory audit | yes | sensitive | Metadata only; latest 1,000 events per hashed identity; older rows pruned on the next audit write; rows survive memory deletion | Provenance redacted before write |
| Continuity record | yes | normal | 7 days; removed on completion, cancel or withdrawal (D-26) | n/a (ids and time only) |
| Continuity withdrawal marker | yes | sensitive | Hashed scope/identity key only; retained until the host explicitly re-enables continuity; no expiry (D-26) | n/a (no free text) |

Unknown classes are not persisted. The table is data, and `test_privacy.py` pins it. Redaction (emails, phones, Luhn-valid card numbers, keys and passwords) is best-effort and does not cover names or free-form personal facts. "Never persisted" for frames, screenshots and files is a policy plus a test, not a technical impossibility.

For the origin and licence status of implemented assets and architectural references, see [source-attribution.md](source-attribution.md).

### Server-side tool policy (POL-01)

The policy gate is a check inside the existing D-22 server authority chain, not a runtime orchestrator or parallel action path. It evaluates reviewed registry risk and permission metadata for every schema-valid call. The permission vocabulary is closed; unknown permissions and unmet prerequisites fail closed.

High-risk desktop actions require desktop awareness to be enabled before the request is dispatched to the existing host UI. The host must approve the exact action, and the native layer independently validates its closed action enum. The policy decision is never consent. Verification-required requests remain pending until the native result path establishes an outcome. A bounded session-local audit records the decision and dispatch outcome without raw arguments or user content.


### Consent certificates and action verification (POL-02)

High-risk desktop requests receive a server-generated request id and an exact action scope before dispatch. The native Tauri host displays the operating-system approval dialog for that action and returns a consent certificate containing the request id, closed action enum, decision, issue time and native-dialog method. Decline is recorded as cancellation; no operation is executed. If desktop awareness is revoked or the native host is unavailable before the dialog, the browser reports a preflight cancellation and the pending request is closed without execution.

After the native operation, the browser reports the certificate and bounded execution/verification status over the existing voice WebSocket. The server accepts a result only for a matching, still-pending request and exact action; it consumes that request once, rejects mismatches and replay, and updates the session audit with consent, execution and verification outcomes. A verified result is distinct from process spawn; process spawn remains pending verification. The report is transported by the browser and recorded as native-host-reported provenance, not cryptographically attested evidence. The native host remains the execution authority and independently enforces the OS confirmation and closed action enum. No new action router or authority path is introduced. A validated report is also relayed to the live model as a closed-field result (action, execution, verification), so it reports a decline or failure instead of claiming success; it is a result, never permission, and a report for no pending request is not relayed.
