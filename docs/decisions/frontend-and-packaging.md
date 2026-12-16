# Frontend and packaging
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [frontend.md](../architecture/frontend.md)
## Accepted decisions
## D-06 The robot is decorative

**Decision:** The robot is hidden from screen readers. Everything Otto says or does is in the panel as text.
**Why:** A picture can't be the only channel for information.
**Where:** README, "How it works".

## D-07 Reduced motion stops the body, not the mouth

**Decision:** With `prefers-reduced-motion`, Otto doesn't walk (he snaps to the spot) and body motion stops. The mouth still follows his voice.
**Why:** The mouth carries speech timing, and it moves only within the visor.
**Where:** README, "How it works" and "Movement".

## D-10 The initial clay renderer was vendored, with marked changes (superseded by D-39)

**Decision:** (historical) The initial robot renderer was a third-party component, and Otto-specific additions were marked `Otto:` inside that source. This approach is retired; the third-party implementation has been removed from the repository.
**Why:** (historical) The host-specific changes once needed to be distinguishable from the separately sourced renderer. D-39 replaces that arrangement with an independently authored implementation owned by this repository.
**Where:** Historical record only. The current renderer is governed by D-39.

## D-11 Sound is synthesised and waits for a gesture

**Decision:** Otto's cues are synthesised with Web Audio (no audio files), follow gestures rather than voice state, and are skipped until the visitor's first click or key press.
**Why:** Browsers block audio before a user gesture, and synthesised cues add nothing to download.
**Where:** `web/src/otto/sound.ts`, `SOUND_SETTINGS` in `web/src/otto.config.ts`.

## D-12 One shader, no 3D library (superseded by D-42)

**Decision:** The robot is one WebGL 2 raymarching shader. The kit has no three.js or other 3D library. Without WebGL 2 the robot isn't drawn, and text and ARIA output still work.
**Why:** It keeps `<otto-mascot>` self-contained and small.
**Where:** README, "Otto's robot" and "`<otto-mascot>`: Otto in any page".

## D-15 Adapters are optional subpaths

