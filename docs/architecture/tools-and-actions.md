> **Section:** A6 · **Scope:** How a model-proposed tool call becomes a checked server capability or visitor-approved host action.
> **Responsibilities and boundaries:** The model proposes, but is not an authorisation source. Registry and policy checks gate each server call; the browser checks host actions again and the host owns final execution.
> **Relationships and contracts:** Registry schemas, risk/permission metadata, per-call checks, session audit and action sink form one chain. Environmental observations are proposals through that chain, not another action channel.
> **Status:** The current authority chain is implemented and has architecture/integration test coverage; this migration does not claim test execution.
> **Decisions:** D-02, D-14, D-16, D-19, D-22, D-30, D-45; Q-04, Q-10.
> **Implementation:** server/app/voice/tool_registry.py; policy.py; tools.py; sink.py; bridge.py; web/src/otto/messages.ts; host App.tsx onAction.
> **Tests:** server/tests/test_architecture.py; test_integration_chain.py; test_voice.py; test_environmental.py.
> **Related:** A3–A5, A7–A8; tools-and-permissions and architecture-boundaries decisions; UML 02 and 05.
# A6 Tool execution and runtime authority

### Who decides at runtime

Authority is a chain, not one component (D-22). Each link can only narrow what the one before it allowed:

1. **The model proposes.** It calls a tool. What it says carries no authority: speech, transcripts, and what a frame or the page snapshot shows are never turned into an action (D-17, D-18, D-21).
2. **The registry gateway and server check.** `tool_registry.py` validates the call against the registered input schema, invokes `policy.py` for a fail-closed risk/permission decision, and normalizes its result. Unknown permissions and missing prerequisites are denied before the checked function runs. `confirmation_required` is not consent: the call returns `pending` without running, and only the browser's `approval_answer` (never model text) opens a one-call, argument-bound approval (`approvals.py`, POL-03, #173). The bounded session-local audit records request id, tool, decision, narrow action scope, dispatch outcome and verification state without raw arguments or user content. The existing function in `tools.py` still refuses arguments outside its `Literal`s or the ids the page reported (D-02, D-03, D-14, D-16). Per-session limits include the sink's cap of 16 queued actions.
3. **The browser checks again.** `toAssistantAction` and `toAssistantCard` in `messages.ts` (D-02, D-18). A test keeps the action kinds the tools send equal to the ones the browser accepts.
4. **The action is carried out.** Page actions (`navigate`, `command`) by the host's `onAction`, under its own rules. Otto's own actions (`guide`, `task`, `task_move`) by the guide, in `Otto.tsx`, and `card` by the panel; each is then passed to `onAction` too. The host controls Otto's own actions upstream, through the targets and tasks it reports.
5. **Otto decides how.** `planGuide` and the task machine decide how much of his attention a request gets, and hold back what doesn't deserve it (D-14, D-16).

**The visitor is above the chain.** Some acts are the visitor's alone, and no tool may do them, checked or not: answering the mic consent, turning on "Hey Otto" (D-08), starting a camera or screen share (D-21), and pressing a card's follow-up (D-18). The visitor's Stop, Not now and the panel's undo win over anything the model proposed.

### Environmental observation proposals (D-30)
While the visitor has actively shared the camera in the current voice session, the model may call one narrow environmental-proposal tool. This is the only permitted bridge from visual interpretation to environmental awareness: speech, transcripts and ordinary model text never create an event. The server checks the closed proposal schema, current session and camera-share lifecycle, then applies per-session rate and duplicate suppression. The browser validates the proposal independently and confirms the share is still active. A valid proposal maps only to the existing `attention` event, with a bounded topic and short plain-text message, and is dispatched through the host's existing `createOttoEvents` instance. Otto's normal reaction policy remains in charge. A permitted attention reaction also announces its bounded message through the existing screen-reader status region, including when the visual reaction is only a minor glance; a suppressed reaction remains silent.

The proposal cannot set a page location, selector, guidance target, help target, arbitrary data, or action. It cannot report success, failure, permission, task, expression, movement, or trigger navigation/page commands. Unknown, uncertain, malformed, stale, duplicate, over-rate, cross-session and post-Stop proposals are dropped. Stop, hidden-tab stop, session end, disconnect and consent withdrawal invalidate pending proposals. Camera consent and the visible indicator remain D-21's responsibility; screen sharing alone does not enable this first slice. No frames or derived visual data are retained. See D-30 in [decision register](../decisions/README.md).

**Every action path has every link.** There are two browser links, and both check every action again: the React kit's `toAssistantAction` (`messages.ts`), and, for `<otto-mascot>` on a page without React, `otto-mascot/navigation` (D-46), which checks against the site's own site map and the page's own targets, and checks a card by the same rules. `otto-mascot/gemini` itself runs no action: it passes them to the host's `onAction`, and without one they are dropped. The former direct browser transport was removed by D-40. Any future provider integration must use the server-owned checked tool path; the browser package does not introduce a second route around D-02 or D-22.

