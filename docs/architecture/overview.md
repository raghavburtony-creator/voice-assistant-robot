> **Section:** A1 · **Scope:** The current Otto system and accepted target direction, including source-era and retired context where needed.
> **Responsibilities and boundaries:** Shows the browser/server/model chain and the role of each major area; component-level behaviour remains in specialist fragments.
> **Relationships and contracts:** Production voice, checked action and page-context paths.
> **Status:** Existing architecture text retained as the source record; target and historical sections are not claims of current implementation.
> **Decisions:** D-01–D-35 as applicable; see linked topics.
> **Implementation:** README, server/app/voice/, web/src/otto/, map/objects/ and map/processes/.
> **Tests:** server/tests/test_architecture.py; server/tests/test_integration_chain.py; web/src/otto/layers.test.ts.
> **Related:** A2–A10; UML 01–03; map/CONTEXT.md.
# A1 System overview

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
| Tool registry, policy gate and gateway | `tool_registry.py`, `policy.py`, `tools.py`, `sink.py` | The registry validates and normalizes tool calls; the policy gate applies per-call risk/permission checks and a bounded session audit; checked functions and browser approval remain authoritative | D-02, D-03, D-14, D-16, D-18, D-22, D-25 |
| Context | `context.ts` (`publishContext`, `useAssistantContext`), `bridge.py` and `session/page_context.py` | The page tells the model what it shows, under named keys, budgeted | D-17 |
| Memory | `memory_service.py`, `memory_consent.py`, `bridge.py` and `session/memory_panel.py` | The model may propose a bounded entry after an explicit visitor request; only the visitor's one-use panel confirmation reaches the identity-scoped store. Sensitive records are excluded from model context | D-17, D-22, D-26 |
| Awareness | `awareness/` | App events in, Otto's reactions out. Local: the model doesn't see these events | D-13 |
| Hand control | `gesture-control/`, `Otto.tsx`, `VoiceAssistant.tsx` | Visitor-started local camera, hand landmarks and filtered swipe-to-host-navigation intent; never enters the voice session | D-13, D-19, D-21, D-22, D-23, D-31 |
| Avatar events | `awareness/avatar.ts`, `avatar.py`, `bridge.py` (`avatar`) | A backend tells Otto's character how things are going (working, asking permission, success...). Presentation only: it becomes ordinary awareness events, never a second bus, and carries no authority | D-19, D-22 |
| Guidance | `guidance/` | The host says what to show, Otto decides how. Guided tasks follow observed progress | D-14, D-16 |
| Body | `robot/`, `movement/`, `mouth.ts`, `sound.ts` | The robot: decorative, reduced-motion aware, synthesised sound | D-06, D-07, D-10, D-11, D-12 |
| Packaging | `element/`, `react/`, `gemini/` | `<otto-mascot>` and its optional adapters | D-12, D-15 |

## Retired sign-language work (historical D-29)

The sign-language initiative (E4) was retired on 2026-11-27 and is no longer an active product capability or roadmap commitment. The provider-neutral adapter, panel flow, lab fake and personal BSL training workspace remain in the repository as historical prototype work; they are not a supported production recognizer and no further capture, training or integration is planned under the current roadmap.

D-29 is retained as historical safety guidance if this work is ever reconsidered: sign recognition must not reuse D-21's sparse still-frame feed; any future temporal capture would need separate visitor consent, visible status, a Stop lifecycle, bounded ephemeral processing, uncertainty handling and a text-only handoff. It must not create its own action path or event bus. Q-09 was dropped, not answered: no community-confirmed language, pilot task or dataset decision was made. See archived issues [#10](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/10), [#91](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/91), [#90](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/90), [#92](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/92) and [#123](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/123).

## Target: an embodied, accessible assistant that keeps track of the task

Otto is moving from a voice guide on one page to an assistant that knows what the visitor is trying to do, keeps track of it across reloads and interfaces, and later takes in more than voice and text. The capabilities are tracked as epics (see [plan.md](plan.md)). This table shows what each one reuses and what it may *not* rebuild.