**Decision:** The React wrapper (`otto-mascot/react`) and the Gemini voice bridge (`otto-mascot/gemini`) are separate entry points, built apart from the element. In the adapters React is external (the app's own, an optional peer dependency), and the React adapter reaches the element only through a dynamic import of the root bundle. The element keeps React bundled inside. `scripts/check-dist.mjs` fails the build if adapter code reaches the root bundle, if `react.js` bundles React or defines the element, or if `gemini.js` imports React or the element.
**Why:** A page that wants only the mascot downloads no adapter, and an app that uses an adapter doesn't get a second React through it.
**Where:** `web/vite.lib.config.ts`, `web/vite.adapters.config.ts`, `web/scripts/check-dist.mjs` (run by `npm run build:lib`), `exports` and `peerDependencies` in `web/package.json`; README, "`<otto-mascot>`: Otto in any page".

## D-29 Sign recognition uses a dedicated temporal adapter and text-only handoff

**Decision:**
- **Do not use the existing D-21 still-frame feed as the sign recognizer.** The current camera path deliberately sends at most one 768-pixel still per 1,100 ms to Gemini Live. That is a useful visual-context path, not a validated continuous sign-language input path. Sign recognition depends on motion over time and may also depend on hand shape, body position and non-manual signals. A one-frame-per-second feed cannot be assumed to preserve those features.
- **Keep recognition provider-neutral.** Sign recognition belongs behind a dedicated adapter that can consume a bounded, visitor-started temporal capture and return typed recognition updates. The adapter may be local or remote; provider/model selection remains out of scope until the language and dataset requirements in Q-09 are resolved and candidate evidence is evaluated.
- **Reuse the existing conversation and presentation paths.** Recognition results enter Otto as ordinary, clearly identified text input through the existing voice/session boundary. They do not create a parallel conversation, event bus, tool path or runtime authority. Otto's replies remain in the existing panel text channel (D-06, D-18, D-19).
- **Treat recognition as uncertain input, not authority.** The adapter reports partial, final and unrecognized/unsupported outcomes. It must not silently turn uncertainty into fluent text. The panel distinguishes provisional from final text and gives the visitor a way to correct, confirm or discard a result. A recognition result never invokes an action; any resulting action still passes through D-02 and D-22.
- **Consent is specific to this mode and destination.** D-21's existing camera-share notice authorises still frames to Google for visual context; it does not authorise a higher-rate temporal stream or a different recognition provider. Sign mode needs its own visitor-initiated, plain-language notice naming what is captured, the configured recipient, whether processing is local or remote, the capture limits and the no-retention rule. A persistent visible indicator and a visitor-controlled Stop are required. No automatic restart or remembered sign-capture consent.
- **No raw-video retention by Otto.** The capture buffer is bounded in memory and discarded on Stop, conversation end, hidden-tab stop, failure or session limit. No raw frames or clips enter logs, analytics, continuity storage, browser storage or the lab. A provider's handling must be disclosed and verified before it is enabled; the kit must not claim provider-side deletion or non-retention without evidence.

**Why:** The current camera path is explicitly designed for sparse visual context and Gemini Live's documented video input is one frame per second. Sign-language recognition is a temporal language task, not a generic image-description prompt. Keeping a provider-neutral temporal adapter separate from the existing still-frame path avoids promising unsupported recognition, while the text-only handoff preserves Otto's existing conversation, accessibility and authority boundaries. The language, task and data requirements must be established with the signing community before choosing a model.

**Options considered:**

| Approach | Advantages | Constraints and decision |
|---|---|---|
| Browser/local inference | Raw frames can remain on the visitor's device; avoids uploading a video stream to a recognition service. | Requires a suitable language-specific model, browser-compatible runtime and sufficient device compute. No MSL model/runtime has been validated; keep as a candidate, not a selection. |
| Otto-hosted server inference | One controlled model/runtime and consistent deployment; can reuse the existing authenticated session boundary. | Sends temporal frames to Otto's server, adding bandwidth, inference cost, access-control and operational responsibilities. Requires a separate explicit notice and strict ephemeral processing. |
| Managed recognition API | Less model-serving infrastructure and potentially simpler scaling. | No verified MSL continuous-recognition support was established. Provider retention, training use, region, subprocessors and contractual terms must be checked before any frames are sent. |
| Existing Gemini Live visual-context feed | Reuses the current D-21 camera-share path. | At most 1 FPS in this implementation and documented Live API path; not a suitable temporal sign-recognition contract. Rejected for sign recognition. |

At the time D-29 was adopted, no provider was selected; Q-09 was intended to establish the language, pilot task, community validation and lawful dataset before model comparison. E4 was subsequently retired and Q-09 dropped without being answered, so no provider or pilot was selected.

**Evidence reviewed:**
- [Gemini Live API – send audio and video streams](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/live-api/send-audio-video-streams): documents discrete video frames at 1 FPS. This is provider documentation for the Live API, not a claim that it performs sign-language recognition.
- [A comprehensive survey on recent advances and challenges in sign language recognition systems](https://link.springer.com/article/10.1007/s44163-025-00629-7): describes the importance of hand movement, facial/non-manual signals and temporal context, and the generalisation limits of controlled, signer-dependent evaluations.
- [Official Mauritian Sign Language online dictionary](https://swdmauritius.signsdiscovery.com/) and [INJS project history for the Mauritian Sign Language dictionary](https://www.injs-paris.fr/page/expertises-et-projets/cooperations-internationales/projet-de-developpement-de-la-langue-des-signes-mauricienne/): establish relevant MSL linguistic/community resources; they do not, by themselves, establish a licensed continuous-video ML training corpus.


**Where:** Existing capture limits and lifecycle: `web/src/otto/capture.ts`, `useScreenShare.ts`, `ScreenShare.tsx`, `useVoiceAssistant.ts` and `server/app/voice/bridge.py` (D-21). Existing text/session path: `useVoiceAssistant.ts`, `messages.ts`, `bridge.py` and the panel transcript in `VoiceAssistant.tsx`. The sign adapter and its tests were added by SIG-02; that dormant source was removed by D-41. The slice shipped without a selected model or production recognizer. This is a historical implementation record; its panel integration, adapter, fake and associated tests were removed by D-41.

**Retirement note (2026-11-27):** E4 and Q-09 were retired from the active roadmap when the project focus shifted to hand-gesture navigation. Q-09 is marked `dropped`, not answered: no community-confirmed language, pilot task or dataset decision was made. D-29 remains in the log as historical safety guidance if sign-language work is proposed again; it is not a commitment to continue implementation.

## D-39 Otto's clay renderer is independently authored

**Decision:** The robot renderer is written and maintained in this repository at `web/src/otto/robot/renderer/ClayRobot.tsx` and `web/src/otto/robot/renderer/shaders.ts`. It is an original WebGL 2 signed-distance-field implementation, with no third-party component source and no 3D library. The renderer preserves the scene's `ClayControl` contract, transparency, facial features, wardrobe hooks and three lazy shader variants (base, faces, and faces plus props). D-39 supersedes D-10.
**Why:** The public MIT release must contain implementation code whose provenance and licensing are clear. An independently authored renderer avoids republishing a component whose licence grant is not recorded in the repository, while retaining the robot's existing host-facing behaviour and test contract.
**Where:** `web/src/otto/robot/renderer/ClayRobot.tsx`, `web/src/otto/robot/renderer/shaders.ts`, `ClayScene.tsx`, `ClayScene.test.ts` and `props.test.ts`; README, "Otto's robot".

## D-41 The retired sign-language prototype is removed from the shipped source

**Amended by D-43 (2026-12-16).** Hand-gesture navigation has since left Otto too; the D-31 feature this record calls active and retained now lives in its own repository.

**Decision:** The retired E4 sign-language prototype is removed from the shipped source and supporting lab/test code. The voice panel no longer mounts sign input; the adapter contract, recognition rules, lab fake, related tests and browser scenario are deleted. The separate D-31 hand-gesture navigation feature remains active and unchanged. D-29 is retained as historical safety guidance; it does not authorise reintroducing capture or recognition.
**Why:** Q-09 was dropped without selecting and validating a language, pilot task, model or dataset with signing-community partners. Keeping a dormant feature integrated in the public kit implied support and created maintenance obligations without a validated product scope. Removing it avoids presenting an unsupported prototype as a shipped capability, while preserving the separate visitor-controlled gesture-navigation feature.
**Where:** Voice panel and lab wiring, the layer-boundary and distribution checks, and the README and architecture archive. Hand-gesture navigation (D-31) was later moved out of Otto by D-43.

## D-42 Otto is a posed clay mesh, drawn in WebGL 2 with no 3D library

**Decision:** Otto's body is a set of procedural meshes (head and screen, frame, ears, antenna, pear torso, tapered arms with mitten hands, legs and boots) built in TypeScript at load time in `web/src/otto/robot/renderer/model.ts` and posed every frame by a small joint rig in `rig.ts`, which also holds the hop, walk and sit timing (`Motion`). `ClayRobot.tsx` draws them with raw WebGL 2 in three passes: a fullscreen backdrop (gradient, floor shadow and foot contact), the mesh parts with a depth buffer and a soft clay material, and, only while something is worn, a fullscreen raymarched props pass that writes depth so hats, glasses and neck props sit correctly against the mesh. The face is still painted in the screen's own 2D space (the existing glyphs, mouths and effects), so `robot.ts` faces and `PROPS` are unchanged. There is still no three.js or other 3D library. D-42 supersedes D-12 and amends D-39: the renderer remains independently authored, but it is no longer a single signed-distance-field shader.
**Why:** Raghav's reference sheet (a pear-shaped body, a pillow head sitting on the shoulders, tapered arms with thumbed mittens and big boots) could not be matched closely by one raymarched shape, and a jointed mesh gives the gestures real elbows, knees and weight. Building the geometry in code keeps the package self-contained, with no model files to download or license, and keeps the colours switchable through `ROBOT_COLORS`.
**Where:** `web/src/otto/robot/renderer/model.ts`, `rig.ts`, `mesh.ts`, `shaders.ts`, `ClayRobot.tsx`, `renderer.test.ts` and `props.test.ts`; README, "Otto's robot"; [A2](../architecture/frontend.md).

## D-46 `otto-mascot/navigation` is the browser link for actions on a page without React

**Decision:**
- **The bridge passes actions on, unchecked.** `otto-mascot/gemini` no longer drops `action` messages: it hands each one, without its envelope, to the host's `onAction`, and runs none itself. Without `onAction` they are dropped, as before. The bridge also gains `setPage` and `publish`, which send the protocol's existing `page` and `context` messages; what is reported before the session is ready waits, the latest value per key, and goes out on `ready`.
- **A separate adapter checks and runs them.** `otto-mascot/navigation` (`createOttoNavigator`) checks each action again, in the browser, before anything happens (D-02): `navigate` and `lead` against the site map (D-45), `guide` against a `data-otto-target` this page has, `command` against the site map's commands and only with the host's `onCommand`. Anything else, including cards and runtime destinations, is dropped. A page change goes to a hash route, a same-origin `location.assign`, or the host's own `navigate`.
- **The site map is loaded at runtime.** `loadSiteMap(url)` fetches and checks the site's own file with the same rules as the server (`navigation/siteMap.ts`, which the React kit's `otto.config.ts` now uses too). No package bundle carries this repo's demo site; `check-dist.mjs` asserts it. The checks are hand-written, not a schema library, to keep the adapter small (about 10 kB, 4 kB gzip).
- **Pointing goes through markup.** The adapter and the element are separate bundles with separate guide-target registries, so a section is marked with `data-otto-target` (and `data-otto-label`) for the element's guide to find, and the mark is taken back when the page changes. Otto shows it as asked by the visitor, with the model already speaking (`reason: 'asked'`, `say: null`), as the React kit does.
- **What the server sees.** The adapter reports the current site-map page and the page's targets, so `show_target` and `lead_to` have something to choose from, and reports a section it could not show as `lead_section_missing` or `lead_section_hidden` (D-45).

**Why:** On a site without React, Otto could talk but could not move the visitor: the bridge dropped every action, because only the React kit had a browser-side check. Passing actions to a separate, checked adapter keeps the bridge free of any site's allow-list, keeps the mascot free of navigation code, and gives every site, React or not, the same two checks (server and browser) before Otto acts.

**Where:** `web/src/otto/gemini/transports.ts`, `bridge.ts` (`onAction`, `setPage`, `publish`); `web/src/otto/navigation/` (`siteMap.ts`, `navigator.ts`, `index.ts`); `web/src/otto.config.ts`; `web/vite.adapters.config.ts`, `tsconfig.lib.json`, `package.json` (`./navigation`), `scripts/check-dist.mjs`; `web/embed.html`, `web/src/embed.ts`; tests `navigation.test.ts`, `bridge.test.ts`, `e2e/embed.spec.ts`; README, "`<otto-mascot>`: Otto in any page"; [A2](../architecture/frontend.md), [A6](../architecture/tools-and-actions.md).

## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-09 | Which sign language and community-validated task should the first sign-input pilot support? Confirm the language with Deaf/signing community partners; define whether the first pilot is a small, bounded vocabulary or continuous conversational signing; identify an appropriate consented dataset or a community-governed collection plan; and agree who validates annotations and signer-independent evaluation. Do not infer the language from deployment geography or treat a dictionary as a video training corpus. Note: the adapter slice shipped with no model selected; E4 was later retired and this question was dropped without a community answer. | Sign-language recognition model and pilot scope | unassigned | dropped |