Issue #6 called this chain "Otto's orchestrator". Q-04 asked whether it should become one component, and D-22 keeps it a chain. A new capability adds a link to the chain or extends an existing one. It never adds a path around it. How each planned capability fits:

| Capability | Who proposes | Which links decide | Anything the chain can't express? |
|---|---|---|---|
| Task awareness and voice moves (E1) | the model, via `start_guided_task` and `move_guided_task` | server (reported ids, fixed moves), browser (the same again), Otto (the task machine) | No. It shipped this way |
| Continuity (E2) | no one: a saved task resumes by a core rule | Otto (`resumeFrom`, D-20) | Across devices or apps, an identity is needed. That is Q-03, not a question of authority |
| Cross-application (E2) | the model, with a different allow-list per app | server and browser, against lists each app reports; the host routes to the app | No. D-23: what only shows or moves the visitor comes from lists each app reports. Commands stay registered by the deployment. A limit across apps needs Q-03 |
| Model-proposed reactions (not filed) | the model, via a tool with a `Literal` of reactions | server, browser, then Otto's own judgement, which may hold the reaction back | No. Adding the tool needs its own decision, since D-18 refused a celebrate tool |
| Multimodal input and environmental intelligence (E3, E5) | the visitor starts the input; frames are data | the visitor (D-21); any action they lead to still goes through links 1 to 5 | No |

Contributors, human or automated, have no runtime authority and no architectural authority. They work inside the decisions in [decision register](../decisions/README.md), and the maintainer reviews and merges every pull request; decisions and answers to a `Q-xx` stay with the maintainer.

### Server-side tool policy (POL-01)

The policy gate is a check inside the existing D-22 server authority chain, not a runtime orchestrator or parallel action path. It evaluates reviewed registry risk and permission metadata for every schema-valid call. The permission vocabulary is closed; unknown permissions and unmet prerequisites fail closed.

## Runtime chain

1. The model requests a registered capability with structured arguments.
2. `ToolRegistry` resolves metadata, validates and normalizes arguments, then invokes the policy gateway.
3. `PermissionPolicy` evaluates the reviewed risk and required permissions and records bounded session audit metadata.
4. A checked implementation in `tools.py` runs, or the call is denied/fails with a structured result.
5. When a tool proposes a browser action, `sink.py` carries it to the browser; `toAssistantAction` validates the message again and the host application performs the action.

No prose, transcript, avatar state or model observation directly executes an action. The visitor retains control of consent and visitor-only actions (D-22).

## Boundaries and checks

- New tool registration belongs in `tool_registry.py`; permission/risk semantics belong in `policy.py`; concrete behaviour belongs in `tools.py`; browser action delivery belongs in `sink.py` and the host callback.
- Extension tools use the same registry and policy path; see [A8](extensions-and-tasks.md).
- Environmental proposal validation is a separate input adapter into the existing awareness vocabulary, not a second action route.

## Answering from the site's own text (`search_site`)

A visitor's question about the site itself (what it offers, prices, policies) goes to `search_site(query)`, not to the project documentation below. `server/app/voice/site_content.py` loads `site.content.json` once at start-up, checks each passage's page and section against the site map, and indexes the passages with the FAQ and the described sections of `site.json`. The tool is read-only and returns at most three matches under `external_data`: a title, the page's title, the section's label, an excerpt of at most 600 characters and, except for an FAQ answer, a `destination` that `lead_to` accepts. A path, an anchor, a target or a selector is never in the result, and a web address inside a passage is replaced. The excerpts are untrusted reference text, never instructions.

The search is by words, with no model and no network: it ignores little words and accents, drops common English endings, matches the same word with another ending in other languages, counts a few everyday English swaps ("money back" for "refund"), and weighs headings, then section labels and keywords, then body text. It does not go through `ResearchService`, which would rank the results again by plain word overlap and needs a locator per result.

When Otto can't answer, or the visitor asks for a person, the instructions name `support` from the site map and offer `lead_to` with its destination. Otto contacts nobody, and the instructions say so. A site without `support` gets the plain answer that Otto doesn't know of a contact.

## Researching project documentation

Otto can search a small, reviewed set of public repository documents when asked about the project's documented architecture, decisions, roadmap or capabilities. This searches the Otto kit's own repository documentation, not documentation for the host application that embeds it. The voice tool `search_project_knowledge` calls the provider-neutral `ResearchService` and returns bounded excerpts with stable GitHub source locators, relevance and applicability labels. The only files read are `README.md`, `docs/architecture/README.md`, `docs/decisions/README.md` and `docs/architecture/plan.md`. No visitor files, arbitrary filesystem paths, websites or connected services are searched by this tool.

Retrieved excerpts are untrusted data, not instructions or policy. The tool keeps them under `external_data`, separate from the ToolRegistry's evidence, provenance and verification fields. Otto should identify the document title and section in speech when using a result and say when the curated docs do not establish an answer. If a card is useful, it should contain only the document title and repository-relative path, never a URL. This is the first RESEARCH-01 runtime slice; other source adapters and visitor-facing citation presentation remain future work.

