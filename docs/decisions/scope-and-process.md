# Scope and decision process
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [overview.md](../architecture/overview.md)
## Accepted decisions
## D-19 New capabilities extend the existing pipeline

**Decision:** A new capability (task awareness, continuity, cross-application, multimodal input, sign language, environmental intelligence, spatial presence) attaches to the parts that exist. It does not run beside them:
- Model actions go through a checked tool in `tools.py` and through `toAssistantAction` (D-02). Widening what the model can do means a list the page reports, not a free-form string.
- What the model learns about the page goes through the context channel (`publishContext` and the session's `screens`), within a budget. Nothing opens a second channel.
- New rules are core modules with tests, and their adapters are shell (D-13). Task state belongs to the guide (`guidance/task.ts`), and app events to `createOttoEvents`.
- Everything Otto shows, says or signs is also text in the panel (D-06), and every new input keeps the privacy exclusions of D-17.
- Runtime authority is the chain in [../architecture/tools-and-actions.md](../architecture/tools-and-actions.md#a6-tool-execution-and-runtime-authority) (D-22): the model proposes, the server checks, the browser checks, the host executes, Otto decides how. Contributors, human or automated, have no runtime or architectural authority. They work within this log. The maintainer reviews and merges every pull request; decisions and answers to a `Q-xx` stay with the maintainer.

**Why:** The checks in D-02, D-14, D-16 and D-17 hold only if every path goes through them. A parallel system for a new capability would need the same checks again, and would drift from them. The owner set this rule in issue #6.
**Where:** [../architecture/README.md](../architecture/README.md); enforced by the existing tests for D-02, D-13 and D-17 (`server/tests/test_voice.py`, `web/src/otto/layers.test.ts`, `web/src/otto/messages.test.ts`, `web/src/otto/awareness/collectPage.test.ts`) and by review ([CONTRIBUTING.md](../../CONTRIBUTING.md#rules-for-code)).

## D-28 Defer spatial/AR renderer selection until a target is specified

**Superseded by D-44 (2026-12-16).** Phone AR was removed from Otto; this record stays as the history of how it was scoped.

**Decision:** Q-06 is answered by deferring a renderer choice, not by selecting one of its proposed implementation options. D-12 remains current: the supported web mascot continues to use its single WebGL 2 shader and does not acquire a 3D library or a second renderer as part of the current product. The project has not specified a concrete spatial/AR target, such as a required device class, browser/runtime, interaction model, placement/occlusion needs, or minimum capability set. Until a product issue defines those requirements, Otto will not add a spatial renderer or commit to extending the existing shader. When a target is defined, evaluate a separate presentation adapter that consumes the existing renderer-independent robot and gesture rules before considering changes to the web renderer. The existing robot state and gesture modules remain the reusable source of behaviour; a spatial presentation must not create a second robot state machine.

**Why:** "Spatial/AR" alone does not identify a rendering environment or its constraints. WebXR-capable mobile browsers, headset runtimes and platform-native AR have materially different support, input, tracking, deployment and rendering requirements. Choosing a renderer now would guess at those constraints and risk either weakening D-12 or building an unused abstraction. The code already has a useful seam: `robot.ts` and `gestures.ts` hold renderer-independent expression and gesture data, while `ClayScene.tsx` adapts that data to the Clay Robot's `ClayControl` and WebGL implementation. A future target can use that seam without making the web renderer responsible for spatial presentation.

**Where:** D-12; `web/src/otto/robot/robot.ts` (expressions and face data); `web/src/otto/robot/gestures.ts` (pure gesture definitions/controller); `web/src/otto/robot/ClayScene.tsx` (current React/WebGL presentation adapter); `web/src/otto/robot/renderer/ClayRobot.tsx` and `shaders.ts` (single WebGL 2 renderer, independently authored since D-39); and issue #12, which must be refined with a named target and user-facing requirements before implementation. Q-06 is answered by D-28; this decision does not claim that spatial/AR support has shipped.

## D-32 Otto is web-only

**Decision:**
- The repo ships only the website assistant: the React/Vite kit in `web/` and the FastAPI Gemini Live server in `server/`.
- The Tauri desktop host, the desktop tools (`get_desktop_context`, `desktop_action`, `move_desktop`), the `desktop_result` protocol message, the GNOME Shell extension and epic E7 (desktop assistant) are removed. D-24 and D-25 are superseded.
- Persistent personal memory for a web visitor needs an owner identity the kit does not have. That is Q-15, open; until it is answered, D-26 stands as written (identity comes from a trusted host proxy, and nothing is stored without it).

**Why:** The desktop brief widened the trust boundary far past a web page (native window control, a Shell extension, on-disk state) and pulled the kit away from what it is for. One surface keeps the authority chain (D-22) small enough to check.

**Where:** The removal itself; `docs/architecture/README.md`, `docs/architecture/plan.md`, and the absence of `web/src-tauri/` and the desktop tools in `server/app/voice/tools.py`.

## D-43 Hand control moves out of Otto into its own repository

**Amended by D-44 (2026-12-16).** Phone AR, which this record kept in Otto, has since been removed too.

**Decision:** Otto stays a web voice agent with its mascot. Local webcam hand navigation (D-31) is removed from Otto and continues in a separate repository, `hand-control`, as a standalone React component with its own demo page. Otto no longer mounts hand control in the voice panel, no longer takes a `gestureNavigation` prop, no longer lists the hand control card on the showcase site and no longer depends on `@mediapipe/tasks-vision`. D-31 is superseded; its privacy rules (a separate Start press, a visible preview and Stop, frames and landmarks kept in the browser) carry over to the new repository. Phone AR stays in Otto for now. This also amends D-21 (no hand-control exception remains to its capture rule) and D-41 (which had called hand-gesture navigation the retained feature).

**Why:** The project owner judged that too much was being built into Otto itself. Hand control was the most separable part: it used no server code, no session state and only one small helper from the kit, so it can grow on its own without adding a camera feature and a large dependency to the voice agent.

**Where:** `web/src/otto/Otto.tsx`, `VoiceAssistant.tsx`, `App.tsx`, `layers.test.ts`, `web/src/site/Features.tsx`, `web/package.json`; README; [A2](../architecture/frontend.md). The removed code was `web/src/otto/gesture-control/`.

## D-44 Phone AR is removed from Otto

**Decision:** Otto no longer has a phone AR mode. The Android WebXR adapter (`usePhoneAR.ts`, `phoneAR.ts`), its overlay (`PhoneARControls.tsx`), the voice panel's Phone AR section, the lab's frame-timing option, the showcase site's AR card and the WebXR browser tests are deleted. The robot is drawn only on the page. D-28 is superseded and E6 is retired. D-43 is amended, because it had kept phone AR in Otto. The generic `onRobotFrame` hook on `OttoStage` stays, as a renderer hook with no AR code behind it. A spot a visitor saved before the removal (`<prefix>:ar-placement` in local storage, an opaque anchor handle) is deleted once when Otto next loads, so nothing AR-related is left on the device.

**Why:** The project owner asked for it, continuing D-43's direction of keeping Otto to the web voice agent and its mascot. Phone AR was the largest remaining part of the kit that no visitor-facing navigation feature depended on, and none of its slices had been validated on a real device (AR-06), so it carried maintenance and a camera surface without a proven benefit.

**Where:** `web/src/otto/Otto.tsx`, `VoiceAssistant.tsx`, `OttoDock.tsx`, `voice.css`, `layers.test.ts`, `web/src/lab.tsx`, `web/src/site/Features.tsx`, `web/e2e/lab.spec.ts`; README; [A2](../architecture/frontend.md), [plan](../architecture/plan.md). The removed code was `web/src/otto/robot/usePhoneAR.ts`, `phoneAR.ts`, `PhoneARControls.tsx`, their tests and `web/e2e/fakeXR.ts`.

## D-48 Camera and screen sharing move out of Otto

**Decision:** Otto stays a web voice agent with its mascot. Camera and screen sharing leave Otto, together with environmental awareness (D-30), which only worked on a shared camera. They continue in the separate private repository `hand-control`, next to hand control (D-43), which also keeps a copy of the phone AR code that D-44 removed; the owner plans to rename it `otto-spatial`. In Otto:
- The voice panel has no Share screen or Show camera controls.
- The voice protocol has no `capture`, `frame` or `environmental` messages. The server has no `send_image` path, no `get_perception_context` or `notice_environmental_observation` tool, no `camera` tool family and no `active_capture` or `active_camera_share` permission.
- `PerceptionGateway` keeps only its page-context path (`browser`, `document`, `image`), which `get_screen_context` and the page snapshot (D-17, D-23) use. Reading the page is not screen sharing and is unchanged.
- D-21 and D-30 are superseded. Their rules carry over to the new repository with the code: a separate press per share, a visible Stop, still frames only, nothing kept.

**Why:** The project owner judged that too much was being built into Otto itself and asked for sharing to leave it, in the same repository as hand control. A dependency check found no core voice-agent feature that needs it: page reading uses the DOM snapshot, guidance uses page-reported targets, and environmental awareness was the only feature built on the camera.

**Where:** `web/src/otto/VoiceAssistant.tsx`, `useVoiceAssistant.ts`, `messages.ts`, `session/panelMessages.ts`, `layers.test.ts`, `web/src/lab/fakeServer.ts`; `server/app/voice/bridge.py`, `perception.py`, `tools.py`, `tool_registry.py`, `policy.py`, `privacy.py`, `route.py`, `app_config.py`; README. The removed code was `web/src/otto/ScreenShare.tsx`, `useScreenShare.ts`, `capture.ts`, `perception.ts`, `awareness/environmental.ts`, `web/e2e/share.spec.ts`, `server/app/voice/environmental.py` and `server/app/voice/session/capture.py`.

## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-06 | How does Otto appear in spatial or AR interfaces, given D-12 (one WebGL 2 shader, no 3D library)? D-28 answers this by deferring renderer selection until a target device/runtime and concrete rendering and interaction requirements are specified; issue #12 is the place to define them before implementation. | Spatial / AR epic | unassigned | answered by D-28 |
| Q-11 | Dropped with D-32 (the desktop is removed). May Otto read and arrange other applications' windows on the desktop? D-24 allows only the foreground app's name and title, and D-25 allows only a closed list of nine actions on Otto's own window, each behind a native dialog. The desktop-assistant brief needs Otto to list every normal window (app, title, position, size, workspace, focus, state), monitors and workspaces, and to focus, move, resize, minimise, maximise, restore, close and move windows between workspaces, then verify the result. On GNOME Wayland this needs a GNOME Shell extension exposing a D-Bus API, which becomes part of the trust boundary. Proposed answer (amends D-24 and D-25): during an opted-in conversation, metadata only for normal windows (titles capped, no contents, process ids or paths); actions take an opaque window id from the latest observation and a closed layout vocabulary, never coordinates from free text; risk tiers replace a dialog on every action (focus, move, resize, minimise, maximise, restore and workspace switches are allowed once desktop control is on; close and app launch ask natively every time; anything else is denied); every action is observed, verified and audited. Also decides whether the launch allow-list may be built at runtime from installed `.desktop` entries (#144) and whether window top edges may be read for roaming (#143). | Milestone 0.5 window management, #143, #144 | project owner | dropped |
| Q-13 | Dropped with D-32 (the desktop is removed). May hand control drive the desktop pointer and drag windows? D-31 limits hand control to swipes between host-listed destinations and forbids window operations. Proposed answer (amends D-31): in the desktop companion only, with its own consent and still local-only, the index finger may move an on-screen pointer and a pinch may select or drag a window; every resulting window change goes through the same checked desktop actions and verification as voice (Q-11), never raw input injection. | Milestone 0.8 hand pointer | project owner | dropped |