# Otto voice kit

A starter kit for adding **Otto**, a clay robot voice guide, to a web app. You talk to Otto (or type), it answers out loud with Gemini Live, and it can act on the page: open a page, run one of your app's commands, read what is on screen. Taken out of the NASA Earth Jukebox and made generic.

- **Robot**: Otto is an original jointed clay model (`web/src/otto/robot/renderer/`: `model.ts` builds the meshes, `rig.ts` poses them, `ClayRobot.tsx` and `shaders.ts` draw them) in plain WebGL 2 with no 3D library, with a mouth, faces, wardrobe props and a host-driven control hook.
- **Web** (`web/`): React, TypeScript and Vite. The robot, the voice panel, "Hey Otto", consent, push-to-talk or open mic, a text fallback.
- **Server** (`server/`): FastAPI and Google ADK. It holds the Gemini session and the API key, and runs Otto's tools.

Where the project is going, and how to work on it: [docs/architecture/README.md](docs/architecture/README.md) (today's pipeline and the target), [docs/architecture/plan.md](docs/architecture/plan.md) (the epics), [docs/decisions/README.md](docs/decisions/README.md) (decisions and open questions, with an index), and [CONTRIBUTING.md](CONTRIBUTING.md) (issue templates, labels, milestones, and the path from issue to merged PR).


![Otto mascot preview](web/public/otto-still.png)

## Features at a glance

- **Voice and checked actions:** real-time audio/text, server-owned tools and host-controlled page actions ([A4](docs/architecture/voice-session.md), [A6](docs/architecture/tools-and-actions.md)).
- **Awareness and guidance:** page context, guided tasks, target highlighting and readable cards ([A6](docs/architecture/tools-and-actions.md)).
- **Robot experiences:** original WebGL 2 mascot and movement ([A2](docs/architecture/frontend.md)). Camera and screen sharing moved to their own repository (D-48), as hand control did (D-43); phone AR was removed (D-44).
- **Memory and longer-running work:** visitor-controlled memory, privacy rules and durable tasks ([A7](docs/architecture/memory-and-privacy.md), [A8](docs/architecture/extensions-and-tasks.md)).
- **Accessibility profiles:** 26 needs (colour blindness, low vision, dyslexia, ADHD, epilepsy, motion sensitivity, deaf and hard of hearing, and more). When a visitor tells Otto about one, he adapts the page and how he speaks, for that visit: [docs/accessibility-profiles.md](docs/accessibility-profiles.md) (D-47).
- **Operations:** privacy-filtered session/turn telemetry and bounded metrics ([A4](docs/architecture/voice-session.md)).

## Run it

You need Node.js 22 or newer, Python 3.11 or newer, and a Gemini API key (https://aistudio.google.com/apikey).

```bash
# Server, in one terminal
cd server
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env          # then set GEMINI_API_KEY
.venv/bin/uvicorn app.main:app --reload --port 8000

# Web, in another
cd web
npm install
npm run dev                   # http://localhost:5173
```

Click the robot, or press **Alt+O** (change it with `SHORTCUT_KEY` in `web/src/otto.config.ts`), and say "Take me to About" or "Show me a message".

To explore Otto without a key or server, open `http://localhost:5173/lab.html`. The lab scenarios are documented in [A9](docs/architecture/testing.md#lab-scenarios).

Checks: `cd server && .venv/bin/python -m pytest`, `cd web && npm test` (the gesture engine and the lifecycle rules) and `cd web && npm run build`. Browser tests: `cd web && npm run test:e2e` (Playwright, Chromium, against the lab and the mascot; the first time, run `npx playwright install chromium`). Whether the real model picks the right navigation tool: `cd server && .venv/bin/python -m evals.navigation_eval --repeat 3` (needs a Gemini key; see [A9](docs/architecture/testing.md#navigation-eval-real-model)).

## Using it in a new project

Describe your site once, in **`web/src/site.json`** (D-45). The web kit and the server both read it, so there is nothing to keep in sync: its pages, the **sections** inside them that Otto can lead a visitor to, the FAQ and the commands. Its `suggestions`, for the whole site or per page (up to four), are the questions the voice panel offers before the first message; leave them out and it offers none. The server refuses to start on a bad file. Set `OTTO_SITE_FILE` if the server runs somewhere the file isn't.

```json
"pricing": {
  "title": "Pricing", "path": "/pricing", "purpose": "Plans and prices.",
  "sections": {
    "enterprise": { "label": "the Enterprise plan", "anchor": "enterprise",
                    "description": "SSO, invoice billing, priority support.", "keywords": ["company plan", "SSO", "invoice"] }
  }
}
```

A section is found on the page by `anchor` (an element id, best), then `target` (a `data-otto-target` id), then `selector` (last resort). Write `keywords` in the words your visitors use. When someone asks "where do I set up SSO?", Otto calls `lead_to("pricing.enterprise")`: your `onAction` gets `navigate` to `pricing` if the page has to change, and once it shows, Otto points at the section himself. If it isn't there, he says so. The model only ever sees ids, labels and keywords, never a path or a selector.

To start one for an existing site, draft it from the running site: `cd web && npm run draft:site-map -- --base http://localhost:5173`. It follows same-site links (paths, and `#name` links that are routes rather than jumps within a page), takes element ids and `data-otto-target`s as sections, drops what is on every page (a menu, a heading), and writes `src/site.draft.json`; it never overwrites a file. The labels are the page's own words and there are no keywords or commands: edit them, then use it as `site.json`.

Before you deploy, check the file against your running site: `cd web && npm run check:site-map -- --base http://localhost:5173`. It fails on a missing section and warns about selector-only ones.

### What your site says, and who can help

"What's your refund policy?" is answered from **`web/src/site.content.json`**: short passages of your site's own text that a person has reviewed. Otto finds them with `search_site`, answers only from what they say, and can lead the visitor to the place. The FAQ and the described sections of `site.json` are searched too. When nothing fits, he says the site doesn't say.

```json
{ "version": 1, "passages": [
  { "page": "help", "section": "returns", "heading": "Refunds and returns",
    "text": "You can return any unused item within 30 days for a full refund." }
] }
```

`page` and the optional `section` are ids from `site.json`. At most 300 passages, 1,200 characters each, 1 MB in all. The file sits beside the site map, or where `OTTO_SITE_CONTENT_FILE` says. No file means no passages; a wrong one stops the server. **The file in this repository describes the demo: replace it, or delete it, when you replace `site.json`.**

Draft it from the running site: `cd web && npm run draft:site-content -- --base http://localhost:5173`. It opens the pages in `site.json` as a new visitor and writes the visible text under each heading to `src/site.content.draft.json`, never over an existing file. It leaves out `[data-otto-private]`, Otto himself, menus, dialogs, form controls and their values, and text in closed panels. Read every passage before you save it as `site.content.json`: Otto will say these things to visitors. Leave out what changes often, like stock. Restart the server after a change.

Say who can help when Otto can't with `support` in `site.json`: `{ "label": "the help desk", "details": "Weekdays 9 to 5.", "destination": "contact" }`. He names them and offers to open that page or section; he never contacts anyone himself. Without it, he says he doesn't know of a contact.

### Help with forms and long text

Two things Otto can do only when your site says so ([A6](docs/architecture/tools-and-actions.md#embodied-assistance-page-context-cards-friction)):

- **"What do I still need to fill in?"** Set `pageContext: { includeFields: true }` in `web/src/otto.config.ts`. He is told each field's label, kind, whether it is required, and which required ones are still empty. He is never told what was typed or chosen, whether an optional field was filled, or anything about password, payment and `data-otto-private` fields. He can't fill or submit anything.
- **"Read this to me."** Mark what he may read: `<article data-otto-readable="Delivery times">`. Only marked, visible text is sent to the voice model, without anything private, hidden or editable inside it. If your page writes back what the visitor typed ("Hello Ada") inside a marked passage, put `data-otto-private` on that part.

`<Otto>` sends these by itself while a conversation is open. A page without React sends nothing about its content unless you add this once the bridge is made (call `stop()` when the conversation closes):

```js
import { watchPageContext } from 'otto-mascot'
const stop = watchPageContext(page => bridge.publish('page', page), () => ({ includeFields: true, includeTargets: false }))
```

What Otto only shows, walks the visitor through or opens for them can also be reported by the page at runtime (guide targets, guided tasks and destinations), as ids checked on both ends. Commands, which change something in your app, are only ever listed in `site.json`. The page can't add one (D-23).

| What | Web | Server |
|---|---|---|
| Your pages, sections, FAQ and commands | `web/src/site.json` (both ends read it) | |
| What your site says (`search_site`) | | `web/src/site.content.json` (only the server reads it) |
| Otto's name, look and voice settings | `web/src/otto.config.ts` | |
| How Otto speaks, and app events | | `server/app/voice/app_config.py`: `PERSONA`, `EVENTS`, `system_instruction()` |
| What Otto can do | `App.tsx` `onAction` (use `sitePath(page)` for URL-based routing) | `server/app/voice/tools.py` |

In your app:

```tsx
import { useEffect } from 'react'
import { Otto, publishContext, useAssistantContext, type AssistantAction } from './otto'

// Routes stay in host code. Otto receives ids and labels, never these URLs.
const routes: Record<string, string> = {
  home: '/', features: '/features', about: '/about',
  'project.42': '/projects/42',
}

// Once, near the top of the app. `page` is the visitor's current page id.
<Otto page={page} onAction={(action: AssistantAction) => {
  if (action.action === 'navigate') {
    const route = routes[action.page]
    if (route) router.push(route) // keep `page` equal to action.page when that view is current
  } else if (action.action === 'command' && action.name === 'toggle_theme') toggleTheme()
}} />

// In any component: tell Otto what is on screen. It reads this with get_screen_context.
useAssistantContext('cart', { items: 3, total: 'Rs 450' })

// While this view is current, offer a runtime destination. Clear it when the view leaves.
useEffect(() => {
  publishContext('destinations', { destinations: [{ id: 'project.42', label: 'Project Forty Two' }] })
  return () => publishContext('destinations', null)
}, [])
```

A destination has only an `id` and a page-data `label`. Its id follows the shared runtime-id rule: 1 to 64 characters from `A-Z a-z 0-9 _ . : -`, beginning with a letter or digit. The kit caps the list to the context budget. `navigate_to` accepts a static page id or an id in the current `destinations` list; the browser checks the id against that live list again immediately before `onAction`. An old, unreported id, a URL and a path are refused. The host maps the accepted id to a route, as above; neither the model nor the reported context supplies a URL.

After the host opens a runtime view, it passes that destination id back as `<Otto page={page}>` for as long as the view is current (the example router derives `page` from its current route). On session start and every page change, the browser validates the value and sends `{ page, title }`: a runtime title uses the destination's capped, plain-text label when it is available, otherwise its id, while a static page title always comes from the deployment config. A URL, path or malformed host value is never sent as the page id; it falls back to the first static page, and the server validates the message again. `explain_page` remains limited to static pages because their explanatory text comes from the deployment.

Copy `web/src/otto/`, `web/src/otto.config.ts`, `web/public/otto/` and `server/app/voice/` into the new project, or start from this repository. Otto's colours are `ROBOT_COLORS` in `otto.config.ts`.

### Adding a tool

1. Write the checked function in `server/app/voice/tools.py` and add it to `TOOL_FUNCTIONS`. Check every argument: the model's output is untrusted. Add matching metadata in `server/app/voice/tool_registry.py` (family, description, JSON schemas derived from annotations, risk, permission, timeout, async and verification flags); the registry rejects missing or duplicate entries.
2. If it changes the page, return an action through `_send(...)`, for example `{"action": "command", "name": "open_cart"}`.
3. Allow that action in the browser: add the command, with its panel label, to `commands` in `web/src/site.json`, or, for a new kind of action, add a variant to `AssistantAction` in `web/src/otto/messages.ts`, with its check in `toAssistantAction` and any new field in `messageSchema` (`move_guided_task` and its `task_move` action are a worked example).
4. Handle it in your `onAction`, and describe it so the panel's "Otto did" list says what happened: in its `label` in `site.json` for a command, or in `describeAction` (`web/src/otto/session/wording.ts`) for a new kind of action.
5. Tell Otto when to use it in `system_instruction()`.

The registry gateway applies a fail-closed, per-call policy decision from reviewed risk and permission metadata before dispatch. A bounded session-local audit stores the decision and outcome without raw arguments or user content. The server binds it to one pending request and rejects mismatched or replayed receipts. These browser-transported records are marked native-host-reported, not cryptographically attested.

A tool that only reads (a lookup, a calculation) needs only step 1 and step 5.

### Extension packages (skills, plugins and MCP)

Skills can be plain Markdown files under `server/skills/<id>/SKILL.md`; they need no Python package or executable script. A file has YAML frontmatter with `name` and `description`, followed by the guidance body. The deployment explicitly enables it with `OTTO_ENABLED_EXTENSIONS=docs,inventory`, using the directory name as its id. Only ids in that allow-list are read. Files are UTF-8, capped at 16 KB, and guidance bodies are capped at 1,400 characters; missing, malformed, oversized or unsafe-path files are skipped without interrupting a voice session.

Extension packages are installed by the server deployment and expose an `otto.extensions` Python entry point whose name is a short lowercase id. Nothing is loaded by default. Set `OTTO_ENABLED_EXTENSIONS=docs,inventory` to allow-list up to eight installed ids; an entry point not named there is never imported. Each session starts the approved extensions and closes them when the session ends. A failed or slow extension is skipped without taking down the voice session.

A deployment may also configure up to eight local stdio MCP servers with `OTTO_MCP_SERVERS`, a JSON array of objects containing only `id`, `command` and `args`; for example, `OTTO_MCP_SERVERS='[{"id":"inventory","command":"python","args":["-m","inventory_mcp"]}]'` together with `OTTO_ENABLED_EXTENSIONS=inventory`. The id must be present in the host allow-list before its process is started. Commands and arguments are passed directly (no shell), and the MCP child receives only an OS/runtime environment allow-list; application credentials and custom environment values are not forwarded. Treat each configured command as trusted server-side code.

MCP annotations are hints supplied by the server, not proof of behaviour. Tools explicitly marked read-only and non-destructive are classified low-risk and may run through the existing `ToolRegistry` gateway. Mutating, destructive or unclassified tools are classified high-risk and denied by session policy before invocation; this deployment has no generic visitor-approval route for MCP writes. Inputs are converted to strict schemas and unknown fields are rejected. Results must be JSON data within a 16 KB limit. Each extension tool is registered for that session under a namespaced name and sent through the same `ToolRegistry` gateway and policy engine as built-in tools. Extension callbacks receive validated arguments, not ADK state or visitor content; calls have a five-second timeout and failures return a safe error envelope.

A skill contributes bounded guidance text only; its Markdown is never executed. Python plugins and MCP adapters may contribute schema-described capabilities, but only low-risk read-only tools can execute.
Only install extension packages and connect MCP servers you trust: extension packages and stdio commands are server-side code and are not sandboxed from the host process, while `readOnlyHint` and `destructiveHint` are declarations made by the remote MCP server, not proof of its behaviour. The first release never executes tools that mutate data, trigger actions, declare side effects or request high-risk permissions: those are visible as high-risk capabilities but denied before invocation. They remain disabled until a separate host-approval path exists; an MCP annotation or a model request is not authorization.

`ToolRegistry` is the single source for the ADK tool adapters. Its gateway validates arguments against the registered annotations before calling the existing checked function and returns a stable envelope: `status` (`success`, `error`, or `pending` when the tool has not run because the visitor must approve it first), the original structured `data`, `evidence` (an empty list when none is supplied), `provenance`, `verification` (`required`, `status` and optional `details`), a safe `error` object or `null`, UTC `timestamps` (`started_at`, `completed_at`) and declared `side_effects`. Execution status is separate from verification: a queued or approval-requested action can be successful with verification `pending`; it is not proof that the effect happened. Execution failures use `not_run` when verification was required. Evidence is never inferred, and side-effect labels are declarations, not proof. The `policy` field records the request id, risk, required permission, decision and verification state. Denied requests never reach the checked function. Exception diagnostics log only the tool name and exception class, while model-visible errors remain generic. The metadata records policy and execution requirements; it does not grant permissions or replace the server/browser/native checks (D-02, D-22). Current registered tools cover browser, computer, screen, camera and tasks (including `start_project_research`, which runs that same documentation search as a background task and shows the answer on a card), plus a bounded project-documentation search. `search_project_knowledge` searches only the reviewed public repository-doc allow-list through the provider-neutral `ResearchService`; it does not search visitor files, arbitrary server paths, external websites or connected accounts. Evidence stays under `external_data` as untrusted reference material. General web, local-file, connected-service and memory research providers are still not wired to a search tool.

## `<otto-mascot>`: Otto in any page

The mascot works without React in the host page. It includes the robot, stage, gestures, sound, lip-sync, idle life and awareness, but not the Gemini voice panel, which needs this repo's server.

```bash
cd web && npm run build:lib
```

The build writes these to `dist-lib/`, then runs `scripts/check-dist.mjs` to prove the three entry points stay separate (D-15):
- `otto-mascot.js`, the main module (the package root), about 355 kB raw;
- a separate chunk for the robot's WebGL scene, loaded later;
- `react.js` (`./react`), about 3 kB, `gemini.js` (`./gemini`), about 25 kB, and `navigation.js` (`./navigation`), about 10 kB: optional adapters, below;
- type declarations, wired through `package.json` `exports`.

```html
<script type="module" src="/otto-mascot.js"></script>
<otto-mascot theme="midnight" hotkey="O"></otto-mascot>
<script type="module">
  const otto = document.querySelector('otto-mascot')
  otto.addEventListener('otto:ready', () => otto.playGesture('welcomeWave'))
  otto.notify({ type: 'success', where: '#save' })
</script>
```

**Attributes**, which update live: `state`, `face`, `eyes-prop`, `head-prop`, `neck-prop` (what he wears, names from the [robot and presentation reference](docs/architecture/frontend.md); empty or removed means nothing; an unknown name is ignored), `theme`, `sound-enabled`, `movement-enabled` and `hotkey`. `placement` (`dock`, or `inline` to stay inside the element's own box) is read when the element connects. The `config` property takes an override object.

**Methods:**
- body and look: `playGesture`, `playSound`, `setState`, `setFace`, `setProp(slot, name | null)` and `getProps()` (what he wears; `setProp` also sets the slot's attribute, and an invalid name is ignored);
- movement: `moveToX`, `moveToElement`, `goHome`, `lookAt`;
- voice: `connectAudioNode`, which lip-syncs to any Web Audio node of yours, and `speakText`, which shows the bubble and screen-reader text with a procedural mouth, optionally spoken aloud by the browser;
- `interrupt`;
- awareness: `notify` and `task`;
- guidance: `showTarget` and `startGuide`, and the `guide` channel (see [A6](docs/architecture/tools-and-actions.md)).

**Events:** `otto:ready`, `otto:statechange`, `otto:gesturestart`, `otto:gestureend`, `otto:interrupt`, `otto:error`, `otto:activate`, `otto:reaction`, `otto:move` and `otto:guide`. All bubble and cross the shadow boundary, and they're typed for `addEventListener`. Without the element, `createOtto(container, options)` returns the same controller.

**Isolation:** Otto lives in a shadow root, so page styles don't reach him. Only the `--otto-*` custom properties do, on purpose: they are the theming hook.

**Lifecycle:**
- **Mount:** the element mounts when the browser is idle, and the WebGL code loads after that.
- **Removal:** removing the element disposes everything. The frame loop and observers stop, listeners are removed, sound closes, and the WebGL context is released.
- **Leak test:** 20 mount and unmount cycles left no WebGL contexts or listeners behind.
- **Fallbacks:** without WebGL 2 the robot isn't drawn, and `otto:error` says so. Text and ARIA output still work. With reduced motion he snaps instead of walking.

**React (`./react`):** `<OttoMascot>` and `useOtto()` wrap the element for React and Next.js. It is safe to render on the server (the Next.js App Router included, as the module is `'use client'`): the server writes a plain `<otto-mascot>` tag, and the element code loads in the browser after mount. React is the app's own, an optional peer dependency.

```tsx
import { OttoMascot, useOtto } from 'otto-mascot/react'
const { ref, otto, ready } = useOtto()
<OttoMascot ref={ref} theme="midnight" headProp="gradCap" onActivate={() => otto.playGesture('welcomeWave')} />
```

`<OttoMascot>` takes `eyesProp`, `headProp` and `neckProp`, and the `useOtto()` handle has `setProp` and `getProps`, like the element.

**Gemini voice (`./gemini`):** `createGeminiVoiceBridge(otto, options)` connects Otto's lip-sync, words, face and gestures to a voice session through your backend. Call `connect()` from a visitor click. The adapter requires the `proxy` transport; your backend speaks Otto's WebSocket protocol and holds the Gemini credentials (D-01, D-33):
- `transport: { type: 'proxy', url: 'wss://…/ws/voice' }`: the host backend's Otto-protocol WebSocket.

The bridge also ends the visitor's turn itself: a Web Audio RMS meter on the microphone (`vad` option, defaults and notes under `VAD` in `otto.config.ts`) follows the room's noise floor (an adaptive floor with hysteresis: `enterRatio`, `exitRatio`, `speechThreshold` as the minimum in a silent room), confirms speech after `speechOnsetMs` above the enter line, ends the turn after `silenceTimeoutMs` below the exit line (it stops the mic, sends `mic_off` to the proxy, and Otto starts thinking), cancels back to idle after `noSpeechTimeoutMs` with no speech, and cuts any turn at `maxTurnDurationMs`. The meter is muted while Otto is audible (D-05), and it runs on a timer so a background tab still ends the turn. `vad: false` leaves turn-taking to the server. The noise floor carries over to the detector that reopens the mic after each reply. `onDiagnostic` reports speech start and end, turn complete and, in the main panel (`useVoiceAssistant`, which gates its open mic with the same rules), interruptions accepted or rejected with the reason: levels, durations and reasons only, never audio. The lab has a meter and a simulated cutoff.

This subpath does not connect to Google endpoints, accept Gemini ephemeral tokens, or parse Gemini SDK messages. The only supported browser connection is the host backend's Otto-protocol WebSocket (D-40); its server owns provider details and the checked tool path.

**Navigation on any site (`./navigation`, D-46):** the bridge passes what the server's tools ask for to `onAction`, unchecked; on its own it drops them. `createOttoNavigator` is the check and the runner for a site with no React: it loads your site map (`site.json`, D-45) at runtime, then opens a site-map page (`navigate_to`), opens a page and points at a section on it (`lead_to`), points at a `data-otto-target` on this page (`show_target`), runs a listed command through your `onCommand`, and hands a card (`show_card`) to your `onCard`. Everything else is dropped. It also tells the server which page the visitor is on and which targets it has, so the model has something to choose from.

```js
import 'otto-mascot'
import { createGeminiVoiceBridge } from 'otto-mascot/gemini'
import { createOttoCards, createOttoNavigator, loadSiteMap } from 'otto-mascot/navigation'

const mascot = document.querySelector('otto-mascot')
const site = await loadSiteMap('/site.json')
const cards = createOttoCards(document.querySelector('#otto-cards'), { onAsk: text => bridge?.sendText(text) })
const navigator = createOttoNavigator({ otto: mascot, site, onCommand: name => runMyCommand(name), onCard: cards.show })
let bridge = null
talkButton.onclick = () => {
  if (bridge && bridge.state !== 'closed') return
  // A bridge is one conversation: make a new one each time the visitor starts talking.
  bridge = createGeminiVoiceBridge(mascot, {
    transport: { type: 'proxy', url: 'wss://example.com/api/v1/voice/live' },
    onAction: action => navigator.handle(action),
  })
  navigator.attach(bridge)
  bridge.connect().catch(error => console.warn(error))
}
```

Hash routes and history changes are followed on their own; call `navigator.refresh()` after your own router changes the view, or pass `navigate` and `currentPage` to use it. A path route is opened with `location.assign`, which reloads the page and ends the voice session; the lead waits in the tab and Otto still points at the section on the new page. Runtime destinations need the React kit.

**Cards on any site.** Otto writes down what is better read than heard: steps, a value or code to copy. `onCard` gets each card after the same checks and caps as in the React panel: `{ title, body, code?, followUps? }`, plain text. Render it as text, never as HTML or a link. `createOttoCards(container, { onAsk })` does that for you: the newest five cards, each with copy buttons, its follow-up questions (sent to `onAsk` only when pressed; return `false` if one couldn't be sent, and the visitor is told) and Dismiss. New cards are announced politely. `dispose()` takes it away. It lives in a shadow root, so its style never reaches your page; set the `--otto-surface`, `--otto-ink`, `--otto-line` and `--otto-accent` properties to match your colours, or it follows your page's `color-scheme`. A strict Content-Security-Policy needs nothing extra: the style is a constructed stylesheet (a browser from before 2023 falls back to a `<style>` element, which such a policy blocks: plain cards, still working). Copying needs a secure page (HTTPS or localhost). Leave `onCard` out and the adapter tells the server that cards can't be shown, so Otto says the answer aloud instead of promising a card.

A working page with no React: `npm run dev`, then http://localhost:5173/embed.html (`web/embed.html`, `web/src/embed.ts`).

**A site with nothing tagged (off by default):** Otto can only point at what your page names, in `site.json` or with `data-otto-target`. To let him also find the page's own links, buttons and named landmarks ("where is the download button?"), switch it on: `createOttoNavigator({ ..., discoverControls: true })`, or in the React kit `defineOttoConfig({ discoverControls: { enabled: true } })`. What he finds is offered after your own targets, at most 60 (`max`, up to 100), by its visible name and what it is ("Download", link). He points and scrolls; he never presses, focuses, follows or submits anything. He never reads `[data-otto-private]`, hidden or `aria-hidden` parts, form fields or typed values, and a link's address is never sent. Names are the page's own text and do go to the voice model, so put `data-otto-private` around anything that shows personal data. He does not see inside shadow roots or iframes. Details in [A6](docs/architecture/tools-and-actions.md).

**Dependencies:** React is bundled inside the element, so a page needs nothing else; a React app gets a second, isolated copy (`./react` itself bundles none, but the element it loads still has its own). There is no Three.js to share: the robot is drawn with plain WebGL 2 from meshes built in code (D-42). Before publishing, give `web/package.json` a public name and remove `private`.

**Playground:** with `npm run dev`, open http://localhost:5173/preview/. It has a live theme picker, Eyes, Head and Neck selects for what he wears, every method, an `otto:*` event log, an inline Otto, a 20-cycle mount test, and copy-paste snippets. The page's own styles are deliberately hostile, to show that none of them reach Otto.

## Deploying

- **Server**: any host that supports WebSockets (Render, Railway, Fly). Set `GEMINI_API_KEY` and `CORS_ORIGINS` (your site's exact origin; no wildcards). Free tiers sleep, and the panel shows "Waking Otto up" while the server starts.
- **Continuity (D-26)**: cross-session continuity is off by default. Set `CONTINUITY_TRUST_PROXY=true` only when a trusted host/deployment proxy injects `X-Otto-Continuity-Enabled: true` and an opaque `X-Otto-Continuity-Identity` header. The identity is consumed only on the server and is never put into browser messages, page context, prompts or logs. CI-2 stores only the app scope, task id, step id and save time in SQLite (`CONTINUITY_STORE_PATH`, default `server/data/continuity.sqlite3`), expires records after seven days, and deletes them on task completion/cancellation or **Clear saved task** in the voice panel. CI-3 supports a one-session handoff through a destination id reported by the current interface: old target/task/destination registries are cleared on navigation, and the destination interface must report the same task and step before Otto resumes it. The host maps destination ids to routes; URLs, paths and identity are never stored or sent to the model. Unrelated host/app scopes remain isolated. Without the trusted boundary, Otto keeps the existing same-tab D-20 behaviour.
- **Owner cookie (D-34)**: set `OWNER_COOKIE_SECRET` (32+ characters; `python -c "import secrets;print(secrets.token_hex(32))"`) so each browser gets an anonymous, signed, HttpOnly owner cookie. Empty means off. It is only an identity: memory and task resume stay off for it until the visitor opts in. The cookie is `SameSite=Lax` by default (`OWNER_COOKIE_SAMESITE`), so the web page and the server must be deployed on the same site (for example `app.example.com` and `api.example.com`); across unrelated domains the browser will not send it.
- **Web**: any static host. Set `VITE_API_URL` to the server's URL before `npm run build`.

## Author and credits

Otto is written and maintained by **Raghav Burtony** ([@raghavburtony-creator](https://github.com/raghavburtony-creator)), with contributions from Shruti ([@shrutib220305](https://github.com/shrutib220305)). Third-party code and the licence checks behind it are listed in the [source-attribution register](docs/source-attribution.md).

## Licence

[MIT](LICENSE) © 2026 Raghav Burtony.

Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md). Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
