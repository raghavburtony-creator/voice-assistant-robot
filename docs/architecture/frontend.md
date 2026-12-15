> **Section:** A2 · **Scope:** The browser-side Otto kit, its package surfaces, user interface adapters and robot presentation.
> **Responsibilities and boundaries:** The web kit separates core rules/data from shell adapters/React. Application composition is outside the kit; the dependency direction is enforced by the existing layer test.
> **Relationships and contracts:** The browser consumes the server-owned WebSocket protocol, validates server messages and re-checks actions before passing them to the host callback.
> **Status:** Core/shell and package rules are implemented in source; the optional Gemini package adapter is proxy-only under D-40; the former direct-to-Gemini path was retired without a compatibility claim.
> **Decisions:** D-06, D-07, D-11–D-13, D-15, D-31, D-39, D-41.
> **Implementation:** web/src/otto/; layers.test.ts; element/, react/, gemini/; web/package.json.
> **Tests:** layers.test.ts; Vitest suite; package build/dist checks.
> **Related:** A4–A6; frontend-and-packaging and architecture-boundaries decisions; UML 02/04.
# A2 Frontend architecture

## Responsibilities and layers

The browser frontend is the browser side of the reusable kit. Its package entry points are in `web/package.json` (`exports`) and checked by `web/scripts/check-dist.mjs`; the public behaviour and API surface remain in the root [README](../../README.md).

- **Core** owns pure rules and data that can be tested without React or browser globals.
- **Shell** owns React components and browser adapters such as WebSocket, Web Audio, storage, speech and DOM integrations. The shell may read app config where the existing layer rule permits it.
- **Application composition** owns the host app and `otto.config.ts`; the kit must not import application composition back into core, except for the explicit shell-to-config seam already covered by the layer test.

The code-enforced boundary is [web/src/otto/layers.test.ts](../../web/src/otto/layers.test.ts) and the decision is D-13. D-27 records that the server does not share this exact pure core/shell architecture.

## Robot and presentation

Otto's clay robot is a presentation layer, not a source of authority. Its WebGL 2 renderer is independently authored in this repository (D-39) and draws a jointed clay mesh built in code (D-42); the robot itself is decorative (D-06). Reduced-motion behaviour, sound and gestures are constrained by D-07 and D-11. Detailed robot, AR, movement, gesture and theme behaviour is documented in this fragment; the root README keeps a concise feature overview and the public package API.

