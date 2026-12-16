# Plan (roadmap)

Otto's product epics, how they depend on each other, and what is filed for the first one. The GitHub issues are the source of truth for scope and progress. This page is the map. How each capability attaches to the existing code is in [overview.md](overview.md#target-an-embodied-accessible-assistant-that-keeps-track-of-the-task).

## Epics

| Epic | Outcome | Blocked by | Milestones |
|---|---|---|---|
| **E1 Task-aware Otto** ([#7](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/7)) | The model knows which guided task is running, which step it is on and what the app is busy with. Later, a task survives a reload. | none (the reload slice follows D-20) | 0.2, 0.3 |
| **E2 Continuity across interfaces** ([#8](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/8)) | A task started in one session, device or app can be picked up in another. | E1; Q-03 (Q-04 answered by D-22, Q-08 by D-23) | not scheduled |
| **E3 Multimodal input** ([#9](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/9)) | Otto can take camera or screen input, with consent and a visible indicator. | none (Q-07 answered by D-21) | not scheduled |
| **E5 Environmental intelligence** ([#11](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/11)) | Otto reacts to what is around the visitor, through the existing awareness vocabulary. | E3 (Q-07 answered by D-21); Q-10 answered by D-30 | not scheduled |
| **E6 Spatial / AR presence** ([#12](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/12)) | Otto appears in phone AR, using the same robot state. Target named in #12: Android phones with WebXR `immersive-ar` (ARCore); iPhone/iOS deferred and keeps the 2D experience. | none for the code slices (Q-06 answered by D-28); closing the slices needs real-device validation | no milestone; slices AR-01 to AR-06 below |
| **Memory and durable work** | Otto remembers what a web visitor asks it to, keeps long work across a restart, and gains tools through skills and MCP. Source mechanisms are recorded in [source attribution register](../source-attribution.md). | Q-12, Q-14, Q-15 answered by D-34 and D-35 | 0.6, 0.7, 0.9 |

```
E1 Task-aware ──► E2 Continuity across interfaces
E3 Multimodal ──► E5 Environmental intelligence (D-30)
E6 Spatial / AR (independent; Android phone WebXR target named in #12): AR-01 to AR-05 code merged; AR-06 open
Memory and durable work: 0.6 personal memory (D-34) ──► 0.9 durable tasks, approvals and delivery
                         0.7 extensions and MCP (independent)
```

Each later epic gets its tasks once its blocking questions are answered. Sign-language support (E4) was retired on 2026-11-27 and is no longer an active roadmap capability; see the archive note below. For E6, Q-06 is answered by D-28, and issue #12 now names the target and user-facing requirements; the slices are listed below.

## E1 Task-aware Otto: the first slices

What exists already: guided tasks with observed progress (D-16), awareness `task` handles for long operations, and a context channel the model reads through `get_screen_context` (D-17). What's missing: the model sees which tasks are *offered* (`guide_tasks`), but not which one is *running*, how far along it is, or what the app is busy with. So "where was I?" or "is my upload done?" gets a guess.

### 0.2 Task-aware Otto, in page

| Issue | Labels | Blocked by | Decisions |
|---|---|---|---|
| **TA-1** ([#13](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/13)) Tell the model which guided task is running and which step it is on | feature, p1, intermediate, kit + server | none | D-16, D-17, D-19 |
| **TA-2** ([#14](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/14)) Tell the model what the app is busy with (open awareness `task` handles and how they ended) | feature, p2, intermediate, kit + server | none | D-13, D-17, D-19 |
| **TA-3** ([#15](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/15)) Let the voice stop the running task, or move it back or on a step | feature, p2, advanced, kit + server | TA-1 | D-02, D-16 |

### 0.3 Task continuity

| Issue | Labels | Blocked by | Decisions |
|---|---|---|---|
| **TA-4** ([#16](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/16)) Investigate Q-02: where task state lives, and for how long | question, p2, advanced | none | D-17, Q-02 |

Resuming a task after a reload is filed now that TA-4 has answered Q-02 with D-20: within a tab, as ids only.

Milestones are set on GitHub once `.github/workflows/sync-labels.yml` has created them. Until then each issue names its milestone in its first line.

## E2 Continuity across interfaces: first slices

Q-03 is answered by D-26. The implementation starts with a narrow cross-session task-resume path rather than general visitor memory.

| Slice | Outcome | Blocked by | Decisions |
|---|---|---|---|
| **CI-1** | A host can supply an opaque continuity identity without exposing it to the browser/model, and continuity is explicitly opt-in | none | D-01, D-19, D-26 |
| **CI-2** | The active guided task can be persisted and resumed in a later session/device using only `{scope, task, step, savedAt}`, with 7-day expiry and deletion on completion/cancel/withdrawal | CI-1 | D-20, D-26 |
| **CI-3** | A task can resume across supported app interfaces while runtime destinations remain host-mapped ids; no URL or global identity crosses the boundary | CI-2, #63 | D-23, D-26 |


## Retired work: sign-language support (E4)

E4 and its unresolved product question Q-09 were retired on 2026-11-27 after the project focus shifted to hand-gesture navigation, which itself moved to a separate repository under D-43. No language-specific recognizer, dataset expansion or sign-language release is planned. The dormant implementation was subsequently removed by D-41; completed issue records and D-29 safety history remain archived.

- [E4 epic #10](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/10) and [Q-09 #91](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/91) are closed as not planned; Q-09 is marked dropped in [../decisions/README.md](../decisions/README.md).
- Completed records remain for reference: [SIG-01 #90](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/90), [SIG-02 #92](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/92) and [SIG-03 #123](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/123).
- D-29 remains historical safety guidance; the dormant source implementation was removed by D-41. Any future revival needs a new roadmap issue and renewed privacy, rights and community review.

## E5 Environmental intelligence: first slice

D-30 answers Q-10. Environmental observations may propose only a bounded `attention` event while the visitor's camera share is active in the current voice session. The server and browser validate the proposal; accepted events reuse `createOttoEvents` and Otto's existing reaction policy. No speech-triggered events, ambient capture, new event bus or direct action path.

| Slice | Outcome | Blocked by | Decisions |
|---|---|---|---|
| **ENV-01** ([#98](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/98)) | Add a provider-neutral, typed environmental proposal contract and deterministic adapter; validate session/camera lifecycle generations, allow-listed topics, rate and duplicates on server and browser; map accepted proposals to the existing `attention` event | none | D-02, D-18, D-19, D-21, D-22, D-30 |

## E6 Spatial / AR presence: Android phone slices

Issue [#12](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/12) names the target: Android phones whose browser reports WebXR `immersive-ar` support (ARCore), with iPhone/iOS deferred to the normal 2D experience. Per D-28, the work is a separate presentation adapter (`web/src/otto/robot/usePhoneAR.ts`) that samples the existing WebGL canvas and reuses `robot.ts` and `gestures.ts`; D-12 stays current and there is no second robot state machine. Behaviour is in the README's ["Android phone AR (first slice)"](frontend.md#android-phone-ar-first-slice) section and [frontend.md](frontend.md#robot-and-presentation).

No real-device validation has been recorded yet. The code for AR-01 to AR-05 has merged (PRs #216, #222, #225, #233, #234), but their issues stay open until the physical Android device/browser checks are done.

| Slice | Outcome | Status |
|---|---|---|
| **AR-01** ([#214](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/214)) | Otto floating in front of the visitor in an immersive-AR session, with the 2D fallback | code merged in [PR #216](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/216); issue open for the real-device smoke test |
| **AR-02** ([#217](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/217)) | Hit-test placement, room anchors (best-effort) and visitor-selected target attachment | code merged in [PR #222](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/222); issue open for real-device checks, after AR-01's |
| **AR-03** ([#218](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/218)) | Touch controls, and hand interaction only where the session grants `hand-tracking` | code merged in [PR #225](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/225); issue open for real-device checks |
| **AR-04** ([#219](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/219)) | Capability-gated depth occlusion | code merged in [PR #233](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/233); issue open for the real-device check and hardware performance |
| **AR-05** ([#220](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/220)) | Best-effort persistence of visitor-placed anchors | code merged in [PR #234](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/234); issue open for the real-device check |
| **AR-06** ([#221](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/221)) | Compatibility, performance and fallbacks validated on real devices | open |

## Memory and durable work

How it maps onto the code: [overview.md](overview.md#target-memory-and-durable-work-on-the-web). One ADK agent stays the only decision-maker (D-22). Web-only since D-32; the desktop slices were dropped.

### 0.6 Personal memory (contract: D-34)

| Slice | Outcome | Blocked by | Decisions |
|---|---|---|---|
| **MEM-02** ([#164](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/164)) | A web visitor gets one opaque owner identity for the server, so memory can be on for the web | none (Q-12 and Q-15 answered by D-34) | D-01, D-26, D-34 |
| **MEM-03** ([#165](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/165)) | Memory records have kinds (user fact, preference, instruction, episodic, session, temporary); the model can recall and search; writes, updates and forgets stay proposals the visitor saves | MEM-02 | D-17, D-22 |
| **MEM-04** ([#166](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/166)) | The panel lists what Otto remembers and forgets one item or everything (`forget.py` gets its caller) | MEM-03 | D-06, D-26 |
| **MEM-05** ([#167](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/167)) | An acceptance test: "My name is Raghav", restart, "What is my name?" answers from memory | MEM-03 | |

### 0.7 Extensions and MCP

| Slice | Outcome | Blocked by | Decisions |
|---|---|---|---|
| **EXT-02** ([#168](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/168)) | `SKILL.md` skills load through `ExtensionManager` as prompt guidance (the JARVIS `adk_skill_loader.py` approach) | none | D-19, D-22 |
| **EXT-03** ([#169](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/169)) | A configured MCP server over stdio adds tools through the gateway, with a risk level per tool and secrets kept out of its environment | none | D-02, D-19, D-22 |

### 0.9 Durable tasks, approvals and delivery (contract: D-35)

| Slice | Outcome | Blocked by | Decisions |
|---|---|---|---|
| **Q-14** ([#171](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/171)) | Decide what assistant state Otto may keep on disk, and for how long | none | D-17, D-21, D-26 |
| **TASK-02** ([#172](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/172)) | One task engine for the whole server, backed by SQLite, instead of one per voice session; a restart marks live runs interrupted and recovers them, re-delivering only inputs that were never taken; adds pause and resume | MEM-02 | D-19, D-22 |
| **TASK-03** ([#174](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/174)) | Work that needs the visitor (approval, input, confirmation, retry) waits as a pending item in the panel, and resumes from its state when answered | TASK-02, POL-03 | D-06, D-22 |
| **POL-03** ([#173](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/173)) | Approvals and the policy audit survive a restart: approval rows with a lifetime per context, allow-once, bound to the action's arguments; a restart expires blocking rows; model text never approves | none (Q-14 answered by D-35) | D-22, D-35 |
| **OUT-01** ([#175](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/175)) | Task results and pending items that arrive while the page is closed are kept and delivered, in order, when it reconnects | TASK-02 (Q-14 answered by D-35) | D-02, D-04, D-35 |
| **CTX-01** ([#176](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/176)) | Long conversations stay usable: Gemini Live context compression and session resumption first, then a handoff note that carries identity, task, decisions, open questions, tool results into the next segment | MEM-03 | D-17, D-22 |

Deferred on purpose:
- Otto as an MCP server, Playwright browser computer use, and embeddings for memory search.
- Workspace isolation (READ / WRITE_WORKSPACE / WRITE_EXTERNAL / EXECUTE / SYSTEM): Otto has no file or command tools, so there is nothing to fence yet. File it with the first tool that touches files.
- A multi-provider `ModelProvider`: ADK Live is Gemini-only, and D-33 owns the voice provider boundary (Q-01 is dropped).
- `NEEDS_AUTHENTICATION`: no tool needs sign-in yet.

Each can be filed later.