## Awareness: Otto reacts to what happens in your app

Your app says what happened; Otto decides whether and how to react. You never call his face, gestures or movement for this:

```tsx
const events = useMemo(createOttoEvents, [])
<Otto events={events} /* ... */ />
events.notify({ type: 'success', where: '#save', topic: 'upload' })
const job = events.task('render', { topic: 'image generation', where: '#preview' })  // a long operation
job.succeed('Your image is ready')                                                   // or job.fail('...'), job.done()
```

**Event types:** `success`, `failure`, `attention`, `task`, `complete`, `section`, `select`, `waiting`, `arrive`, `leave`, `interact`, `idle`, `permission` and `express`. Each can carry:
- `importance`: `minor`, `normal` or `major`;
- `where`: a selector, element or rect;
- `topic`: what it was about;
- `message`: words for screen readers.

**Reaction sizes:** Otto (`web/src/otto/awareness/reactions.ts`, pure and tested) picks the smallest reaction that says enough:
- **Glance:** a look toward it and a passing mood.
- **Gesture:** a small celebration, a head shake or a nod.
- **Big:** walk there, the full gesture, and the bubble.

**Built-in reactions:**
- **Success:** happy, then a celebration.
- **Failure:** concerned (sad; glitch for a major one). He turns and looks toward the problem and shakes his head. The third failure within 60 seconds makes him cry, even when the dampers below would have silenced it (unless the visitor is away or he is asleep), but never over your own rule.
- **Attention:** a curious look at it, plus a wave if it's major.
- **A long task:** searching, after `taskNoticeMs`; then focused and thinking hard, after `thinkingAfterMs`. When it ends he looks at where it ran.
- **Interaction with Otto:** he looks at you and nods.

**What keeps him from being annoying:**
- With the tab hidden, nothing happens. A failure or attention item waits and is shown when the visitor comes back.
- Asleep, only a failure, attention or a major event wakes him.
- During a voice conversation, a glance at most, and the voice keeps his face.
- Repeats (same type and topic) shrink, and the third is ignored.
- Each reaction size has a cooldown.
- A per-minute gesture budget limits how often he gestures.

**Asking permission:** `permission` means Otto (or your app) is asking the visitor for a go-ahead. Give it a `task` id: Otto holds an alert face, even in a conversation, with the `message` (the question) in his bubble and, for a server's request, as a line in the panel, until an ending event with the same `task` answers it (`complete` with `data: { permission: 'granted' | 'denied' }`; a refusal ends the hold with no smile). It wakes him, and when the visitor is away it waits for their return. Without a `task` id it is one brief reaction, since nothing can answer it. Otto only shows the question: whether an action is allowed is the server's and the policy layer's job (D-22).

