# web/CLAUDE.md — the frontend

React 19, TypeScript, Vite, Tailwind 4, zod, Vitest and Playwright. Otto's robot is a vendored WebGL 2 shader with no 3D library (D-12). Every rule in the root [CLAUDE.md](../CLAUDE.md) still applies. This file adds the map. For a task, start from its row in the [routing table](../docs/README.md). Load only the decision topic files and architecture fragments named there; use its UML and map links when the change affects a flow or implementation dependency.

## Commands

```bash
npm ci
npm run dev            # http://localhost:5173; /lab.html and /preview/ need no key or server
npm test               # Vitest: unit tests, plus the layer rule (src/otto/layers.test.ts)
npm run typecheck      # tsc -b, the strictest static check (there is no linter)
npm run build          # tsc -b && vite build
npm run build:lib      # the three package entry points, then scripts/check-dist.mjs
npm run test:e2e       # Playwright on Chromium against the lab (port 5199, software WebGL)
```

Run `build:lib` whenever `element/`, `react/`, `gemini/` or the public API changes.

## Layout (`src/`)

| Path | What it is |
|---|---|
| `otto.config.ts` | **This app's** pages, commands and Otto overrides. Must match `server/app/voice/app_config.py` and the `tools.py` literals (D-03) |
| `App.tsx`, `main.tsx` | The demo host app and its `onAction`. The kit never imports these |
| `lab.tsx`, `lab/` | The lab: `fakeServer.ts` speaks the real wire protocol with no key; `EmbodiedSandbox.tsx` |
| `site.html`, `site/` | The showcase website: a separate Vite entry that mounts the real `<Otto>` and falls back to a labelled recorded chat offline. GSAP and Lenis are used only here. `Faces.tsx` is the faces chapter: `MoodMap.tsx` (the feeling faces on a valence/energy map, a keyboard listbox), a strip of status faces and the Wardrobe tab (`Wardrobe.tsx`: slot tabs, an SVG icon shelf, wear by pointer drag or Enter, remove by dragging away or Delete, "Surprise me"; `outfit.ts`: its pure rules; `wardrobe.css`). `Play.tsx` (+ `play.ts` pure rules, `play.css`) is the Play chapter (section `play`): four touches to try, read through `<Otto onReaction>`. `Site.tsx` owns what Otto wears and passes it as `worn` to `<Otto>` and `Showcase.tsx` |
| `components/originkit/ui/clay-robot.tsx` | The vendored robot. Every change carries an `Otto:` comment (D-10) |
| `otto/` | The kit (below) |

### The kit (`src/otto/`)

The files are split into **core** (pure rules and data: no React, no packages, no browser globals, no app config, imports only core) and **shell** (React, adapters, the DOM) (D-13). The list of core files is `CORE` in `otto/layers.test.ts`; that test is the authority. A new rule goes in a core file with a test, and its hook sits beside it as `useX.ts` (like `movement/stage.ts` and `useStage.ts`).

