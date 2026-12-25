> **Section:** A2 · **Scope:** The browser-side Otto kit, its package surfaces, user interface adapters and robot presentation.
> **Responsibilities and boundaries:** The web kit separates core rules/data from shell adapters/React. Application composition is outside the kit; the dependency direction is enforced by the existing layer test.
> **Relationships and contracts:** The browser consumes the server-owned WebSocket protocol, validates server messages and re-checks actions before passing them to the host callback.
> **Status:** Core/shell and package rules are implemented in source; the optional Gemini package adapter is proxy-only under D-40; the former direct-to-Gemini path was retired without a compatibility claim.
> **Decisions:** D-06, D-07, D-11–D-13, D-15, D-39, D-41, D-43, D-44, D-48.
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

Otto's clay robot is a presentation layer, not a source of authority. Its WebGL 2 renderer is independently authored in this repository (D-39) and draws a jointed clay mesh built in code (D-42); the robot itself is decorative (D-06). Reduced-motion behaviour, sound and gestures are constrained by D-07 and D-11. Detailed robot, movement, gesture and theme behaviour is documented in this fragment; the root README keeps a concise feature overview and the public package API.

Phone AR (Android WebXR) was removed from Otto by D-44. The robot is drawn only on the page.

## Package entry points

The kit publishes the custom element, React adapter, optional Gemini adapter and optional navigation adapter through distinct entry points: `otto-mascot`, `otto-mascot/react`, `otto-mascot/gemini` and `otto-mascot/navigation` (D-12, D-15, D-46). The navigation adapter is the browser's check and runner for actions on a page without React; it loads the site's own site map at runtime, so no package bundle carries this repo's demo site (`check-dist.mjs` asserts it, and that zod stays out). It also checks cards (`navigation/card.ts`, the same rules as `toAssistantCard`, compared by `card.test.ts`) and has a ready-made place to show them (`navigation/cards.ts`, `createOttoCards`), in a shadow root. The `otto-mascot/gemini` adapter connects only to the host backend's Otto-protocol WebSocket; it does not connect directly to Google or accept provider SDK messages (D-40). See [A4](voice-session.md).

## Moved out of Otto (D-43, D-48)

Local webcam hand navigation (D-31) and the voice session's camera and screen sharing (D-21), with the camera awareness built on it (D-30), are no longer part of Otto. They live together in a separate private repository, `hand-control`, with their own demo page and tests; that repository also keeps a copy of the phone AR code that D-44 removed. The voice panel has no camera, screen or AR controls, and Otto never asks for a camera or a WebXR session. The mascot drawn on the page is unchanged.

## Interfaces and traceability

| Concern | Implementation | Decision / tests |
|---|---|---|
| Core/shell dependency direction | `web/src/otto/` | D-13; `layers.test.ts` |
| Public package surfaces | `web/package.json`, `web/src/otto/element/`, `react/`, `gemini/` | D-12, D-15; build:lib and dist check |
| Robot, gestures and motion | `web/src/otto/robot/`, `movement/`, `mouth.ts`, `sound.ts` | D-06, D-07, D-11, D-12, D-39 |
| Voice panel and messages | `web/src/otto/VoiceAssistant.tsx`, `messages.ts`, `useVoiceAssistant.ts`, `session/` (panel-only messages, panel reducers, outgoing messages, wording, connection; shell) | D-02, D-18, D-23; web tests and A5 |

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
