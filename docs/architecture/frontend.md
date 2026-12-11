> **Section:** A2 · **Scope:** The browser-side Otto kit, its package surfaces, user interface adapters and robot presentation.
> **Responsibilities and boundaries:** The web kit separates core rules/data from shell adapters/React. Application composition is outside the kit; the dependency direction is enforced by the existing layer test.
> **Relationships and contracts:** The browser consumes the server-owned WebSocket protocol, validates server messages and re-checks actions before passing them to the host callback.
> **Status:** Core/shell and package rules are implemented in source; the optional direct-to-Gemini package adapter is Experimental under D-33.
> **Decisions:** D-06, D-07, D-10–D-13, D-15, D-31.
> **Implementation:** web/src/otto/; layers.test.ts; element/, react/, gemini/; web/package.json.
> **Tests:** layers.test.ts; Vitest suite; package build/dist checks.
> **Related:** A4–A6; frontend-and-packaging and architecture-boundaries decisions; UML 02/04; map/objects/voice-client/, robot-presence/, packages-host/.
# A2 Frontend architecture

## Responsibilities and layers

The browser frontend is the browser side of the reusable kit. Its directory-level map and package entry points are described in [web/CLAUDE.md](../../web/CLAUDE.md); the public behaviour and API surface remain in the root [README](../../README.md).

- **Core** owns pure rules and data that can be tested without React or browser globals.
- **Shell** owns React components and browser adapters such as WebSocket, Web Audio, storage, speech and DOM integrations. The shell may read app config where the existing layer rule permits it.
- **Application composition** owns the host app and `otto.config.ts`; the kit must not import application composition back into core, except for the explicit shell-to-config seam already covered by the layer test.

The code-enforced boundary is [web/src/otto/layers.test.ts](../../web/src/otto/layers.test.ts) and the decision is D-13. D-27 records that the server does not share this exact pure core/shell architecture.

## Robot and presentation

Otto's clay robot is a presentation layer, not a source of authority. Its WebGL 2 shader implementation is vendored and marked according to D-10; the robot itself is decorative (D-06). Reduced-motion behaviour, sound and gestures are constrained by D-07 and D-11. The authoritative user-facing description lives in the root README under Otto's robot, Gestures, Movement, Idle and sleep, and Sound.