| Area | Files |
|---|---|
| Voice session and wire protocol | `useVoiceAssistant.ts` (the hook: its state, the WebSocket, mic upload and barge-in, teardown, connect, and the lifecycle messages `ready`, `transcript`, `interrupted`, `turn_complete`, `action`, `error`, `ended`), `session/` (shell, re-exported from `useVoiceAssistant.ts`: `panelMessages.ts` `applyPanelMessage` for the panel-only server messages, `panelState.ts` reducers, `outgoing.ts` the start, page, pending-answer and task-control messages, `wording.ts` error and ending text and `describeAction`, `connection.ts` socket URL, owner cookie, lazy audio module), `messages.ts` (**`messageSchema` and `toAssistantAction`: every server message is checked here, D-02**), `micDiagnostic.ts` (core: `MIC_REQUEST`, and what the lab's microphone check reports), `audio.ts` (16 kHz up, 24 kHz playback clock, barge-in), `speechGate.ts` |
| Panel and consent | `VoiceAssistant.tsx`, `ui.tsx`, `consent.ts`, `wakeWord.ts` / `useWakeWord.ts` (off by default, D-08), `voice.css` |
| The robot | `Otto.tsx`, `OttoStage.tsx`, `OttoDock.tsx`, `robot/` (`OttoRobot.tsx`, `ClayScene.tsx` (eases the face, fades glyph switches, freezes animated glyphs under reduced motion), `robot.ts` (core: the 34 faces, `EYE_GLYPHS`, `MOUTH_SHAPES`, `STATUS_FACES`, `FACE_MOOD`; and the 20 props in 3 slots: `PROP_SLOTS`, `PROPS`, `PropSet`, `PropOverlay`, `wearing`), `props.ts` (core: the pop-out/swap/pop-in easing `ClayScene` steps; reduced motion swaps at once), `gestures.ts` (14 gestures, four for touch), `phoneAR.ts` (core: the phone WebXR types and pure rules, session features, touch and hand model, placement matrix; `usePhoneAR.ts` is its hook and re-exports it)), `mouth.ts` (lip-sync), `movement/` (`stage.ts` (with `carry`/`drop`, `StageFrame.carried`), `useStage.ts`), `idle.ts` |
| Sound | `sound.ts`, `soundCues.ts`, `useGestureSounds.ts`. Synthesised with Web Audio, no files, nothing before a gesture (D-11) |
| Awareness | `awareness/`: `events.ts` (the event bus), `reactions.ts`, `useAwareness.ts`, `ambient.ts` (core: audible media, boredom delay, task face), `battery.ts` (shell: `navigator.getBattery` low-battery watch), `avatar.ts`, `environmental.ts`, `busy.ts`, `touch.ts` (core: the pet, tickle, poke and carry state machine) + `useTouch.ts` (pointer events to `express` events, `stage.carry`/`drop`), `contextual.ts` (core: props and faces that fit the moment, `awareness.contextualProps`) + `environmentalSignals.ts` (shell: dark scheme, fast scroll), `page.ts` + `collectPage.ts` (the privacy-filtered page snapshot, D-17) |
| Guidance | `guidance/`: `guide.ts`, `task.ts` (the only task state), `help.ts` (core), plus `runner.ts`, `targets.ts`, `observe.ts`, `friction*.ts`, `spotlight.ts`, `hidden.ts` |
| Context | `context.ts`, `contextBudget.ts`, `runtimeId.ts` |
| Capture and gestures | `capture.ts`, `useScreenShare.ts`, `ScreenShare.tsx` (D-21), `gesture-control/` (local hand tracking, D-31) |
| Config | `config.ts` (core defaults), `useOttoConfig.ts`, `storage.ts` |
| Packages | `element/` (`<otto-mascot>`, `createOtto`), `react/` (`otto-mascot/react`), `gemini/` (`otto-mascot/gemini`; `transports.ts` refuses raw keys, D-01) |
| Archived | `sign/`, `signRecognition.ts` (retired pilot; don't extend) |

## Package entry points (D-12, D-15)

`package.json` `exports`: `.` → `dist-lib/otto-mascot.js`, `./react` → `react.js`, `./gemini` → `gemini.js`. React is a peer and is never bundled into `react.js`. `gemini.js` never imports React or the element. The element never reaches `otto.config.ts`. `scripts/check-dist.mjs` proves all of this after `build:lib`.

## Changing the wire protocol

A message type lives in four places, and all of them change in one PR:

- the `route.py` docstring and `bridge.py` (server; the `browser_to_model` dispatch, plus the area module in `app/voice/session/` that handles it);
- `messageSchema` in `messages.ts`;
- the handler: `applyPanelMessage` in `session/panelMessages.ts` (with its `PANEL_MESSAGE_TYPES` entry) for a message that only updates the panel, or the switch in `useVoiceAssistant.ts` for a session lifecycle message (audio, timers, the socket); a message the page sends is built in `session/outgoing.ts`;
- `lab/fakeServer.ts`.

Binary frames stay 16 kHz mono PCM16 up and 24 kHz mono PCM16 down.

## Tests

- **Unit:** a `*.test.ts` beside the file it tests. Core files get pure tests with no DOM.
- **Browser:** `e2e/` (`lab`, `mascot`, `guidance`, `embodied`, `share`; `sign` is archived) runs against `lab.html` with the fake server. In a container, use `PLAYWRIGHT_CHROMIUM=/path/to/chrome`.
- **Leaks:** `<otto-mascot>` must survive 20 mount and unmount cycles with every audio node, frame loop, listener and WebGL context released.