The Android phone AR adapter lives in `web/src/otto/robot/usePhoneAR.ts`; its pure rules (the `XR*Like` types, capability checks, the touch and hand model, pose validation, `phoneARPlacementMatrix` and `phoneARSessionInit`, which builds the session's required and optional features) are in `web/src/otto/robot/phoneAR.ts`, a core file (D-13) that the hook re-exports. Floating mode presents the existing transparent Clay Robot canvas as a viewer-relative plane. Surface and visitor-selected target modes request optional WebXR `local`, `hit-test` and `anchors` features only after an explicit mode choice; a centre reticle reflects the current hit-test pose and the visitor must confirm before the adapter places Otto. "Attach to target" means the selected hit-test pose, not semantic object recognition. Anchors are best-effort; when unsupported or rejected, the adapter holds the confirmed pose for the current session and offers reposition/floating/exit controls. `robot.ts`, `gestures.ts`, the voice state and existing WebGL renderer remain the source of Otto's appearance and behaviour; no second robot state machine or 3D framework is introduced. Hit-test results and anchor transforms stay in local browser memory: the adapter contains no network transport and does not pass spatial data into the voice WebSocket. The in-session controls are `PhoneARControls.tsx`, rendered inside the XR DOM-overlay root from the pure `phoneARTouchActions` model: large touch buttons for place, reposition, return to floating and exit, with focus moved to the new control group when it changes. Touch is the complete interaction path. Placement modes also request the optional `hand-tracking` feature; `phoneARHandInput` enables hand interaction only when the session granted it and exposes a hand input source, and only a `select` from a hand source (a pinch, never a phone tap) confirms a placement, through the same `confirmPlacement` the button uses. There is no camera-based hand-tracking fallback. iPhones and unsupported browsers retain the 2D experience.

#### Depth occlusion

Built for #219 on the mocked WebXR session; real-device validation is still open. `phoneARSessionInit(mode, { depthSensing })` adds the optional `depth-sensing` feature and a CPU-optimised `depthSensing` request (`luminance-alpha`, then `float32`) only for surface and target modes, and only when the hook finds `XRCPUDepthInformation` on the page. After the session starts, `phoneARDepthFormat` accepts depth only when the session granted the feature with `cpu-optimized` usage and a format the renderer decodes. Each frame, `getDepthInformation(view)` is read inside a `try` (the browser throws when depth is not ready) and `phoneARDepthSample` rejects absent, mis-sized or non-finite data before anything is uploaded. `phoneARDepthMissingFrames` and `phoneARDepthOcclusion` keep the last buffer through a gap of up to `PHONE_AR_DEPTH_MAX_STALE_FRAMES` frames, then report `paused` and draw Otto unoccluded until depth returns. The presentation shader samples the depth texture (unit 1, nearest) at the fragment's normalized view coordinates through `normDepthBufferFromNormView`, compares it with the fragment's view-space depth and fades Otto's alpha with the same soft edge as `phoneARDepthVisibility`. Only a placed Otto is occluded; the floating, viewer-relative plane never is. Depth is read and drawn only inside the XR frame loop: no copy outlives the frame's texture, and the layers test checks that the AR files have no network transport or storage. `PhoneARControls.tsx` shows the occlusion state as quiet text once Otto is placed (`phoneARDepthDetail`). ASSUMPTION (marked in `phoneAR.ts`): normalized view coordinates start at the top left, and Chrome for Android accepts the requested enum values; both need a real device.

#### Placement persistence

Built for #220 on mocked WebXR sessions. On a real device (Samsung Galaxy S24 FE, Android 17, Chrome 159, 14 Dec 2026), "Remember this spot" was never offered, and after a reload Otto started a fresh placement with no error, as the table below expects for Chrome. A spot is saved only where the runtime offers WebXR persistent anchors (`XRAnchor.requestPersistentHandle`, `XRSession.restorePersistentAnchor` and `deletePersistentAnchor`, checked by `supportsPhoneARPersistence` and `canSavePhoneARPlacement`), and only when the visitor presses "Remember this spot" on a placed Otto. The hook then keeps `{ v, handle, mode, savedAt }` under `otto-kit:ar-placement` in `localStorage` (`PHONE_AR_PLACEMENT_KEY`, through `storage.ts`): the runtime's opaque RFC 9562 handle and nothing that describes the room. `parsePhoneARSavedPlacement` drops a record that is malformed or from the future. Past `PHONE_AR_PLACEMENT_RETENTION_MS` (30 days) a record is never restored: it is read back as a `forget` mark, so the next session that can deletes the handle from the runtime, and it is dropped after `PHONE_AR_PLACEMENT_FORGET_MS` (60 days). One spot is kept at a time; saving a new one writes the new record first and then deletes the old handle from the runtime.

When a surface or target session starts and a spot of that same mode is saved, `phoneARRestorePlan` decides: `restore` asks the runtime for the anchor once the frame loop is running (so the session shows "Bringing Otto back…" and the reticle stays hidden meanwhile) and places Otto on it with no aiming. A restore that is rejected (for example `NotAllowedError`) or takes longer than `PHONE_AR_RESTORE_TIMEOUT_MS` (10 seconds) clears the saved spot, deletes the handle where it can, opens floating and shows `phoneARRestoreFailureNotice`. `missing` (the runtime no longer lists the handle) does the same. `unsupported` (the runtime has no persistent anchors now) cannot delete the handle, so it keeps the record only as a `forget` mark for a later runtime that can, then opens floating with its notice. "Forget this spot" in the overlay deletes the handle from the runtime and the device at once. "Forget the saved AR spot" in the voice panel works outside a session: the record is marked `forget`, is never restored, and the next session that can deletes the handle before anything else; the mark expires with the record otherwise.

| Runtime | Same AR session | Page reload | New browser session |
|---|---|---|---|
| Chrome for Android (the tested target) | Otto stays on the anchor when `anchors` is granted, otherwise at the confirmed pose | Not restored: Chrome does not expose persistent anchors, so "Remember this spot" is never offered | Not restored, same reason |
| A runtime with WebXR persistent anchors (not a tested target) | As above, plus "Remember this spot" | Restored from the saved handle while the runtime keeps it | Restored the same way, for up to 30 days, unless the runtime evicted the handle |

Support for persistent anchors was read from the WebXR Anchors Module and browser compatibility data on 11 Dec 2026, when no Android phone browser shipped them. The restore path is exercised only against the fakes in `web/e2e/lab.spec.ts`.

## Package entry points

The kit publishes the custom element, React adapter and optional Gemini adapter through distinct entry points: `otto-mascot`, `otto-mascot/react` and `otto-mascot/gemini` (D-12, D-15). The `otto-mascot/gemini` adapter connects only to the host backend's Otto-protocol WebSocket; it does not connect directly to Google or accept provider SDK messages (D-40). See [A4](voice-session.md).

## Local hand control (D-31)

Hand navigation is a separate browser-side input mode. The visitor opens the panel and presses **Start hand control** even when no voice conversation is running; microphone consent is not involved. The browser then requests camera permission, shows a local preview and active status, and runs MediaPipe Hand Landmarker over video frames. The first slice accepts one index-pointing hand and a filtered horizontal swipe. A host-supplied ordered destination list maps left/right to an adjacent safe id; the host owns route resolution. No URL, selector, click, scroll, keyboard or other-application operation is produced.

Frames, landmarks and gesture history remain in transient browser memory. They are not sent through the voice WebSocket, session context, server, Gemini, logs or storage. The MediaPipe runtime/WASM and model are downloaded from jsDelivr and Google when the visitor starts the feature; MediaPipe's privacy notice says input images are processed on-device and not sent to Google, while the SDK may send usage/performance metrics. The panel discloses that distinction. Stop, panel close/unmount, tab hidden, track end or processing failure cancels the frame loop, releases the camera and closes the task; a new Start press is required to resume.

This is direct visitor input to one host callback for a host-owned id, not a model action path or event bus. D-21 continues to govern camera/screen frames shared with the voice session.

## Interfaces and traceability

| Concern | Implementation | Decision / tests |
|---|---|---|
| Core/shell dependency direction | `web/src/otto/` | D-13; `layers.test.ts` |
| Public package surfaces | `web/package.json`, `web/src/otto/element/`, `react/`, `gemini/` | D-12, D-15; build:lib and dist check |
| Robot, gestures and motion | `web/src/otto/robot/`, `movement/`, `mouth.ts`, `sound.ts` | D-06, D-07, D-11, D-12, D-39 |
| Voice panel and messages | `web/src/otto/VoiceAssistant.tsx`, `messages.ts`, `useVoiceAssistant.ts`, `session/` (panel-only messages, panel reducers, outgoing messages, wording, connection; shell) | D-02, D-18, D-23; web tests and A5 |
| Hand control | `web/src/otto/gesture-control/` | D-31; web tests |

## Otto's robot

Otto is an independently authored **clay robot** drawn from Raghav's own character sketches: a soft dark grey head with a thick light grey frame round a black screen, big round lemon-yellow eyes and a small smile, light grey ear discs, two antenna nubs, and a small near-black body with arms at its sides and short thick legs. Its body is a jointed clay model built in code (D-42): `model.ts` makes the meshes (a pillow head that sits on the shoulders, a light grey frame round the screen, ear discs, a two-prong antenna, a pear-shaped body, tapered arms with thumbed mittens, short legs and big boots), `rig.ts` poses the joints each frame and times the hop, walk and sit, and `ClayRobot.tsx` draws them in plain WebGL 2 with no 3D library: a backdrop pass, the mesh pass with a soft clay material and rim light, and a raymarched props pass that only runs while something is worn. The face is painted in the screen's own 2D space, so every glyph, mouth and effect in `robot.ts` draws as before. It follows the cursor, blinks, glances about and hops when tapped.

| Layer | Where | What it does |
|---|---|---|
| Robot | `web/src/otto/robot/renderer/ClayRobot.tsx`, `renderer/shaders.ts`, `renderer/model.ts`, `renderer/rig.ts`, `renderer/mesh.ts` | Otto's original WebGL 2 renderer, its clay meshes and joint rig, and its shader variants: a five-bar mouth on the visor, a `control` prop the host drives every frame, a `transparent` mode with no backdrop, face glyphs, resting mouths and blush, sweat and tear effects, plus lazily compiled wardrobe props |
| Scene | `web/src/otto/robot/ClayScene.tsx` | Turns pose, face, the voice and gestures into that control: listening leans in, thinking holds a hand to the chin, talking moves the mouth |
| Wrapper | `web/src/otto/robot/OttoRobot.tsx` | Loads the robot after the page, shows the speech bubble, draws nothing without WebGL 2 |
| Faces | `web/src/otto/robot/robot.ts` | 34 faces (`ROBOT_EXPRESSIONS`, `FACES`): eye openness, happy arcs, gaze, glow, colour, per-eye tilt and size, head pose and blink rate, all eased so a change of mood never snaps; plus an eye glyph per eye (`EYE_GLYPHS`), a resting mouth (`MOUTH_SHAPES`) and blush, sweat and tears, which switch with a short fade instead of morphing |

**Faces.** Seven are about Otto's state rather than a feeling (`STATUS_FACES`); the other 27 each have a place on a feeling map (`FACE_MOOD`: valence, gloomy to happy, and energy, calm to wired), which the showcase site draws. What shows each one by itself:

| Face | Kind | When Otto shows it |
|---|---|---|
| `happy` | feeling | ready and waiting; a small success |
| `excited` | feeling | speaking an answer; a success |
| `sad` | feeling | a small failure; a target he can't find |
| `curious` | feeling | something new on the page, offering help, waiting on the visitor |
| `crying` | feeling | the third failure within 60 seconds |
| `bored` | feeling | a long quiet while awake, half way between looking about and dozing off |
| `focused` | feeling | a long task that has run past `thinkingAfterMs` (searching before that) |
| `searching` | status | the voice session connecting; the start of a long task |
| `alert` | status | asking the visitor's permission; a failure seen in passing |
| `resting` | status | asleep; the end of a session in `otto-mascot/gemini` |
| `glitch` | status | a major failure; a voice error (in `<Otto>` and `otto-mascot/gemini`) |
| `lowBattery` | status | the device battery below 15 % and not charging, where the browser reports it (`navigator.getBattery`), with "Your battery is low" |
| `musical` | status | audible `<audio>` or `<video>` playing on the page (muted, silent and camera-preview elements don't count), unless he is talking or asleep |
| `loading` | status | only when asked |

The others, `starry`, `love`, `wink`, `sideEye`, `skeptical`, `frown`, `angry`, `thrilled`, `dazed`, `stunned`, `scared`, `dizzy`, `smug`, `deadpan`, `shy`, `playful`, `nervous`, `confused`, `proud` and `giggle`, show only when asked: an `express` event, the server's `emotion` avatar event, or `<otto-mascot>`'s `face` attribute and `setFace`. Under reduced motion the animated glyphs (spiral, battery, scramble, loading dots) and the tears freeze, glyph changes snap, and the head's roll and pitch snap to the new face; the eyes still ease (D-07).

Colours (clay, visor, eyes) and the backdrop are `ROBOT_COLORS` and `ROBOT_BACKGROUND` in `web/src/otto.config.ts`. By default there is no backdrop: only the robot and a soft floor shadow over your page (`transparent: true`); set it to `false` for the gradient card. The renderer, the model and rig, and all face and wardrobe shader code are maintained in `web/src/otto/robot/renderer/`. The colours are mixed per part from the clay colour (body as is, frame, hands and feet toward white), so one clay colour gives the charcoal body and lighter grey frame.

**Props.** Otto can wear things: 20 props in three slots (`PROP_SLOTS`, `PROPS` in `web/src/otto/robot/robot.ts`), one prop per slot at a time and the slots combine.

| Slot | Props |
|---|---|
| `eyes` | `roundGlasses`, `sunglasses`, `glasses3d`, `monocle`, `heartGlasses`, `skiGoggles`, `headsetMic` |
| `head` | `gradCap`, `spaceHelmet`, `partyHat`, `crown`, `topHat`, `beanie`, `chefHat`, `cowboyHat`, `halo`, `antennaBobble`, `flower` |
| `neck` | `bowTie`, `scarf` |

What he wears is a `PropSet` (`{ eyes, head, neck }`, each a name or `null`). The host sets it with the `<otto-mascot>` attributes and methods below, the `worn` prop of `<Otto>`, `OttoStage` and `OttoRobot`, or the server's `prop` avatar event (see "Awareness: Otto reacts to what happens in your app"); `wearing(base, overlay)` layers the avatar's choice over the host's. A name that isn't a prop for that slot is ignored. The renderer draws props in a separate raymarched pass that is compiled the first time something is worn, so a robot wearing nothing costs what it always did. A change pops the old prop out (0.08 s), swaps it and pops the new one in (0.18 s, with a small overshoot), eased by `web/src/otto/robot/props.ts` (core); under reduced motion it swaps at once (D-07). The robot stays `aria-hidden`; `data-worn` on `.otto-robot` (for example `eyes:sunglasses head:none neck:none`) is only a hook for tests and inspection.

### Android phone AR (first slice)

On a compatible Android phone and browser, open the voice panel and choose **View Otto in AR**, **Place Otto on a surface**, or **Attach Otto to a chosen target**. Floating mode keeps the same live Otto on a transparent plane in front of the visitor. Surface and target modes request WebXR hit testing only after that explicit choice, show a centre reticle from the current hit result, and place Otto only after the visitor confirms **Place Otto here**. Target attachment uses the visitor's selected ray-hit pose; it does not recognise or label real-world objects. Where WebXR anchors are available, Otto follows the created anchor; otherwise the selected pose is held for the current AR session. Visitors can reposition, return to floating mode, or exit at any time.

Inside the session every action is a large touch button (at least 48 px): **Place Otto here**, **Reposition Otto**, **Return to floating** and **Exit AR**. Touch is the complete interface. Placement modes also ask the browser for the optional WebXR `hand-tracking` feature; hand input is enabled only when the session actually grants it and reports a hand input source, and then a pinch is a shortcut for **Place Otto here** (a phone tap is never treated as a pinch). When hand tracking is on, the overlay says so and that a pinch confirms a placement; when it is not, the overlay names no hand input and only asks the visitor to use the buttons, which keep working either way. There is no camera-based hand-tracking fallback: the page processes no camera frames itself, any hand joint poses stay in browser memory, and no landmark, pose or frame is sent to the server. For measuring a device (#221), `usePhoneAR({ frameTiming: true })` times each XR frame with `createPhoneARFrameTimer` (`phoneAR.ts`): the gaps between the runtime's frame timestamps over the last 10 seconds (fps, median, 95th percentile and longest frame, frames over 33 ms) and the average since the session began. Only the lab turns it on (Otto's `phoneARFrameTiming` prop), and the overlay then shows one line at the top left. The app leaves it off. It keeps timestamps only, never camera, depth or pose data.

Voice, expressions, mouth animation and the existing gesture channel continue to drive the source robot. This is a separate local presentation adapter that samples the existing WebGL canvas; it does not add another robot state machine. Hit-test poses and anchors stay in browser memory and are not sent to the voice server. The entry point is shown only when the Android browser reports WebXR `immersive-ar` support. It needs a secure context (HTTPS or localhost) and browser permission. iPhones and unsupported browsers keep the normal 2D experience. Guaranteed persistence across AR sessions remains a later slice and requires device-specific validation.

**Depth occlusion.** When the browser exposes the WebXR depth-sensing API, surface and target modes also ask for the optional `depth-sensing` feature (CPU-optimised, `luminance-alpha` or `float32` data). If the session grants it in one of those forms, real objects nearer than a placed Otto hide the parts of him behind them, with a soft edge; the overlay says "Depth is on". Floating mode never asks for depth, and Otto is not occluded while the visitor is still aiming. Missing, malformed or late depth keeps the last reading for about half a second, then Otto is drawn in front of everything again and the overlay says depth is not ready; occlusion resumes when usable depth returns. A browser without the API, a session that does not grant it, or a format the adapter does not decode simply gets the earlier, non-occluded presentation. Each depth buffer is checked, uploaded to a GPU texture for that frame and dropped: it is never sent to the server, stored or kept after the session. Occlusion has only been exercised against a mocked WebXR session; the exact behaviour on a phone, including the depth image's orientation, still needs a real-device check (#219, #221).

**Saved placement.** Placement normally lasts for one AR session. Where the browser offers WebXR persistent anchors, a placed Otto shows "Remember this spot"; only after that press is the browser's opaque id for the spot kept in `localStorage`, with the mode and the time. The next time the visitor picks the same mode within 30 days, Otto comes back to that spot without aiming. If the spot can't be restored within 10 seconds (the browser lost it, no longer supports it or refuses), Otto opens in floating mode, says why and clears the saved spot. A spot older than 30 days is never restored; the browser's id is kept only as a mark to delete it, for at most 30 more days. "Forget this spot" in AR and "Forget the saved AR spot" in the voice panel delete it. Chrome for Android does not offer persistent anchors today, so on the tested phones nothing is saved and the button never appears. No pose, camera frame, depth, room mesh, label or location is ever stored (#220, #221).

### Gestures

Otto has fourteen short gestures: `welcomeWave`, `goodbyeWave`, `celebrate`, `nod`, `headShake`, `thinkingHand` (held while thinking), `pointLeft` and `pointRight` (the arm out toward a spot on that side, for guidance), and two idle ones, `lookAround` and `stretch`, which anything else cuts into. Four more come from touch (see [Interactions: Otto reacts to touch](tools-and-actions.md#interactions-otto-reacts-to-touch)): `wobble` (dizzy sway), `wiggle` (a giggling shimmy), `dangle` (limp, while carried) and `leanInto` (head tilted into a stroke). They are defined in [`web/src/otto/robot/gestures.ts`](../../web/src/otto/robot/gestures.ts) as offsets on the clay robot's rig (head turn, nod and tilt, a hop, each arm's raise, swing and stretch, happy eyes and gaze), blended over its own motion. The lifecycle mapping (which gesture plays on connect, disconnect, turn end and error), the intensity, the cooldown and reduced motion are in the `GESTURE_SETTINGS` block of [`web/src/otto.config.ts`](../../web/src/otto.config.ts). With `enabled: false`, Otto stays still.

To play one from your own code, make a channel once and pass it to `<Otto>`. The same channel tells you when gestures start and end:

```tsx
const gestures = useMemo(createGestureChannel, [])
<Otto gestures={gestures} /* ... */ />
gestures.play('celebrate')
useEffect(() => gestures.onEvent(event => console.log(event.type, event.name)), [gestures])  // 'end' events carry a reason
```

How it fits together: the voice status goes through `gestureForTransition` (`web/src/otto/useGestureTriggers.ts`, a pure function) to decide what plays; the channel carries that, and anything your code plays, to the robot; `ClayScene.tsx` runs one gesture controller per robot and reports starts and ends back on the channel. A new gesture interrupts the current one if its priority is the same or higher (celebrate > waves and head shake > nod), never queues, and blends in while the old one blends out.

### Movement

Otto walks along the bottom of the page (`web/src/otto/movement/stage.ts`, pure logic; `useStage.ts` moves the element). When the voice panel opens he turns, walks aside and stands beside it, and he walks back home when it closes. On a phone, where the panel covers the whole bottom, he hides until it closes. A move goes:
1. He turns toward the destination.
2. He walks, speeding up and slowing to stop on the spot. The clay robot's own legs step in time with the distance covered, so his feet do not slide. His body turns and leans the way he goes, and his head leads.
3. He turns back to face you, and cursor tracking fades back in.

A reversal mid-walk brakes, turns, then walks back. Your code says where he should go, and the stage works out how:

```tsx
const stage = useMemo(createOttoStage, [])
<Otto stage={stage} gestures={gestures} /* ... */ />
if (await stage.moveToElement('#cart')) gestures.play('celebrate')   // true on arrival, false if stopped or superseded
stage.moveToX(0.3); stage.goHome(); stage.moveAwayFrom('.toast'); stage.stop()
stage.turnToward('#cart'); stage.lookAt('#cart', 2)                    // orient, or look, without walking
stage.moveToElement('.marker', { follow: true })                       // keep going to it as it moves
stage.onEvent(e => console.log(e.type))                                // depart, arrive, cancel, hidden
```

One destination is kept until the next command. Obstacles only bend it: the voice panel, and any selectors in `MOVEMENT_SETTINGS.avoid`. An element on the stage itself is stood beside, not on. A click elsewhere on the page makes him turn toward it for a moment (`noticeClicks`); his head already follows the cursor.

Settings are in `MOVEMENT_SETTINGS`:
- `movementEnabled`: off, Otto stays home, only stepping clear of the panel, and refuses other commands.
- `moveSpeed`, `stageMargins`, `home` and `obstacleGap`.
- `roam`: wander near home when idle. Off by default, because a robot strolling over your footer's buttons gets in the way.

With prefers-reduced-motion he does not walk: he moves straight to the spot.

### Idle and sleep

After `IDLE_SETTINGS.idleLookAroundMs` with nothing happening, Otto looks about now and then, taking turns through the gestures in `GESTURE_SETTINGS.idle` (`lookAround`, `stretch`).

After `sleepTimeoutMs` he dozes off: eyes shut, dim glow, head bowed, slow breathing, at a third of the frame rate. He wakes when the cursor comes over him, on a click or tap, or on a key press (the hotkey included). Merely moving the cursor or scrolling keeps him awake but does not wake him, so reading the page does not disturb him. A voice session or the panel open keeps him awake. The lifecycle is `web/src/otto/idle.ts`, a state machine with a test suite.

### Hand gesture navigation

Otto can navigate registered views with a webcam without starting a voice conversation. Open the panel and press **Start hand control**. After the browser camera prompt, the panel shows a local preview and tracked hand. Point with your index finger (fold the other fingers), hold still briefly, then swipe left for the previous registered view or right for the next. The first slice navigates only between host-supplied destinations; it does not click page elements, scroll, inject keystrokes or switch other applications.

The host supplies an ordered list of safe destination ids and retains route ownership:

```tsx
const gestureNavigation = {
  destinations: PAGES.map(({ id, title }) => ({ id, label: title })),
  onNavigate: (id: string) => { if (isPage(id)) window.location.hash = id }, // this app owns the route
}
<Otto page={page} onAction={onAction} gestureNavigation={gestureNavigation} />
```

Camera frames and hand landmarks are processed in the browser and are not sent to Otto's server or Gemini, and no camera/gesture data is stored. Camera access is independent of microphone consent and the voice session. Stop hand control, close the panel or hide the tab to release the camera; it never restarts by itself. MediaPipe's WASM/runtime and hand model are downloaded from jsDelivr and Google when started. MediaPipe's [privacy notice](https://developers.google.com/edge/mediapipe/solutions/privacy) says input images are processed on-device and not sent to Google, but the SDK sends performance/utilization metrics to Google; the panel links to that notice. This feature is defined by D-31 and is the narrow local-only exception to D-21.

### Retired sign-language prototype (archive)

Sign-language support was retired from the active roadmap on 2026-11-27. Its dormant panel integration, provider adapter, lab simulator and associated tests were removed from the repository under D-41. No sign-language recognition capability is shipped or planned. D-29 remains a historical safety record, not a commitment to resume the feature.

The historical decision and completed issue records remain available in [D-29](../decisions/frontend-and-packaging.md), the [architecture archive](overview.md#retired-sign-language-work-historical-d-29), [SIG-01 #90](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/90), [SIG-02 #92](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/92) and [SIG-03 #123](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/123). Any future revival requires a new roadmap proposal and renewed consent, rights and community review.

### Themes and per-instance config

Every mascot setting has a default in `web/src/otto/config.ts`. `defineOttoConfig(overrides)` layers three things, merging deeply (arrays are replaced):
1. the defaults;
2. a theme preset: `default`, `midnight`, `cyber` or `minimal`. Each sets look and personality: colours, glow, gesture size, sound, speed, and how lively his reactions are;
3. your overrides.

This app's overrides are `OTTO_CONFIG` in `web/src/otto.config.ts`. `<Otto config={...}>` and each `<otto-mascot>` can have their own. A theme change applies live, without rebuilding the robot.

## Sound

Otto chirps: ten tiny cues synthesised with Web Audio, no audio files (`web/src/otto/sound.ts`): `chirpConnect`, `chirpAcknowledge`, `chirpThinking`, `chirpNegative`, `chirpCelebration`, `chirpGoodbye`, and four for touch, `chirpPurr`, `chirpGiggle`, `chirpDizzy` and `chirpSqueak`. They follow the gestures: each gesture names the cue it plays when it starts in `SOUND_SETTINGS.gestureCues` (`web/src/otto.config.ts`), next to `soundEnabled` and `soundVolume`. Nothing plays from the voice state itself. Browsers only allow sound after the visitor's first click or key press: until then no audio is set up and cues are skipped. To play one yourself, `useGestureSounds(channel)` returns the controller: `sound.current?.play('chirpCelebration')`.

## Showcase website

A dark, scroll-driven showcase for Otto lives at `web/site.html` (code in `web/src/site/`, GSAP and Lenis as dev dependencies, used only by this page). It mounts the real `<Otto>` (walking robot and live chat panel) and walks through what he does, in this order: the chat, the features (in four clusters: Talk, Act, Guide, Extend), how it works (the authority chain, D-22), his faces, a Play chapter (four things to try on Otto: pet, tickle, poke, carry, each ticked off when he feels it, using `<Otto onReaction>`; code in `web/src/site/Play.tsx`, `play.ts`, `play.css`), privacy, and the customiser, then a closing call to action. Its faces chapter puts the feeling faces on a mood map (`web/src/site/MoodMap.tsx`, a listbox for keyboard and screen readers; the arrow keys move on screen) with the status faces in a strip under it, and keeps poses, gestures and the wardrobe behind a Faces | Poses | Gestures | Wardrobe tablist. The wardrobe (`web/src/site/Wardrobe.tsx`, with `outfit.ts` for the rules) has a tab per slot and a shelf of icons (inline SVG): drag a prop onto Otto, or press Enter on it, to dress him, and drag it away or press Delete to take it off; "Surprise me" picks an outfit, and Otto reacts with a face. `Site.tsx` holds what he wears and passes it as `worn` to the page's `<Otto>` and to the faces chapter's robot, so the walking Otto wears it too. The page shows as soon as its fonts are ready (self-hosted with `@fontsource`, no request to Google); the WebGL robot fades in when its code arrives. A host's own "Talk to Otto" button can open the panel with the `panelControls` prop: pass a ref and it is set to `{ open(), close() }` (`PanelControls`, exported from `web/src/otto`).

- **Run it**: `cd web && npm run dev`, then open http://localhost:5173/site.html. Start the voice server (see "Run it") for live chat.
- **Offline**: when `GET /api/v1/health` fails, the chat falls back to a recorded session, labelled as an illustrative replay, with Replay and Show all controls. The primary button then reads "Watch Otto in action" ("Watch the demo" in the nav) and scrolls to the replay instead of opening a panel that can't connect; "Try the live chat again" reruns the health check.
- **Deploy**: `npm run build` emits `dist/site.html` as a static page. Set `VITE_API_URL` to the server origin at build time, and add the site's origin to the server's `CORS_ORIGINS`. A public server should also set its caps: `MAX_TURNS_PER_SESSION` (default 40), `MAX_SESSIONS_PER_IP` (2), `MAX_SESSIONS_PER_IP_PER_HOUR` (12; 0 turns a cap off) and `TRUST_PROXY_HEADERS` (default false; set it only behind a proxy you trust, so the real client IP is used).