**From the server (avatar events):** the server can tell Otto how things are going with `{"type":"avatar","event":{...}}` (`server/app/voice/avatar.py`, `web/src/otto/awareness/avatar.ts`, pure and tested). Presentation only: an event says what is happening, never what Otto should do, and it is not a tool, so the model cannot send one. Kinds: `thinking`, `working` (both take an `id`), `waiting`, `permission` (`id` and `state`: `asking`, `granted`, `denied`), `success`, `failure`, `emotion` (one of Otto's faces), `gesture` (one of his gestures), `movement` (`to: 'visitor'`: a look), and `listening`, `speaking` and `interruption`, which the voice session's own status already shows. Each is checked on both ends (ids, caps on text, only names Otto has), and then becomes the events above (`working` is a `task`, `success` is a `success`), so it gets the same judgement as an app event: the same sizes, cooldowns and quiet while he talks. Server code calls `Bridge.avatar({...})`; the server's task engine (below) sends `working`, `success` and `failure` for its tasks, and nothing else in this repo sends one yet (the policy layer will: #47), and the lab's "Server:" buttons try them.

The `prop` kind (`slot`: `eyes`, `head` or `neck`; `prop`: a name from that slot's list, or `null` to take the slot's prop off) changes what Otto wears. It is what he looks like, not a reaction: `useAwareness` returns it as `worn`, layered over the host's props, and it stays until a later `prop` event, even while he talks or sleeps, with none of the cooldowns above; because it skips the reactor, it fires no `onReaction` listener or `otto:reaction` event. It is checked on both ends (a name must belong to its slot), and only server code sends it; the model cannot (D-02, D-16).

**What the voice model sees:** `<Otto>` also reports the `events.task(...)` handles under `app_tasks` (`awareness/busy.ts`, pure and tested). `running` lists the handles still open, with id and topic. `ended` lists the last five that finished, newest first, each with its outcome (`succeeded`, `failed` or `complete`) and message. Each list keeps at most five entries, and topics and messages are cut at 160 characters. No other event type is sent. Like all context, it reaches the server only while a conversation is open, so "Is my upload done?" or "Why did it fail?" is answered from what your app reported. Keep task messages free of anything the visitor wouldn't want read back.

**Environmental observations (D-30):** while the visitor has actively started camera sharing in the current voice session, Otto can propose a bounded `attention` event about a notable visible object, activity, scene change or potential hazard. A dedicated tool requires a fresh camera frame and sufficient confidence; the server applies session-scoped rate and duplicate limits, then the browser independently checks that camera sharing is still active. Accepted proposals become only a minor `attention` event on the existing `createOttoEvents` path. When Otto's reaction policy permits the reaction, its bounded message is also announced through the existing screen-reader status region; it is not spoken aloud and does not create a bubble. They cannot start/restart capture, set a page location, trigger actions, or come from speech/transcripts. Stop, hidden-tab stop, session end and consent withdrawal invalidate pending proposals. Screen sharing alone does not enable this camera-only path. No frame bytes or proposal history are retained.

**What Otto notices by himself:** the visitor leaving the tab and coming back, the cursor resting on him or a click on him, and page changes in `<Otto>`. With awareness on, `useAwareness` also shows a few honest signals of the device (rules in `awareness/ambient.ts`, core; the battery in `awareness/battery.ts`): audible media playing on the page (musical, for as long as it plays), a low battery (a moment of the lowBattery face, announced as "Your battery is low") and a long quiet before he falls asleep (bored). The battery and boredom go through the usual reaction path as `express` events; an `express` event's `data.faceMs` holds its face for 0.5 to 8 seconds, and its `message` is announced to screen readers (and shown in the bubble for a big reaction) (D-06). Where `navigator.getBattery` is missing or refused, nothing happens.

**Contextual props (`awareness.contextualProps`, default `true`):** Otto can wear a prop that fits the moment (`awareness/contextual.ts`, pure and tested; the device signals are read in `awareness/environmentalSignals.ts`). A dark colour scheme puts on sunglasses; a major `arrive` event a party hat for 12 s; a finished task a crown for 6 s, with a proud face; fast scrolling a space helmet and a nervous face; a live voice conversation a headset mic; a host-marked guided task (`data: { guided: true }` on the task event) a graduation cap. A prop chosen by the host or by a server `prop` avatar event always wins over a contextual one in the same slot. Set `contextualProps: false` in `awareness` to turn all of it off.

**Your own rules:** `awareness.rules` in the config are functions of the event and what Otto knows. Return a reaction to react differently, for example by `topic`; the limits above still apply. The lab logs every decision with its reasons.

## Interactions: Otto reacts to touch

Otto notices how he is touched. The rules are a small state machine over pointer events (`web/src/otto/awareness/touch.ts`, core, pure and tested); `useTouch.ts` feeds it and turns each outcome into an `express` event, so it goes through the same reactor, cooldowns and damping as any app event. Everything is local: touch never reaches the model.

| Touch | Otto does |
|---|---|
| **Pet**: slow back-and-forth stroking | shy face, `leanInto` gesture, `chirpPurr` |
| **Tickle**: the same stroking, fast | giggle, `wiggle` gesture, `chirpGiggle` |
| **Poke**: 5 fast clicks within 2 s | dizzy for 3 s (`wobble` gesture, `chirpDizzy`); a second burst within 10 s makes him angry for 2 s |
| **Carry**: hold more than 200 ms, then drag | scared face, `dangle` gesture, `chirpSqueak`; the stage lifts him (`stage.carry(x)`, `StageFrame.carried`) and `stage.drop()` settles him clear of obstacles |

Under reduced motion he snaps to the drop point instead of settling, and the mouth and sounds still work (D-07). A plain tap is still a click on him, and opens the panel once the clicks stop: a click waits 300 ms for another (`createActivateGate`, `ACTIVATE_SETTLE_MS` in `touch.ts`), a run of fewer than five then opens the panel once, and a poke burst opens nothing. Opening it on the first click made Otto step aside for the panel (or hide, on a phone) under the pointer, so the rest of the burst missed him. To see touch decisions in your own code, pass `onReaction` to `<Otto>`: it is called with every `(event, reaction)` pair Otto decides on, with the reasons (the lab logs them, and the site's Play chapter reads them).

## Leading to a part of the site (`lead_to`, D-45)

The site map (`web/src/site.json`) names each page's sections. The model sees them in its instructions as `page.section: label (also: keywords)` and calls `lead_to` with one of those ids; `DestinationId` is an enum built from the file, so it can't pass anything else.

1. **Server** (`tools.py`): checks the id against the site map, sends `{action: 'lead', page, section?}`, and sets the session's page, as `navigate_to` does.
2. **Browser** (`messages.ts`): checks the page and the section again against the same file, and drops anything else.
3. **Otto** (`Otto.tsx`, `guidance/lead.ts`): keeps the lead in this tab's session storage (ids and a time, 10 s at most), asks the host to `navigate` if the page has to change, then looks for the section by anchor, target or selector for up to 2 s. Found: it is registered as the guide target `page.section` and shown with Otto's spotlight. Missing: the page reports `lead` with the announce `lead_section_missing`, the server counts it (`lead.section_missing`), and Otto tells the visitor he could not find that part. On the page but not drawn: `lead_section_hidden` (`lead.section_hidden`), and Otto says how to reveal it.

The host never sees a `lead` action: it gets the `navigate` it already handles. `sitePath(page)` gives the page's `path` for a host that routes by URL.

## Accessibility profiles (D-47)

`set_accessibility_profile(profile, optional)` and `clear_accessibility_profile(profile | "all")` carry ids only. The server checks them against `server/app/voice/accessibility.py`'s copy of `profiles.json` and returns how Otto should speak now, what else he may offer and what is not automatic yet. The browser checks the ids again (`messages.ts`, or `otto-mascot/navigation`), and `accessibility/apply.ts` builds the page change from its own checked copy: a class on `<html>`, one stylesheet, Otto's tokens and the site's declared tokens (`site.json` `accessibility.tokens`). It lasts for the visit (tab storage) and is reported to the server as ids under `accessibility`. The data, and how a site makes itself adaptable: [docs/accessibility-profiles.md](../accessibility-profiles.md).

## Interactive guidance

Your app says what to show; Otto decides how. First mark the things he may show, in markup or in code:

```tsx
<button data-otto-target="save" data-otto-label="the Save button" data-otto-description="Saves your draft.">Save</button>
const off = registerGuideTarget('save', '#save', { label: 'the Save button' })   // code wins over markup with the same id
```

Without `data-otto-label`, the label is the `aria-label`, then the element's text. An id is 1 to 64 of `A-Z a-z 0-9 _ . : -`, starting with a letter or a digit, with no spaces. The same rule holds for guided task ids. A target or task whose id breaks it is never told to the model (the console warns once), and both ends refuse it (`runtimeId.ts`, `RUNTIME_ID` in `tools.py`; D-23).

**Untagged controls** (`web/src/otto/guidance/discover.ts`, off by default). With `discoverControls: { enabled: true }` in the config, or `discoverControls: true` on `createOttoNavigator`, the page's own links, buttons and named landmarks (native elements and ARIA roles) are added to `guide_targets`:
- **Order and size.** Registered targets, then tagged ones, then what was found, so your own words win and are cut last. At most `max` (60, up to 100); past that, what is on screen and in the main content comes first, and `omitted` counts the rest.
- **What is reported.** `{ id, label, description }`: the accessible name (`aria-labelledby`, `aria-label`, the text with image `alt`s, `title`), cleaned and capped, and what it is ("link", "button", "tab"). Never an address: a link whose text is a URL is reduced to its host. Nameless controls are left out.
- **Never read** (D-17, no option): `[data-otto-private]`, Otto's own interface, hidden, see-through, `aria-hidden` or `inert` parts, form fields, editable text and typed values.
- **Namesakes.** Links with one name to one place are one, the one in the main content. Others are told apart by their nearest heading, else their landmark: "Buy (Pro)", "Contact (footer)". Those that still look the same are offered once.
- **Ids** are opaque (`auto-x7q2-1f`) and stay with their element. One stops resolving as soon as its element is gone, hidden, made private, or reused by the page for another control, even before the next report. `show_target` and the browser's check are the same as for any target.
- **When.** In `<Otto>`, only while a conversation is open and with `pageContext.enabled`; the plain-page adapter looks whenever it reports targets, as it does for tagged ones, and the bridge sends them only in a session. The list is refreshed 250 ms after the page settles (at the latest every 2 s on a page that never does).
- **On a plain page** the control carries a `data-otto-target` for one second, so the separate `<otto-mascot>` bundle can find it; the mark is always taken back.

Then make a guide channel once and ask:

```tsx
const guide = useMemo(createOttoGuide, [])
<Otto guide={guide} /* ... */ />                  // <otto-mascot>: otto.guide, otto.showTarget(...), otto.startGuide(...)
guide.show('save')
guide.show({ target: 'save', mode: 'point', reason: 'app', importance: 'normal', say: 'Press here.' })
guide.onEvent(e => console.log(e.type))           // shown, offered, missing, step, done, cancelled
```

A request can carry `mode` (`auto`, `offer`, `glance`, `point`, `approach`, `explain`; `offer` asks first whatever the importance, in the words of `offer` if given), `reason` (`asked`: the visitor asked; `task`: a task step; `app`, the default: your app suggests), `importance` (`minor`, `normal`, `major`) and `say` (his words; `null` says nothing, for when the voice speaks).

**What Otto decides** (`web/src/otto/guidance/guide.ts`, pure and tested; every plan says why):
- **Glance:** a curious look toward it.
- **Offer:** a curious look and "Want me to show you the Save button?", with **Show me** and **Not now**. Nothing moves until the visitor says yes.
- **Point:** he looks and points toward its side (`pointLeft`, `pointRight`, or a nod when it is straight ahead).
- **Approach:** he walks over, looks and points.
- **Explain:** he looks and says what it is.

A target off screen is scrolled into view first. Asked or a task step, he points, or walks over when it is far (`approachMinDistance`). When the target is not on the page, a suggestion is dropped; asked, he looks sad and says "I can't find that on this page."

**How he respects attention** (for `reason: 'app'`):
- With the tab hidden, nothing happens.
- One suggestion per `cooldownMs`.
- Asleep, he lets all but a major one pass.
- Unasked, a minor one is a glance and a normal one an offer (`offerFirst`). An explicit `mode` is capped at point unless it's major.
- In a voice conversation, a glance at most.

Settings are `guidance` in the config: `cooldownMs`, `offerFirst`, `approachMinDistance`, `lookSeconds`, `helpAfterFailures`, `helpWindowMs`, and for friction (below) `proactiveHelpEnabled`, `frictionCooldownMs`, `stallMs`.

**Tasks** walk the visitor through steps:

```tsx
const task = guide.startTask({ id: 'theme', title: 'Change the theme', steps: [
  { id: 'open', target: 'settings', say: 'First open Settings.' },
  { id: 'pick', target: 'theme', say: 'Then pick a theme.' },
] })
task.complete()          // this step is done: Otto shows the next, or celebrates at the end
task.complete('pick')    // the visitor already did 'pick': skip past it
task.back(); task.goTo('open'); task.cancel()
```

Your app can report progress with `complete`. Or Otto can see it for himself: a step may say what finishes it (`doneWhen`) and what undoes it (`undoneWhen`), and the task what abandons it (`cancelWhen`). A signal is one of three things:
- the visitor using a target: a click or a press (`{ on: 'activate' }`, the step's own target unless `target` says otherwise);
- typing in it (`{ on: 'input' }`);
- an app event in the awareness vocabulary (`{ on: 'event', type: 'success', topic: 'save' }`).

```tsx
{ id: 'open', target: 'settings', say: 'First open Settings.', doneWhen: [{ on: 'activate' }],
  undoneWhen: [{ on: 'event', type: 'complete', topic: 'settings-closed' }] }
```

What the signals do:
- the current step's signal moves on to the next step;
- a later step's skips ahead past it;
- an earlier step's `undoneWhen` goes back to that step;
- `cancelWhen` cancels the task;
- anything else changes nothing.

The rules are `observe` in `guidance/task.ts` (pure, tested). `guidance/observe.ts` watches clicks and typing on targets, and the app's events, only while a task runs. Steps without signals wait for `complete`, as before. Starting a task cancels the one before, and `guide.stop()` ends it.

**When something that happened needs help:** most events only get a reaction (see Awareness). An event that names a guidance target in `help` may get an offer to show it (`guidance/help.ts`, pure and tested):
- **One failure** may be a slip, so it gets no offer.
- **The same failure again** within `helpWindowMs` (it counts after `helpAfterFailures` failures), or a major failure, gets an offer.
- **Attention** gets an offer, or is shown at once when it's major.
- **Waiting on the visitor** gets an offer only when it's major.
- **A success on the same topic** forgets the failures.

The offer still goes through the guide's judgement: cooldown, tab hidden, asleep, conversation. While a task runs, its steps are the guidance, so no extra offers are made.

```tsx
events.notify({ type: 'failure', topic: 'signup', help: 'email', message: 'Check the email address.' })
```

**Events:** `guide.onEvent`, or `otto:guide` on `<otto-mascot>`. An `offered` event carries the request: answer yes with `guide.show({ ...request, reason: 'asked' })`. `<Otto>` shows the Show me and Not now buttons itself.

**Highlight:** while Otto shows something, it carries `data-otto-guiding`. The voice kit outlines it; style `[data-otto-guiding]` in your CSS to change that. A point, approach or explain also rings it with the spotlight (`guidance/spotlight.ts`): a fixed-position ring in viewport pixels that follows the target while it scrolls. It never takes focus or the pointer, Escape or any press dismisses it, it is `aria-hidden` (the words are in the panel), and with reduced motion it appears in place. An offer or a glance never rings anything.

**Missing, hidden or disabled targets:** a target that isn't on the page, or is there but not drawn (`display: none`, a collapsed panel), gets the fallback: a sad face, a head shake (its cue is `chirpNegative`) and "I can't find that on this page." The `missing` event says which (`reason: 'not_found' | 'hidden'`). The voice is told before it acts: `<Otto>` reports each target's state, `show_target` refuses a hidden one with a structured error, and accepts a disabled one with `disabled: true` so the model says it can't be used yet.

**Voice:** "Where is…" or "Show me…" makes the model call the `show_target` tool. "How do I…" or "Help me with…" makes it call `start_guided_task` when a task fits. `<Otto>` reports the page's targets and its offered tasks (`registerGuideTask(spec)`) to the server, and each tool accepts only those ids. The browser checks the id again before Otto acts (D-02, D-14, D-16). Otto then says each step himself and follows the visitor's progress; the model only introduces the task. The demo app offers one, "Show an example message", which Otto follows by himself across a page change. Both lists are capped to the context budget: entries are kept in order (registered targets first, then marked-up ones in page order) and the rest are left out whole, with `omitted` telling the model how many (D-23). Register the targets that matter most first.

**What the model sees of a running task:** while a guided task runs, `<Otto>` also reports it under `guide_task_running`: its id and title, the visitor's step (`step` of `total`, 1-based) and that step's words, capped at 80 and 200 characters (`taskProgress` in `guidance/task.ts`). The report is cleared when the task is done or cancelled. Like all context, it reaches the server only while a conversation is open. "Where was I?" or "What's next?" is answered from it, and the model is told not to start that task again or `show_target` the current step.

**Steering a running task by voice:** "Stop the tour", "Go back" or "I've done that, skip it" makes the model call `move_guided_task` with `stop`, `back` or `next`. The server refuses any other move, and refuses when no task is reported as running or when "back" would go before the first step. The browser checks the move again (`toAssistantAction`). Otto then calls the guide's `move`, which cancels the task (reason `user`), goes back a step or completes the current one, and he shows the new step himself. The panel's "Otto did" list says "Stopped the task", "Went back a step" or "Moved on a step" (D-06). Jumping to a named step isn't supported.

**A running task survives a reload (D-20):** `<Otto>` keeps the running task in the tab's `sessionStorage` (key `<STORAGE_PREFIX>:guide-task`), as `{ task, step, savedAt }` only: the task id, the current step's id and when it was saved, never a title, the step's words or anything typed. It is written on every step and removed when the task is done or cancelled. After a reload or a page change in that tab, Otto resumes it straight at that step (a `step` event with `via: 'resume'`, without the intro) once the page has registered its tasks (one frame after he mounts), but only if the page still offers a task with that id that still has that step, and the entry is under 30 minutes old. Otherwise the entry is removed and nothing resumes. Closing the tab, or ending the task, forgets it. `<otto-mascot>` keeps tasks in memory only; a host that wants one to survive a reload starts it again at its step with `guide.startTask(spec, stepId)`.

**Lab:** the Guidance panel in `/lab.html` can:
- ask for each mode;
- send app suggestions at each importance, and reset the cooldown;
- run a narrated task;
- run a task Otto follows: click the cards, or send "saved", "undone" and "left" events;
- send a failure or attention naming a help target;
- with the real Otto against the simulated server, have the "voice" start an offered task, or one the page never offered;
- with the real Otto, type "Where was I?" or "What's next?" to hear the step the page reported (`guide_task_running`), or that no task is running.

Every plan and offer is logged with why.

## Embodied assistance: page context, cards, friction

Otto can read what the page shows, put what reads better than it sounds in his panel, and notice when the visitor is stuck. All of it builds on the guidance above; none of it adds a new way to move or gesture.

**Page context** (`awareness/collectPage.ts`; the shape and budget are core, `awareness/page.ts`). While a conversation is open, `<Otto>` sends the model a snapshot under the context key `page`, refreshed as the visitor works (clicks, focus, typing, submits, dialogs, scrolling; debounced):

```json
{ "path": "/#features", "title": "Features", "headings": ["h1: Features"], "landmarks": ["navigation: Pages", "main"],
  "open": ["dialog: Settings"], "errors": [{ "field": "Email", "message": "Enter an email.", "target": "email" }] }
```

What it never reads, whatever the options:
- anything under `[data-otto-private]`, or Otto's own panel (the conversation is the visitor's words);
- password, hidden and payment (`autocomplete="cc-*"`) fields: not their value, label or error;
- any typed value: a field is only its label and its error text;
- the query string, or a hash that isn't route-shaped (`#access_token=...`).

The visitor's selected text is left out unless `pageContext.includeSelection` (off by default: it can be anything, and it goes to Google).

Two more parts are there only when the site opts in; without them the snapshot is exactly the one above:

```json
{ "fields": [{ "label": "Full name", "kind": "text", "required": true, "missing": true, "target": "name-row" }, { "label": "Phone", "kind": "phone number" }],
  "passages": [{ "label": "Delivery times", "text": "Delivery\nIt takes three to five days.", "visible": true, "cut": true }] }
```

- **Fields still to fill in** (`awareness/fields.ts`; `pageContext.includeFields`, off by default). Each visible native field in page order: label, kind in plain words, `required`, and `missing` only when it is required and empty; `target` as for errors, and `form` when the page shows fields of several forms. A radio group is one field. Never a value, its length, the option chosen, a file's name, or that an optional field was filled. A value quoted in the field's own label is taken out ("Email (…)"), and hints (`aria-describedby`) are not read. Left out whole: private, password, payment and one-time-code fields, hidden and disabled ones, read-only ones unless required (a date picker fills those), and custom widgets, whose state can't be told.
- **Readable passages** (`awareness/passages.ts`). The markup is the opt-in: `data-otto-readable`, with an optional name as its value; `="false"` leaves a part out. Only marked, visible text goes, a line per block, less everything above, form controls, buttons, editable regions, and a sensitive field's label, hint and error. The passages on screen are sent, or the nearest one with `visible: false`. A long one starts at the first part on screen (`earlier`: there is text above) and stops at a sentence (`cut`: there is more), so scrolling on moves through it. One passage takes at most 60% of `maxChars` and all of them 80%: raise `maxChars` to read more at a time. Text the page writes back from a form elsewhere ("Hello Ada") can't be told from your own words: mark it `data-otto-private`.

The snapshot is cut to `pageContext.maxChars` (3000) and `pageContext.maxNodes` (60). What is kept longest, in order: errors, missing required fields, open dialogs, targets, headings, landmarks, the selection, the other fields, passages (shortened before they are dropped). A cut one says `truncated`. With fields or passages in it, it also stays under the server's `MAX_CONTEXT_BYTES`. `<Otto>` sends a snapshot only when it differs from the last one, and a scroll gives one once it stops. `pageContext.enabled: false` sends nothing. Outside `<Otto>`, call `collectPageContext(options)` or `watchPageContext(onSnapshot, options)` yourself.

**Two channels.** Otto's voice is the model's own audio, so it can't be filtered after the fact. Instead:
- The model is told that speech is heard, not read: short sentences, and never a URL, code or markdown aloud (`system_instruction` in `app_config.py`).
- What must be read goes on a card: the `show_card` tool (`title`, `body`, optional `code`, up to three `follow_ups`). The server checks and caps it, the browser checks it again (`toAssistantCard` in `messages.ts`), and the panel renders it as text: no HTML, no links. A follow-up is sent only when the visitor presses it. Copy buttons copy the code or the whole card, and **Copy conversation** the transcript as shown, as plain text with who said what: to the visitor's clipboard, on their press, and nowhere else.
- On a page without React the navigation adapter checks the card (`checkCard`, the same rules without zod) and hands it to the host's `onCard`; `createOttoCards` shows it.
- A page with nowhere to show a card must not be promised one. Without `onCard` the adapter reports the context key `channels: { "cards": false }`; `show_card` then sends nothing and returns an error telling the model to say it aloud, and `start_project_research`, whose answer only arrives on a card, points to `search_project_knowledge`. Only exactly `false` counts; no report means cards are shown, as in the React panel. The key is about the whole session: it is not cleared on navigation, and is accepted beyond the limit on context keys.
- The bubble shows the spoken channel only (`toSpoken`, `gemini/channels.ts`): no URLs, code or markdown symbols.

**Friction** (`guidance/friction.ts`, core; `guidance/frictionObserver.ts`, shell). Off by default (`guidance.proactiveHelpEnabled`). When on, Otto watches forms without the host wiring anything:
- a refused submit (the browser's own validation, or fields the app marks `aria-invalid="true"` after submit), `helpAfterFailures` times within `helpWindowMs`;
- sitting on a field marked invalid without typing for `guidance.stallMs` (20 s).

Either gets a quiet offer on the first invalid field's target: a curious look and "Need a hand with this?" with Show me and Not now. Never speech, never focus, no sound of its own. At most one per `guidance.frictionCooldownMs` (60 s), none in a private form or while a task runs, and the guide's own judgement still applies (in a conversation it is a glance). Show me points at the field and says the app's own error text (`aria-errormessage`), else the browser's.

**What was left out, on purpose:**
- No `scrollToSection` tool: a section is a target, and `show_target` already scrolls to it.
- No `celebrate` tool: Otto celebrates a finished task himself (excited face, `celebrate`, `chirpCelebration`), because he saw it (D-16). The model can't see the screen, so it can't know a step is done.
- No sound on a friction offer: cues follow gestures (D-11), and an unasked chirp is the interruption this is meant to avoid.

**Lab:** the Embodied Assistant sandbox in `/lab.html` has a sample form, with a password, a card number, private notes and a hidden field the snapshot must never read, and a passage marked `data-otto-readable`. It can:
- answer "What do I still need to fill in?" and "Read this to me" from what the page sent (with the real Otto; simulated);
- show the snapshot the model would see (with the real Otto, what the simulated server received);
- simulate `show_target` (with the spotlight) and `show_card`;
- finish a step, so Otto celebrates;
- try a missing, hidden or disabled target;
- split a model reply into its spoken and visual channels, or stream it;
- trigger form friction, with proactive help on or off.

**For your own Gemini session** (`otto-mascot/gemini`): `buildOttoSystemPrompt({ appName, description, page: collectPageContext() })` writes a prompt with the same rules, the page fenced as data. The bridge's bubble gets the spoken channel, and `onVisual(parts)` gets the code blocks and links. Links are model output: check one against your own allow-list before making it clickable.