The Android phone AR adapter lives in `web/src/otto/robot/usePhoneAR.ts`; its pure rules (the `XR*Like` types, capability checks, the touch and hand model, pose validation, `phoneARPlacementMatrix` and `phoneARSessionInit`, which builds the session's required and optional features) are in `web/src/otto/robot/phoneAR.ts`, a core file (D-13) that the hook re-exports. Floating mode presents the existing transparent Clay Robot canvas as a viewer-relative plane. Surface and visitor-selected target modes request optional WebXR `local`, `hit-test` and `anchors` features only after an explicit mode choice; a centre reticle reflects the current hit-test pose and the visitor must confirm before the adapter places Otto. "Attach to target" means the selected hit-test pose, not semantic object recognition. Anchors are best-effort; when unsupported or rejected, the adapter holds the confirmed pose for the current session and offers reposition/floating/exit controls. `robot.ts`, `gestures.ts`, the voice state and existing WebGL renderer remain the source of Otto's appearance and behaviour; no second robot state machine or 3D framework is introduced. Hit-test results and anchor transforms stay in local browser memory: the adapter contains no network transport and does not pass spatial data into the voice WebSocket. The in-session controls are `PhoneARControls.tsx`, rendered inside the XR DOM-overlay root from the pure `phoneARTouchActions` model: large touch buttons for place, reposition, return to floating and exit, with focus moved to the new control group when it changes. Touch is the complete interaction path. Placement modes also request the optional `hand-tracking` feature; `phoneARHandInput` enables hand interaction only when the session granted it and exposes a hand input source, and only a `select` from a hand source (a pinch, never a phone tap) confirms a placement, through the same `confirmPlacement` the button uses. There is no camera-based hand-tracking fallback. iPhones and unsupported browsers retain the 2D experience.

#### Depth occlusion

Built for #219 on the mocked WebXR session; real-device validation is still open. `phoneARSessionInit(mode, { depthSensing })` adds the optional `depth-sensing` feature and a CPU-optimised `depthSensing` request (`luminance-alpha`, then `float32`) only for surface and target modes, and only when the hook finds `XRCPUDepthInformation` on the page. After the session starts, `phoneARDepthFormat` accepts depth only when the session granted the feature with `cpu-optimized` usage and a format the renderer decodes. Each frame, `getDepthInformation(view)` is read inside a `try` (the browser throws when depth is not ready) and `phoneARDepthSample` rejects absent, mis-sized or non-finite data before anything is uploaded. `phoneARDepthMissingFrames` and `phoneARDepthOcclusion` keep the last buffer through a gap of up to `PHONE_AR_DEPTH_MAX_STALE_FRAMES` frames, then report `paused` and draw Otto unoccluded until depth returns. The presentation shader samples the depth texture (unit 1, nearest) at the fragment's normalized view coordinates through `normDepthBufferFromNormView`, compares it with the fragment's view-space depth and fades Otto's alpha with the same soft edge as `phoneARDepthVisibility`. Only a placed Otto is occluded; the floating, viewer-relative plane never is. Depth is read and drawn only inside the XR frame loop: no copy outlives the frame's texture, and the layers test checks that the AR files have no network transport or storage. `PhoneARControls.tsx` shows the occlusion state as quiet text once Otto is placed (`phoneARDepthDetail`). ASSUMPTION (marked in `phoneAR.ts`): normalized view coordinates start at the top left, and Chrome for Android accepts the requested enum values; both need a real device.

#### Placement persistence

Built for #220 on mocked WebXR sessions; real-device validation is still open. A spot is saved only where the runtime offers WebXR persistent anchors (`XRAnchor.requestPersistentHandle`, `XRSession.restorePersistentAnchor` and `deletePersistentAnchor`, checked by `supportsPhoneARPersistence` and `canSavePhoneARPlacement`), and only when the visitor presses "Remember this spot" on a placed Otto. The hook then keeps `{ v, handle, mode, savedAt }` under `otto-kit:ar-placement` in `localStorage` (`PHONE_AR_PLACEMENT_KEY`, through `storage.ts`): the runtime's opaque RFC 9562 handle and nothing that describes the room. `parsePhoneARSavedPlacement` drops a record that is malformed or from the future. Past `PHONE_AR_PLACEMENT_RETENTION_MS` (30 days) a record is never restored: it is read back as a `forget` mark, so the next session that can deletes the handle from the runtime, and it is dropped after `PHONE_AR_PLACEMENT_FORGET_MS` (60 days). One spot is kept at a time; saving a new one writes the new record first and then deletes the old handle from the runtime.

When a surface or target session starts and a spot of that same mode is saved, `phoneARRestorePlan` decides: `restore` asks the runtime for the anchor once the frame loop is running (so the session shows "Bringing Otto back…" and the reticle stays hidden meanwhile) and places Otto on it with no aiming. A restore that is rejected (for example `NotAllowedError`) or takes longer than `PHONE_AR_RESTORE_TIMEOUT_MS` (10 seconds) clears the saved spot, deletes the handle where it can, opens floating and shows `phoneARRestoreFailureNotice`. `missing` (the runtime no longer lists the handle) does the same. `unsupported` (the runtime has no persistent anchors now) cannot delete the handle, so it keeps the record only as a `forget` mark for a later runtime that can, then opens floating with its notice. "Forget this spot" in the overlay deletes the handle from the runtime and the device at once. "Forget the saved AR spot" in the voice panel works outside a session: the record is marked `forget`, is never restored, and the next session that can deletes the handle before anything else; the mark expires with the record otherwise.

| Runtime | Same AR session | Page reload | New browser session |
|---|---|---|---|
| Chrome for Android (the tested target) | Otto stays on the anchor when `anchors` is granted, otherwise at the confirmed pose | Not restored: Chrome does not expose persistent anchors, so "Remember this spot" is never offered | Not restored, same reason |
| A runtime with WebXR persistent anchors (not a tested target) | As above, plus "Remember this spot" | Restored from the saved handle while the runtime keeps it | Restored the same way, for up to 30 days, unless the runtime evicted the handle |

Support for persistent anchors was read from the WebXR Anchors Module and browser compatibility data on 11 Dec 2026, when no Android phone browser shipped them. The restore path is exercised only against the fakes in `web/e2e/lab.spec.ts`.

## Package entry points

The kit publishes the custom element, React adapter and optional Gemini adapter through distinct entry points: `otto-mascot`, `otto-mascot/react` and `otto-mascot/gemini` (D-12, D-15). The direct Gemini transport in `web/src/otto/gemini/transports.ts` is not the production app voice path; see [A4](voice-session.md) and D-33; it is experimental and unsupported (Q-01 dropped).

## Local hand control (D-31)

Hand navigation is a separate browser-side input mode. The visitor opens the panel and presses **Start hand control** even when no voice conversation is running; microphone consent is not involved. The browser then requests camera permission, shows a local preview and active status, and runs MediaPipe Hand Landmarker over video frames. The first slice accepts one index-pointing hand and a filtered horizontal swipe. A host-supplied ordered destination list maps left/right to an adjacent safe id; the host owns route resolution. No URL, selector, click, scroll, keyboard or other-application operation is produced.

Frames, landmarks and gesture history remain in transient browser memory. They are not sent through the voice WebSocket, session context, server, Gemini, logs or storage. The MediaPipe runtime/WASM and model are downloaded from jsDelivr and Google when the visitor starts the feature; MediaPipe's privacy notice says input images are processed on-device and not sent to Google, while the SDK may send usage/performance metrics. The panel discloses that distinction. Stop, panel close/unmount, tab hidden, track end or processing failure cancels the frame loop, releases the camera and closes the task; a new Start press is required to resume.

This is direct visitor input to one host callback for a host-owned id, not a model action path or event bus. D-21 continues to govern camera/screen frames shared with the voice session.

## Interfaces and traceability

| Concern | Implementation | Decision / tests |
|---|---|---|
| Core/shell dependency direction | `web/src/otto/` | D-13; `layers.test.ts` |
| Public package surfaces | `web/package.json`, `web/src/otto/element/`, `react/`, `gemini/` | D-12, D-15; build:lib and dist check |
| Robot, gestures and motion | `web/src/otto/robot/`, `movement/`, `mouth.ts`, `sound.ts` | D-06, D-07, D-10, D-11, D-12 |
| Voice panel and messages | `web/src/otto/VoiceAssistant.tsx`, `messages.ts`, `useVoiceAssistant.ts`, `session/` (panel-only messages, panel reducers, outgoing messages, wording, connection; shell) | D-02, D-18, D-23; web tests and A5 |
| Hand control | `web/src/otto/gesture-control/` | D-31; web tests |

Related implementation map: `map/objects/voice-client/`, `robot-presence/`, `packages-host/` and `awareness-perception/`.