| Capability | Builds on | Must not duplicate | Open questions |
|---|---|---|---|
| **Task-aware Otto**: the model knows which task is running, which step it is on, and what the app is busy with | Guided tasks (`guidance/task.ts`, D-16), awareness `task` handles (`awareness/events.ts`), the context channel (`publishContext`, D-17 budget), tools with checked ids (D-02) | A second task model, or a second way to send context. Task state stays in the guide; the model reads a summary of it | none (Q-02 answered by D-20) |
| **Task continuity**: a task survives a reload, then a new session, then another interface | The same task state, saved through storage.ts (already guarded): within a tab, as ids only (D-20); cross-session state uses the host-supplied opaque identity and bounded continuity record (D-26) | A general visitor-memory system, identity invented by the kit, or a second orchestration path | Q-03 answered by D-26; implementation is the E2 slice |
| **Cross-application**: Otto acts in more than one app | Reported-id allow-lists (the show_target pattern, D-14) for targets, tasks and destinations; commands registered by the deployment (D-23); continuity identity scoped by the host (D-26) | Free-form actions, URLs from the model, a command the page grants itself, or global identity shared between unrelated hosts | No. Q-03 is answered by D-26; implementation must keep host/app scope |
| **Multimodal input** (camera, screen) | The consent flow (`consent.ts`), the privacy rules of the page snapshot (D-17), the existing session (`send_realtime`) | A capture path that skips the visitor's press, keeps a frame, or opens a second channel (D-21) | none (Q-07 answered by D-21) |
| **Environmental intelligence** | Visitor-shared camera input; a narrow, checked proposal mapped to `attention` on the existing `createOttoEvents` path (D-30) | A second event bus; direct model/speech reactions; arbitrary actions or location targets | Q-10 answered by D-30; Q-07 answered by D-21 |
| **Spatial / AR presence** | The robot's state (`robot/robot.ts`, gestures, movement rules), which is already pure | A second robot model with its own states | none (Q-06 answered by D-28). Issue #12 names the target, Android phone WebXR with iOS deferred, and the code for the first slices has merged as a separate presentation adapter (`robot/usePhoneAR.ts`); real-device validation is still open (see [plan.md](plan.md#e6-spatial--ar-presence-android-phone-slices)) |

### Target: memory and durable work, on the web

Source briefs: JARVIS and AnyModelBot are read as *sources of mechanisms* only; the one ADK agent in `bridge.py` stays the only decision-maker. Mapped onto the modules that exist:

- **Policy.** Risk tiers live inside the existing `PolicyEngine`, not a second engine. Idea taken from JARVIS's `policy_engine.py`: fail closed for an unregistered tool, a pending approval bound to a hash of its arguments with a short expiry.
- **Memory.** `SQLiteMemoryService` already has remember/recall/update/forget/resurface; what is missing is the web owner identity decided in D-34 (an anonymous signed cookie; implementation pending), typed kinds, read tools for the model and a panel to see and forget. JARVIS's memory (a JSON keyword store) is weaker and is not adopted.
- **The durable layer (0.9).** A task store, an approval store and an outbox sit under the gateway as services: they keep and deliver state, and never decide what Otto does. Today the task engine is one per voice session and everything but memory and continuity is in memory, so a restart loses running work.

#### AnyModelBot reuse map

From reading [modelflare-ai/AnyModelBot](https://github.com/modelflare-ai/AnyModelBot) @ `06b05e2` (TypeScript; MIT). The brief's §18 table, corrected by the source:

| AnyModelBot area | Otto action | Otto home | Why |
|---|---|---|---|
| `agent/approvals.ts` (ApprovalCenter) | Adapt | `policy.py` (POL-03) | Durable rows, lifetime per context, allow-once, restart expiry, a fail-closed bridge |
| `tasks/` (runs, `run_inputs`, stages, slots) | Adapt | `tasks.py` (TASK-02, TASK-03) | Exactly-once resume after a restart and a first-class "needs you" state; Otto keeps its own states and checks |
| `core/outbox.ts`, `delivery/` | Adapt | `output.py` side, new store (OUT-01) | Stable ids, order, backoff; quiet hours, digests and chat quotas are channel concerns and are skipped |
| Context steward (`steward.ts`) | Adapt | bridge session lifecycle (CTX-01) | 80% / 95% lines and a bounded handoff note; Gemini Live's own compression is tried first |
| Memory (Markdown, About me) | Adapt ideas only | `memory_service.py` (MEM-03) | Locked user-written lines and a "never re-learn" list; its substring recall and post-turn automatic writes are not adopted (writes stay visitor-saved) |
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

**Status interpretation.** The original sections above intentionally retain their historical status wording and dates. They are context for the current design, not a fresh assertion that every item described there is present today. For current component status, use the focused fragments and the roadmap.

## Architecture navigation

- Browser and public kit boundaries: [A2](frontend.md)
- Server and dependency boundaries: [A3](backend.md)
- Live voice session: [A4](voice-session.md)
- Wire/result contracts: [A5](contracts.md)
- Checked tools and actions: [A6](tools-and-actions.md)
- Memory and privacy: [A7](memory-and-privacy.md)
- Long-running tasks and extensions: [A8](extensions-and-tasks.md)
- Tests and deployment: [A9](testing.md), [A10](deployment.md)
- Implementation impact: [system map](../../map/AGENTS.md)
