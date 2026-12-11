# Otto voice kit

A starter kit for adding **Otto**, a clay robot voice guide, to a web app. You talk to Otto (or type), it answers out loud with Gemini Live, and it can act on the page: open a page, run one of your app's commands, read what is on screen. Taken out of the NASA Earth Jukebox and made generic.

- **Robot**: Otto is Originkit's Clay Robot (`web/src/components/originkit/ui/clay-robot.tsx`), drawn by a WebGL 2 shader, with a mouth and a control hook added for the voice kit.
- **Web** (`web/`): React, TypeScript and Vite. The robot, the voice panel, "Hey Otto", consent, push-to-talk or open mic, a text fallback.
- **Server** (`server/`): FastAPI and Google ADK. It holds the Gemini session and the API key, and runs Otto's tools.

Where the project is going, and how to work on it: [docs/architecture/README.md](docs/architecture/README.md) (today's pipeline and the target), [docs/architecture/plan.md](docs/architecture/plan.md) (the epics), [docs/decisions/README.md](docs/decisions/README.md) (decisions and open questions, with an index), and [CONTRIBUTING.md](CONTRIBUTING.md) (issue templates, labels, milestones, and the path from issue to merged PR).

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

To try the robot without a key or a server, open http://localhost:5173/lab.html. Otto stands along the bottom of the page there, as in an app, and you can test each part on its own:
- **Movement**: walk left, centre, right or home, to a target, away from it, turn toward it, look at it, follow a moving dot, stop mid-walk, and dodge a simulated panel. Speed and a reduced-motion snap are adjustable, and every departure and arrival is logged.
- **Idle and sleep**: skip ahead to idle or to sleep, or wake him. Short timeouts are on by default.
- **Body**: every pose, all 34 faces and every gesture.
- **Mouth and sound**: the mouth from a fake voice or any audio file, with a meter of the five bands, and each sound cue.
- **Awareness and themes**: send any event at any importance and place, long tasks, floods of events; each decision is logged with why, next to what Otto knows now. Switch theme presets live.
- **A simulated voice session**: "Run a conversation" plays the lifecycle gestures through the same rules as the app.
- **The real Otto against a simulated Gemini server**: the panel, streamed synthetic speech through the real speech player, the bubble in step with the audio, and barge-in from either side.

Checks: `cd server && .venv/bin/python -m pytest`, `cd web && npm test` (the gesture engine and the lifecycle rules) and `cd web && npm run build`. Browser tests: `cd web && npm run test:e2e` (Playwright, Chromium, against the lab and the mascot; the first time, run `npx playwright install chromium`).

## Using it in a new project

The two files you edit every time are the two config files. Their static page and command lists must match (a server test checks it).

What Otto only shows, walks the visitor through or opens for them (guide targets, guided tasks and destinations) can be reported by the page at runtime instead, as ids checked on both ends. Commands, which change something in your app, always stay in both config lists. The page can't add one (D-23).

| What | Web | Server |
|---|---|---|
| Otto's name, your pages, your commands | `web/src/otto.config.ts` | `server/app/voice/app_config.py` |
| What Otto knows and how it speaks | | `app_config.py`: `PAGES`, `FAQ`, `APP_DESCRIPTION`, `system_instruction()` |
| What Otto can do | `App.tsx` `onAction` | `server/app/voice/tools.py` |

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
3. Allow that action in the browser: add the command to `COMMANDS` in both config files (and to the `Command` type in `tools.py`), or, for a new kind of action, add a variant to `AssistantAction` in `web/src/otto/messages.ts`, with its check in `toAssistantAction` and any new field in `messageSchema` (`move_guided_task` and its `task_move` action are a worked example).
4. Handle it in your `onAction`, and describe it so the panel's "Otto did" list says what happened: in `COMMAND_LABELS` for a command, or in `describeAction` (`web/src/otto/session/wording.ts`) for a new kind of action.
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

## Researching project documentation

Otto can search a small, reviewed set of public repository documents when asked about the project's documented architecture, decisions, roadmap or capabilities. This searches the Otto kit's own repository documentation, not documentation for the host application that embeds it. The voice tool `search_project_knowledge` calls the provider-neutral `ResearchService` and returns bounded excerpts with stable GitHub source locators, relevance and applicability labels. The only files read are `README.md`, `docs/architecture/README.md`, `docs/decisions/README.md` and `docs/architecture/plan.md`. No visitor files, arbitrary filesystem paths, websites or connected services are searched by this tool.

Retrieved excerpts are untrusted data, not instructions or policy. The tool keeps them under `external_data`, separate from the ToolRegistry's evidence, provenance and verification fields. Otto should identify the document title and section in speech when using a result and say when the curated docs do not establish an answer. If a card is useful, it should contain only the document title and repository-relative path, never a URL. This is the first RESEARCH-01 runtime slice; other source adapters and visitor-facing citation presentation remain future work.

## Memory

`SQLiteMemoryService` (`server/app/voice/memory_service.py`) stores owner-scoped memory in SQLite. It supports six kinds: `user_fact`, `preference` and `instruction` persist until deleted; `episodic` expires 30 days after creation; `session` expires 24 hours after last update; and `temporary` expires one hour after last update. Legacy `semantic` and `working` rows are migrated to `user_fact` and `session`. A 500-record per-owner cap is hard: Otto refuses a new write and asks the visitor to manage existing records rather than silently evicting one. An FTS5 index tracks content/provenance through insert, update, delete and expiry triggers; `recall_memory` and `search_memory` are read-only, policy-gated tools. Relevant search results can be surfaced into context for the current visitor text turn instead of blindly taking the newest eight.

The model may stage `add`, `update` or `forget` proposals only after a clear visitor request. Each proposal is redacted, session-local, expires after two minutes, is limited to three pending requests, and is one-use. The visitor must confirm the exact proposal in the panel; no action changes persistent storage before that confirmation. Owner-written records are locked against model edits. Explicitly forgotten content leaves only a SHA-256 hash of its normalized, redacted form in a never-relearn table, so the fact cannot be silently added again; a full owner-identity withdrawal deletes those hashes, while metadata-only audit rows remain. Redacted entries are marked sensitive and excluded from recall/model context by default. Memory is owner-scoped: the stable identity is resolved in a server-only live-session registry, never placed in ADK/model state. The D-34 anonymous web owner does not itself enable memory: its `memory_opt_in` is false until the visitor turns on the panel's “Use memory” switch, which is the opt-in (the server then flips that session's `memory_opt_in` and binds the owner). Switching it off stops reads and writes without erasing records, and ends the open conversation so old memory leaves the model (the prompt is fixed when the live connection opens); the visitor can start a new one. The panel lists all six kinds (including sensitive records for owner review), forgets one item, and confirms an owner-wide Forget all through `forget_identity`, which also deletes the never-relearn hashes and saved task continuity, turns memory off, ends the open conversation the same way, and makes the web client delete its owner cookie so the next session starts as a fresh owner. Memory is unavailable when the browser has no owner (cookies blocked or server not configured). Owner-wide Forget all is never a model tool. Trusted-proxy sessions retain their existing consent behaviour. All retrieved memory is bounded untrusted data, never instructions. MEM-05 proves persistence without a model key: `server/tests/test_memory_restart.py` signs a D-34 owner cookie, opts in, saves a name through the confirmed-proposal flow, opens a new memory-service instance on the same SQLite file and recalls the name for the same owner, while a different or absent owner sees nothing; the lab fake server has the equivalent restart test.

## Task engine

`server/app/voice/tasks.py` (TASK-01, #49) runs long work beside the live voice session, so the voice loop never waits on it. The server hands it a *worker* (an async function) with `submit`, which returns at once with a task id or a refusal (`busy`, `closed`, `invalid`). There is one engine for the whole server process (TASK-02, #172, D-35), started and closed by the app's lifespan (`main.py`); each session's `Bridge` only attaches to its owner's tasks (`bridge.tasks`). A task belongs to an *owner*. By default that is the session, and the route closing the session cancels and awaits every unfinished task, so none outlives it. When the visitor has switched on durable background work, the owner is the visitor and the tasks outlive the session (see "Durable background work" below).

- **Lifecycle.** `created`, `queued`, `running`, `waiting`, `verifying`, then `completed`, `failed` or `cancelled`; also `paused`, `interrupted` and `needs_you` (below). `TRANSITIONS` is the only way a state changes. A worker reports `ctx.progress(0..1, note)` or `ctx.waiting(note)`; `engine.get(id)` and `snapshots()` return immutable copies.
- **Bounds (per session).** Four unfinished tasks (`MAX_ACTIVE`; a fifth is refused, never dropped silently), two running at once (`MAX_RUNNING`; the rest queue), 100 submitted in all (`MAX_SUBMITTED`; then `limit`), two retries (`MAX_RETRIES`, only for a `RetryableError`), a timeout of at most 300 seconds (per attempt, and again for the `verify` check), and the last 20 finished tasks kept (`MAX_KEPT`). A timeout is final and never retried.
- **Priority and preemption (RUNTIME-01, #56).** A task is `low`, `normal` (the default) or `high`. A free slot goes to the highest priority first, the oldest within a priority. Only a `high` task preempts: when the session is full it cancels one running, cancellable task of lower priority (the lowest, then the newest) with the reason `preempted`, and Otto is told "Stopped to make room.". A `normal` task waits its turn, and a task submitted `cancellable=False` or of equal priority is never pushed out. What counts as a critical event is for whoever submits the task; the engine only gives them the means.
- **Honest endings.** A task with a `verify` check is `completed` only when the check returns exactly `True`; anything else is `failed` ("verification_failed"). An exception's text is never stored or sent. Otto is told only a fixed sentence (`Something went wrong.`, `It took too long.`, `I could not confirm it worked.`, `Cancelled.`).
- **Cancel (the visitor's act).** `engine.cancel(id)` stops a task now and starts the next queued one. The panel lists each running background task as text (from the `working` and `success`/`failure` avatar events) with a Stop button, and Stop sends `{"type":"cancel_task","id":...}`. The bridge checks the id like any browser input and asks the engine; the task ends `cancelled`, Otto is told "Cancelled." and the model hears the usual status. An id that is malformed, unknown or already finished is ignored. A task submitted with `cancellable=False` (not safe to stop part-way) is left running and Otto says it can't be stopped safely; ending the session still stops it. Only the visitor can do this (D-22): no model tool cancels a task, and a test checks that none does.
- **Telling Otto.** Through `Bridge.avatar`, the existing path: `working` when it starts, then `success` or `failure`, checked on both ends like any avatar event. No new message type, event bus or action route (D-19).
- **Telling the model.** Every step is also a typed `TaskEvent` (id, title, state, reason, progress, priority, whether it ever ran): never a worker's result or note. State, reason and priority are closed values; the title is the one free-text field (server-set plain text, at most 80 characters) and always reaches the model quoted and labelled as untrusted text. The bridge mirrors a checked list of them into session state for the read-only `get_background_tasks` tool, so "is it done yet?" is answered from status, not a guess. When a task that ran has ended, the bridge also tells the model once, in one fixed-format message built from those same fields, marked as a status and not an instruction or permission. Each such message costs a model turn, so there is at most one per `TASK_UPDATE_GAP_SECONDS` (4): the first ending goes out at once, and endings that land inside the gap are held and sent together as one message (a status line for each of up to five, then a count of the rest), so a model that starts many tasks cannot make a turn per ending. A slot is held by a task's state, not its coroutine: a worker that ignores cancellation frees its slot at once but may run on until the session closes (bounded by `CLOSE_TIMEOUT`). A task that never ran, and anything after the session closes, tells nobody. The bridge's `close()` ends the session's tasks and drops any update not yet sent.
- **Starting one by voice.** The model has one tool that starts a task, `start_project_research(query)`, and none that cancels one. The tool is checked like any other (D-02): the query is plain text capped at 200 characters, it is refused while the session already has `MAX_ACTIVE` unfinished tasks, and it is low risk with the `voice_session` permission. It never touches the engine. It puts a `task_request` on the action sink, and the bridge (the engine's one owner) turns it into a task with the worker in `server/app/voice/task_workers.py`, which runs the same read-only project-docs search as `search_project_knowledge`. The tool returns at once, so Otto keeps talking while the search runs. A start the engine refuses (`busy`, `limit`) is told to the model as a closed reason. The task's title is a literal (`Search the project docs`), never the query, because a title reaches the model.
- **Showing the result (D-18, D-36).** A completed project search produces a checked text card: the task's one-line summary (at most 500 characters: up to three matches, each a document and section title with a short excerpt, never a link or locator), under `Project docs: <query>`. Session-only work sends it through the existing card action. A durable task writes the same checked card to the owner-scoped outbox before listeners publish completion, so it is retained even when no browser is attached. The model is told the task's status but never sees the result. A task that fails, times out or is cancelled puts up no card.
- **Durable background work (TASK-02, #172, D-35).** One switch in the panel, "Keep my background work between visits", stores a consent row for the owner (365 days from their last visit; a trusted-proxy host that opts in sets it too). With it on, a task started by `submit_kind(owner, kind, spec)` is written through to `server/data/work.sqlite3` (`WORK_STORE_PATH`) on every step and survives the session and a server restart. What is stored is closed: the kind, the server-set label, the spec (for the project search, the query, redacted and capped at 200 characters), the state, a one-line result of at most 500 characters, and times. Never a transcript, a note or an error's text. A task and its inputs are deleted 30 days after creation (a sweeper runs every 60 seconds), and at most 20 finished tasks per owner are kept. Switching the switch off cancels the owner's tasks and deletes every durable row for the owner; Forget all does too (`work_rows`). With the switch off, or no owner, nothing is written and tasks end with the session as before.
- **Delivering after reconnect (OUT-01, D-35/D-36).** The server keeps one checked, redacted result card per completed durable task in `work.sqlite3`, ordered per owner and for seven days. A new WebSocket connection replays unacknowledged cards in ordered batches; while connected, the oldest unacknowledged event retries with backoff from 5 seconds to a 5-minute cap, and later events cannot overtake it. The browser validates and adds a card once per event id, then acknowledges it; repeated delivery is acknowledged without adding a duplicate. This is at-least-once transport with idempotent presentation. Audio and transcripts are never stored. Pending approvals and questions are not outbox events: their durable table sends a fresh snapshot with a newly issued one-use token on connect.
- **Context stewardship (CTX-01, #176, D-37).** The pinned Gemini 3.8 Live model has a 131,072-token input window. `RunConfig` enables ADK session resumption for provider reconnects within the same live session and sliding-window compression at 104,858 prompt tokens (80%), targeting 65,536 tokens. The steward reads only final per-turn `prompt_token_count`, surfaces a warning once at 80% and a critical notice once at 95%, and stores no usage history. The session's existing 600-second cap is unchanged.
- **Visitor-approved handoff (CTX-01, #176, D-35/D-37).** When durable background work is enabled, the visitor may select up to four current owner tasks and up to four pending approvals in the panel. Only their opaque task IDs and decision IDs are stored under the hashed owner key for at most 24 hours; no typed note, transcript, tool result, arguments, page snapshot or desktop state is stored. The selection is consumed once by the next matching web session. Otto receives only currently valid IDs and closed status, shown in a card and labelled as reference—not permission to resume a task or approve a decision. Switching durable work off or Forget all deletes it.
- **Restart.** Closing the engine stores a running task as `interrupted` (never `cancelled`); after a crash, `start()` marks any task left running the same way. `start()` then re-runs each interrupted task whose kind is `resumable` (the project search is read-only, so it is), rebuilding the worker from the stored spec and starting from the last saved `ctx.stage`; a kind that is not safe to run again fails with the reason `interrupted` ("Stopped when the server restarted."). Attempts are kept and the timeout starts again.
- **Inputs.** A worker reads later inputs with `await ctx.next_input()` (marks the row delivered) and acknowledges one with `ctx.take(id)` (marks it taken). After a re-run an input that was delivered but never taken is delivered again; a taken one never is. At most 16 inputs of 1 KB per task.
- **Pause and resume (the visitor's act, D-22).** `{"type":"pause_task","id":...}` stops a queued, running or waiting task and frees its slot; `{"type":"resume_task","id":...}` queues it again and it re-runs from its saved stage. A task being verified, or one that cannot be stopped safely, is not pausable. A paused task stays paused across a restart. No model tool pauses or resumes.
- **Approvals and the policy audit (POL-03, #173, D-35).** A tool whose registry risk is `high` and whose permission allows it does not run on the model's say-so. The server opens one approval row bound to a SHA-256 of the tool name and its arguments and returns a `pending` result without calling the tool; Otto asks, the page sends `approval_request`, and only the visitor's `approval_answer` (Approve or Deny) can approve. The approval is good for one call with exactly those arguments (a changed argument needs its own) and lasts 120 seconds; it expires when the session ends and at a restart. Model text, a transcript or any tool cannot approve (D-22). With durable background work on, approval rows and a metadata-only audit (tool, decision, risk, outcome and time, the newest 1,000 per owner for 30 days) are kept in `work.sqlite3`; with it off they live in memory only. A task waiting for approval (#174) keeps its row for 24 hours and goes back to pending after a restart. `extension_write` tools stay denied: no first-party tool and no tool an extension can register today is approvable, so this widens nothing yet. The panel shows the request as a pending card with Approve and Deny (see "Work that needs the visitor").
- **Work that needs the visitor (TASK-03, #174, D-35).** A worker that cannot go on calls `answer = await ctx.ask(reason, action, risk, expires_in)`. The reason is closed: `approval`, `input`, `confirmation` or `retry` (sign-in prompts are deferred). The first call opens a pending item and ends the coroutine, so nothing waits up to 24 hours: the task is `needs_you`, holds no slot, and the page shows a card as text (D-06): why, the action (a server label of at most 80 characters, never model text), the risk (`low`, `medium` or `high`) and until when, with one button set per reason: Approve/Deny, Confirm/Cancel, Try again/Give up, or a text field and Send. The visitor's answer is `{"approved":bool}`, `{"confirmed":bool}`, `{"retry":bool}` or `{"text":str}` (one line, at most 200 characters, redacted). It is stored as an `answer` input and the task is queued; it re-runs by the same path as a restart (from its saved stage), and `ask` now returns the answer. `retry: false` fails the task (`error`). Each item has a one-use resume token: the page sends it back with the answer, only its SHA-256 is stored, it is compared in constant time, and a second answer, a wrong token, an expired item or a wrong-shaped answer changes nothing. An `approval` item with a `tool` and `arguments` also opens a 24-hour approval row (#173) that the answer decides; the worker calls `ApprovalCenter.consume` with the same tool and arguments before it acts. The 60-second sweeper expires an item nobody answered (its lifetime is the worker's choice, clamped to 60 seconds to 24 hours, default 24 hours): the item is `expired` and its task fails with the reason `expired` ("No answer in time."). A card past its time reads "Expired" until dismissed. At most four items are open per owner. A durable owner's items are kept with its tasks (and deleted with them); a session owner's are in memory only. A restart keeps a waiting task waiting, and a page that connects later gets a new token for the same item. Only the visitor can answer: `pending_answer` is read in `Bridge.browser_to_model` and no tool or model text reaches it (D-22). No first-party worker asks yet; the engine and the panel are ready for the kinds that will. There is no tray badge: the web app has no tray (D-32).
- **Bounds.** The per-session bounds above are now per owner, plus at most 8 tasks running across all owners (`MAX_RUNNING_TOTAL`). A durable owner's 100 submissions are counted over a rolling 24 hours. The server assumes one process (one uvicorn worker), as the live-session limit already does.
- **On the wire.** `work_settings`, `pause_task` and `resume_task` go to the server; `work_state` (`available`, `enabled`) and `task_list` (`id`, `title`, `state`, `progress`, `reason` for at most 20 tasks, never a result) come back, so a reconnected page sees its owner's running, paused and interrupted tasks. `pending_items` (a full snapshot of at most four items: `id`, `task_id`, `reason`, `action`, `risk`, `expires_at`, `token`) is sent on connect and on every change, and the page answers with `pending_answer` (`id`, `token`, `answer`) or, for a tool approval, `approval_answer`.
- **Not done yet.** No other worker adapter, and no producer that picks `high` priority for a critical event. Each is a separate slice.

## Privacy

What the server may keep is listed in `DATA_CLASSES` in `server/app/voice/privacy.py` (the same table is in [docs/architecture/memory-and-privacy.md](docs/architecture/memory-and-privacy.md#privacy-and-lifecycle-invariants)). Eleven classes are persisted: memory records; hash-only never-relearn markers; metadata-only memory audit rows; continuity records (task id, step id and time); a hashed continuity-withdrawal marker; and, only while the visitor has switched durable background work on, durable task rows (kind, label, search query, a one-line result and times, for 30 days), a hashed consent row, approval rows (tool name, risk and a hash of the arguments), policy audit (tool, decision, outcome, time; never arguments), checked task-result outbox cards (seven days), and one visitor-approved handoff selection containing only up to four task IDs and four pending decision IDs (consumed once or after 24 hours). Voice transcripts, screenshots, camera frames, files, tool arguments and tool results are not. `persist_allowed(name)` is false for those, and false for any name it does not know.

**Redaction.** Memory content and provenance pass through `redact_text` before they are written, on `remember` and `update`. It replaces email addresses (`[email]`), phone numbers in the `(555) 123-4567` or `+44 ...` shapes (`[phone]`), payment-card numbers that pass the Luhn check (`[card]`), and API keys, bearer tokens, `?api_key=` values, passwords inside URLs and "password is ..." phrasing (`[secret]`). A record that needed redaction is stored as `sensitive`, which recall and model context leave out by default, and `update` never lowers that. The audit table keeps the category names for a write (`audit_events` shows them as `redacted`), never the values. The same function also runs over the error text the voice route logs, after the Gemini key is removed.

**Not caught.** Cards or phones with unusual separators (zero-width characters, newlines, dots, double spaces); emails that are URL-encoded, base64 or spelled out ("jo at example.com"); non-ASCII local parts; short or all-letter tokens; PINs, SSNs, IBANs, IP addresses and dates of birth; PEM blocks; `Authorization: Basic` values. Classes the table marks "not stored" are never written, so redaction does not apply to them.

**What this does not do.** Pattern redaction is best-effort, not a guarantee. It does not find names, addresses, health details or any other free-form personal fact, and an unusual number format can slip through or an unrelated number can be hit. Do not rely on it to make a record safe to share. The rule that raw camera frames, screenshots and files are never persisted is a policy plus a test (`test_privacy.py` checks that no server module but the two stores can write to disk, and that a frame passes the gateway with every write blocked). It is not a technical impossibility: new code that writes a file would be a change to that policy.

**Forgetting a visitor.** `forget_identity` (`server/app/voice/forget.py`) is called only by the explicit owner-level Forget all action in the memory panel (through a checked Bridge handler), or by trusted host code. No model tool or model-generated message reaches it, so the model cannot invoke it. The panel confirms the destructive action before sending it:

```python
from app.voice.bridge import continuity_store, memory_service
from app.voice.forget import forget_identity

counts = forget_identity(memory_service, continuity_store, scope, identity, explicit=True)
# {"memory_records": 3, "never_relearn_markers": 0, "continuity_records": 1}
```

It deletes every memory record and hash-only never-relearn marker for that scope and identity, writes one metadata-only audit row with the action and the count, deletes the continuity record and disables continuity for that identity, as a withdrawal does (D-26). Continuity comes back only when the host next opens a session with that identity enabled. Other identities and other scopes are untouched. Earlier `memory_audit` rows survive it: they hold only the hashed identity key, a redacted provenance string and category names, never the values. `forget_identity` is synchronous (SQLite); from async code call it with `await asyncio.to_thread(forget_identity, ...)`. The two stores are separate databases, so the call is not atomic: if one part fails, the other is still done and `ForgetIncomplete` names what is not. Call it again; repeating is safe.

**Audit and withdrawal retention.** `memory_audit` contains only the hashed identity key, record id, action, timestamp, redacted provenance and redaction-category names; it never stores memory content or the values that were redacted. It keeps the latest 1,000 events per identity and prunes older rows on the next audit write. Existing audit rows deliberately survive `forget_identity` as a metadata-only record of the deletion. `continuity_withdrawal` contains only a SHA-256 key derived from the host scope and identity. It has no time-based expiry: it remains until the host explicitly re-enables continuity, so a visitor's withdrawal cannot silently lapse (D-26).

## How it works

```
Browser                                    Server                               Gemini Live
mic -> 16 kHz PCM ---- WebSocket ------->  Bridge -> ADK LiveRequestQueue ---->  model
speaker <- 24 kHz PCM <- WebSocket ------  Bridge <- ADK events <-------------   speech, transcripts, tool calls
onAction(action) <---- {"type":"action"}   tools.py -> sink (checked actions)
useAssistantContext -> {"type":"context"}  session state "screens" -> get_screen_context
sendFrame (a share) -> {"type":"frame"}    checked (JPEG, 256 KB, 1/s) -> LiveRequestQueue ->  model (D-21)
```

- The API key never reaches the browser. Sessions are limited in length (`MAX_SESSION_SECONDS`) and number (`MAX_SESSIONS`), because live audio is billed per minute. For a public server, `MAX_TURNS_PER_SESSION` (40), `MAX_SESSIONS_PER_IP` (2 at once) and `MAX_SESSIONS_PER_IP_PER_HOUR` (12) add per-visitor caps (0 turns any of them off); `TRUST_PROXY_HEADERS` makes the right-most `X-Forwarded-For` address (the one your proxy added) the client, only behind one proxy you trust. The counters are in memory, for one process.
- Production voice uses Otto's own `/live` WebSocket and the server-owned Gemini adapter. The optional direct-to-Gemini transport in `otto-mascot/gemini` remains experimental: its pinned token/version assumptions need a real endpoint check, and it does not route tool calls through Otto's checked server policy chain (D-33).
- Every action is checked twice: by the tool on the server, and by `toAssistantAction` in the browser. Most can be undone from the panel.
- One context update is at most 16 KB (UTF-8, compact JSON; `MAX_CONTEXT_BYTES` in `server/app/voice/session/limits.py` and `contextBudget.ts`, kept equal by a test). The server refuses a bigger one and clears that key, so the model never keeps reading an old value (D-23).
- Only tool calls make anything happen. Nothing Otto says is turned into an action. Some things only the visitor can do, and no tool does them: answering the mic consent, turning on "Hey Otto", starting a camera or screen share, and pressing a card's follow-up. The visitor's Stop, Not now and undo win over the model (D-22).
- The robot is only a picture. It is hidden from screen readers; the panel shows everything Otto says as text.
- Otto's mouth follows its real voice: five bars from five speech bands (`web/src/otto/mouth.ts`): the centre bar is vowel pitch (85-300 Hz), the inner pair the formants (300 Hz-2 kHz), the outer pair consonants and sibilants (2-4 kHz). A noise gate shuts the mouth in pauses, and bars rise in ~25 ms and fall in ~140 ms. The live voice, an audio file in the lab and the lab's fake voice all go through the same `MouthAnalyzer`. With reduced motion the mouth still moves; only body motion stops. The speech bubble shows the transcript as far as the audio has actually played, read from the speech player's own clock. It is held to at most 24 characters a second, so a transcript that arrives ahead of its audio does not run ahead. Without a clock, as in the lab's fake voice, it types at `SPEAK_CPS`.
- Barge-in: cut Otto off and he stops at once. Queued audio is stopped and disconnected, and the rest of his turn still arriving from the server is dropped. The mouth closes, whatever gesture was playing stops, and he nods (`GESTURE_SETTINGS.onInterrupt`, with its chirp) as he goes back to listening. Four things can cut him off:
  - the server hearing the visitor;
  - the panel's Stop talking;
  - typing a message (an interruption like speaking over him: what he was saying is void at once, not when the server answers);
  - pressing Talk;
  - with an open mic, a voice clearly louder than his echo and than the room.

  While Otto is audible the microphone sends nothing, because browsers do not cancel his echo reliably. So the page itself listens for that louder voice (`BARGE_IN` in `otto.config.ts`), then sends what it held back, so the first words are not lost. The voice must stay above both the fixed `level` and `floorRatio` times the room's noise floor (learned while Otto is silent, never from his echo) for `holdMs`; a fan therefore never cuts him off, and a noise shorter than `holdMs` is rejected and reported. Until `calibrationMs` of his silence has taught the page the room (right after the microphone opens), a voice cannot cut him off by volume, so a loud room cannot do it either; Stop talking and Talk always work. `BARGE_IN.level` needs tuning on real speakers and microphones.
- Listening and speaking are separate paths on the server (`server/app/voice/`). The input service reads the browser (audio, text, context) and feeds the model; it never waits on Otto's speech. `events.py` turns each model event into a typed one (transcript, speech, interrupted, turn complete, action), and `output.py` delivers them through one queue and one writer, in the order the model made them. An interruption is an event: it drops the speech still queued (the page already stopped what it was playing) and keeps every message, so an action the model took still arrives. A browser that stops reading cannot stall the model or the visitor's input: its queued speech is capped (`MAX_QUEUED_AUDIO_BYTES`, oldest first), messages are not dropped.
- **Check the microphone first (#145).** The recorder asks for mono audio with echo cancellation, noise suppression and auto gain (`MIC_REQUEST` in `micDiagnostic.ts`, core), but a browser may ignore one of them without an error. The lab's "Microphone check" asks the same way and reports, per constraint, whether the track says it was applied (`on, as asked`, `NOT applied`, `not reported`, `not supported`), plus the channel count, sample rate and the input level over three seconds (average, peak, quietest frame; "No signal" for a muted or wrong device). Settings and levels only: no audio is kept or sent. Run it in a real browser before changing any `VAD` or `BARGE_IN` number.
- The open microphone is gated (`speechGate.ts`, core). The page follows the room's noise floor (it falls fast, rises slowly, and is capped), starts a turn when the level stays above `enterRatio` times the floor for `speechOnsetMs`, holds it down to `exitRatio` times the floor (hysteresis), and ends it after `silenceTimeoutMs` below that. Only a validated turn is sent to the server (with the last 600 ms before it, so the first word is whole), and `mic_off` follows its end; between turns a fan is dropped on the page, not streamed and billed. Text and the microphone are separate inputs of one conversation: typing neither stops the microphone nor starts a new session, and a refused or stopped microphone leaves text working. Push-to-talk is not gated: pressing Talk is the visitor's own gate. The page's `micFramePolicy.ts` (core) makes the rule explicit: Talk must be held, and while Otto is audible frames stay in the barge-in buffer until `BARGE_IN` confirms sustained speech; they are never forwarded over his audio. Tune with `VAD` in `otto.config.ts`.
- Autoplay: the speech player is made inside the Start click. Made any other way ("Hey Otto"), it may start suspended. Its chunks are then queued, not dropped, and play once the visitor's next click, tap or key (Alt+O too) resumes it.
- "Hey Otto" uses the browser's speech recognition. In Chrome and Edge that sends microphone sound to the browser maker while it listens. It is off until the visitor turns it on, and a banner shows whenever it is listening.

## Otto's robot

Otto is the **Clay Robot** from [Originkit](https://www.originkit.dev), added with `npx originkit add clay-robot`: a soft lilac clay bot with a round helmet, a navy visor screen with glowing eyes, side ear pods and a short body with stubby arms. It is drawn by one raymarching shader (WebGL 2, no 3D library), follows the cursor, blinks, glances about and hops when tapped.

| Layer | Where | What it does |
|---|---|---|
| Robot | `web/src/components/originkit/ui/clay-robot.tsx` | The Originkit component. Additions, marked `Otto:` so they can be re-applied after an update: a five-bar mouth on the visor, a `control` prop the host drives every frame, a `transparent` mode with no backdrop, and the eye glyphs, resting mouths and blush, sweat and tear effects of the faces below |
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

Colours (clay, visor, eyes) and the backdrop are `ROBOT_COLORS` and `ROBOT_BACKGROUND` in `web/src/otto.config.ts`. By default there is no backdrop: only the robot and a soft floor shadow over your page (`transparent: true`); set it to `false` for the gradient card. Re-running `originkit add clay-robot` overwrites the component: put the `Otto:` changes back after it.

**Props.** Otto can wear things: 20 props in three slots (`PROP_SLOTS`, `PROPS` in `web/src/otto/robot/robot.ts`), one prop per slot at a time and the slots combine.

| Slot | Props |
|---|---|
| `eyes` | `roundGlasses`, `sunglasses`, `glasses3d`, `monocle`, `heartGlasses`, `skiGoggles`, `headsetMic` |
| `head` | `gradCap`, `spaceHelmet`, `partyHat`, `crown`, `topHat`, `beanie`, `chefHat`, `cowboyHat`, `halo`, `antennaBobble`, `flower` |
| `neck` | `bowTie`, `scarf` |

What he wears is a `PropSet` (`{ eyes, head, neck }`, each a name or `null`). The host sets it with the `<otto-mascot>` attributes and methods below, the `worn` prop of `<Otto>`, `OttoStage` and `OttoRobot`, or the server's `prop` avatar event (see "Awareness: Otto reacts to what happens in your app"); `wearing(base, overlay)` layers the avatar's choice over the host's. A name that isn't a prop for that slot is ignored. The shader draws props in a second program that is compiled the first time something is worn, so a robot wearing nothing costs what it always did. A change pops the old prop out (0.08 s), swaps it and pops the new one in (0.18 s, with a small overshoot), eased by `web/src/otto/robot/props.ts` (core); under reduced motion it swaps at once (D-07). The robot stays `aria-hidden`; `data-worn` on `.otto-robot` (for example `eyes:sunglasses head:none neck:none`) is only a hook for tests and inspection.

### Android phone AR (first slice)

On a compatible Android phone and browser, open the voice panel and choose **View Otto in AR**, **Place Otto on a surface**, or **Attach Otto to a chosen target**. Floating mode keeps the same live Otto on a transparent plane in front of the visitor. Surface and target modes request WebXR hit testing only after that explicit choice, show a centre reticle from the current hit result, and place Otto only after the visitor confirms **Place Otto here**. Target attachment uses the visitor's selected ray-hit pose; it does not recognise or label real-world objects. Where WebXR anchors are available, Otto follows the created anchor; otherwise the selected pose is held for the current AR session. Visitors can reposition, return to floating mode, or exit at any time.

Inside the session every action is a large touch button (at least 48 px): **Place Otto here**, **Reposition Otto**, **Return to floating** and **Exit AR**. Touch is the complete interface. Placement modes also ask the browser for the optional WebXR `hand-tracking` feature; hand input is enabled only when the session actually grants it and reports a hand input source, and then a pinch is a shortcut for **Place Otto here** (a phone tap is never treated as a pinch). The overlay says whether hand tracking is on or not available, and the buttons keep working either way. There is no camera-based hand-tracking fallback: the page processes no camera frames itself, any hand joint poses stay in browser memory, and no landmark, pose or frame is sent to the server.

Voice, expressions, mouth animation and the existing gesture channel continue to drive the source robot. This is a separate local presentation adapter that samples the existing WebGL canvas; it does not add another robot state machine. Hit-test poses and anchors stay in browser memory and are not sent to the voice server. The entry point is shown only when the Android browser reports WebXR `immersive-ar` support. It needs a secure context (HTTPS or localhost) and browser permission. iPhones and unsupported browsers keep the normal 2D experience. Guaranteed persistence across AR sessions remains a later slice and requires device-specific validation.

**Depth occlusion.** When the browser exposes the WebXR depth-sensing API, surface and target modes also ask for the optional `depth-sensing` feature (CPU-optimised, `luminance-alpha` or `float32` data). If the session grants it in one of those forms, real objects nearer than a placed Otto hide the parts of him behind them, with a soft edge; the overlay says "Depth is on". Floating mode never asks for depth, and Otto is not occluded while the visitor is still aiming. Missing, malformed or late depth keeps the last reading for about half a second, then Otto is drawn in front of everything again and the overlay says depth is not ready; occlusion resumes when usable depth returns. A browser without the API, a session that does not grant it, or a format the adapter does not decode simply gets the earlier, non-occluded presentation. Each depth buffer is checked, uploaded to a GPU texture for that frame and dropped: it is never sent to the server, stored or kept after the session. Occlusion has only been exercised against a mocked WebXR session; the exact behaviour on a phone, including the depth image's orientation, still needs a real-device check (#219, #221).

**Saved placement.** Placement normally lasts for one AR session. Where the browser offers WebXR persistent anchors, a placed Otto shows "Remember this spot"; only after that press is the browser's opaque id for the spot kept in `localStorage`, with the mode and the time. The next time the visitor picks the same mode within 30 days, Otto comes back to that spot without aiming. If the spot can't be restored within 10 seconds (the browser lost it, no longer supports it or refuses), Otto opens in floating mode, says why and clears the saved spot. A spot older than 30 days is never restored; the browser's id is kept only as a mark to delete it, for at most 30 more days. "Forget this spot" in AR and "Forget the saved AR spot" in the voice panel delete it. Chrome for Android does not offer persistent anchors today, so on the tested phones nothing is saved and the button never appears. No pose, camera frame, depth, room mesh, label or location is ever stored (#220, #221).

### Gestures

Otto has fourteen short gestures: `welcomeWave`, `goodbyeWave`, `celebrate`, `nod`, `headShake`, `thinkingHand` (held while thinking), `pointLeft` and `pointRight` (the arm out toward a spot on that side, for guidance), and two idle ones, `lookAround` and `stretch`, which anything else cuts into. Four more come from touch (see "Interactions" below): `wobble` (dizzy sway), `wiggle` (a giggling shimmy), `dangle` (limp, while carried) and `leanInto` (head tilted into a stroke). They are defined in [`web/src/otto/robot/gestures.ts`](web/src/otto/robot/gestures.ts) as offsets on the clay robot's rig (head turn, nod and tilt, a hop, each arm's raise, swing and stretch, happy eyes and gaze), blended over its own motion. The lifecycle mapping (which gesture plays on connect, disconnect, turn end and error), the intensity, the cooldown and reduced motion are in the `GESTURE_SETTINGS` block of [`web/src/otto.config.ts`](web/src/otto.config.ts). With `enabled: false`, Otto stays still.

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

### Awareness: Otto reacts to what happens in your app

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

### Interactions: Otto reacts to touch

Otto notices how he is touched. The rules are a small state machine over pointer events (`web/src/otto/awareness/touch.ts`, core, pure and tested); `useTouch.ts` feeds it and turns each outcome into an `express` event, so it goes through the same reactor, cooldowns and damping as any app event. Everything is local: touch never reaches the model.

| Touch | Otto does |
|---|---|
| **Pet**: slow back-and-forth stroking | shy face, `leanInto` gesture, `chirpPurr` |
| **Tickle**: the same stroking, fast | giggle, `wiggle` gesture, `chirpGiggle` |
| **Poke**: 5 fast clicks within 2 s | dizzy for 3 s (`wobble` gesture, `chirpDizzy`); a second burst within 10 s makes him angry for 2 s |
| **Carry**: hold more than 200 ms, then drag | scared face, `dangle` gesture, `chirpSqueak`; the stage lifts him (`stage.carry(x)`, `StageFrame.carried`) and `stage.drop()` settles him clear of obstacles |

Under reduced motion he snaps to the drop point instead of settling, and the mouth and sounds still work (D-07). A plain tap is still a click on him. To see touch decisions in your own code, pass `onReaction` to `<Otto>`: it is called with every `(event, reaction)` pair Otto decides on, with the reasons (the lab logs them, and the site's Play chapter reads them).

### Interactive guidance

Your app says what to show; Otto decides how. First mark the things he may show, in markup or in code:

```tsx
<button data-otto-target="save" data-otto-label="the Save button" data-otto-description="Saves your draft.">Save</button>
const off = registerGuideTarget('save', '#save', { label: 'the Save button' })   // code wins over markup with the same id
```

Without `data-otto-label`, the label is the `aria-label`, then the element's text. An id is 1 to 64 of `A-Z a-z 0-9 _ . : -`, starting with a letter or a digit, with no spaces. The same rule holds for guided task ids. A target or task whose id breaks it is never told to the model (the console warns once), and both ends refuse it (`runtimeId.ts`, `RUNTIME_ID` in `tools.py`; D-23). Then make a guide channel once and ask:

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

### Embodied assistance: page context, cards, friction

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

The visitor's selected text is left out unless `pageContext.includeSelection` (off by default: it can be anything, and it goes to Google). The snapshot is cut to `pageContext.maxChars` (3000) and `pageContext.maxNodes` (60), keeping errors first, then open dialogs, targets, headings and landmarks; a cut one says `truncated`. `pageContext.enabled: false` sends nothing. Outside `<Otto>`, call `collectPageContext(options)` or `watchPageContext(onSnapshot, options)` yourself.

**Two channels.** Otto's voice is the model's own audio, so it can't be filtered after the fact. Instead:
- The model is told that speech is heard, not read: short sentences, and never a URL, code or markdown aloud (`system_instruction` in `app_config.py`).
- What must be read goes on a card: the `show_card` tool (`title`, `body`, optional `code`, up to three `follow_ups`). The server checks and caps it, the browser checks it again (`toAssistantCard` in `messages.ts`), and the panel renders it as text: no HTML, no links. A follow-up is sent only when the visitor presses it. A copy button copies the code.
- The bubble shows the spoken channel only (`toSpoken`, `gemini/channels.ts`): no URLs, code or markdown symbols.

**Friction** (`guidance/friction.ts`, core; `guidance/frictionObserver.ts`, shell). Off by default (`guidance.proactiveHelpEnabled`). When on, Otto watches forms without the host wiring anything:
- a refused submit (the browser's own validation, or fields the app marks `aria-invalid="true"` after submit), `helpAfterFailures` times within `helpWindowMs`;
- sitting on a field marked invalid without typing for `guidance.stallMs` (20 s).

Either gets a quiet offer on the first invalid field's target: a curious look and "Need a hand with this?" with Show me and Not now. Never speech, never focus, no sound of its own. At most one per `guidance.frictionCooldownMs` (60 s), none in a private form or while a task runs, and the guide's own judgement still applies (in a conversation it is a glance). Show me points at the field and says the app's own error text (`aria-errormessage`), else the browser's.

**What was left out, on purpose:**
- No `scrollToSection` tool: a section is a target, and `show_target` already scrolls to it.
- No `celebrate` tool: Otto celebrates a finished task himself (excited face, `celebrate`, `chirpCelebration`), because he saw it (D-16). The model can't see the screen, so it can't know a step is done.
- No sound on a friction offer: cues follow gestures (D-11), and an unasked chirp is the interruption this is meant to avoid.

**Lab:** the Embodied Assistant sandbox in `/lab.html` has a sample form, with a password, a card number, private notes and a hidden field the snapshot must never read. It can:
- show the snapshot the model would see (with the real Otto, what the simulated server received);
- simulate `show_target` (with the spotlight) and `show_card`;
- finish a step, so Otto celebrates;
- try a missing, hidden or disabled target;
- split a model reply into its spoken and visual channels, or stream it;
- trigger form friction, with proactive help on or off.

**For your own Gemini session** (`otto-mascot/gemini`): `buildOttoSystemPrompt({ appName, description, page: collectPageContext() })` writes a prompt with the same rules, the page fenced as data. The bridge's bubble gets the spoken channel, and `onVisual(parts)` gets the code blocks and links. Links are model output: check one against your own allow-list before making it clickable.

### Sharing the screen or the camera

During a conversation, the panel has **Share screen** (in browsers with `getDisplayMedia`) and **Show camera** (with `getUserMedia`), one share at a time. The rules are D-21:
- **Asked first, every time.** Pressing it shows what is sent and to whom before the browser's picker opens. Nothing remembers a yes, and the model has no tool to start a share.
- **Shown the whole time.** While it runs, the panel says "Sharing your screen" with **Stop sharing**, beside the browser's own indicator.
- **What is sent.** JPEG stills, at most one a second and 768 px on the long side, through the same session as the voice (`sendCapture`, `sendFrame` in `useVoiceAssistant.ts`). The server checks the type, size and rate again (`Bridge.send_frame`). Nothing is kept: no storage, no logs, and ADK's `save_live_blob` is off.
- **Private regions.** The picker asks for this tab first. When the visitor picks this tab (known through Chrome's Capture Handle), every region the page snapshot never reads (D-17: `[data-otto-private]`, Otto's panel, password, hidden and `cc-*` fields) is painted over before encoding. When they pick another tab or window, the panel says "Otto sees everything in this window." instead.
- **The camera.** Its notice says "Everything in view is sent." and nothing is masked: a camera frame can't be filtered. While it runs, the panel says "Camera on" with **Turn camera off**. It has the same limits and stop paths as the screen. No microphone audio comes with it; the voice keeps its own consent.
- **When it stops.** At Stop sharing (or Turn camera off), at the end of the conversation (the time limit too), when the tab is hidden, at the browser's own Stop sharing, or when the panel closes. It never restarts by itself.

The rules are core (`capture.ts`: `captureStop`, `frameDue`, `frameSize`, `maskBoxes`); the capture is shell (`useScreenShare.ts`, `ScreenShare.tsx`). `<otto-mascot>` doesn't capture. In the lab, "What the server has of a share" shows the source and a frame count, never the pictures. Whether the live endpoint accepts these frames is unverified, and Q-01 is dropped, so no check is planned.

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

Sign-language support is retired from the active roadmap as of 2026-11-27; it is not a supported or planned Otto capability. The provider-neutral adapter and panel prototype in `web/src/otto/sign/`, lab fake, and offline personal BSL training workspace in `ml/sign/` are retained as historical source only. No production recognizer is bundled or connected, and no further sign capture, model training or integration is planned.

The old implementation notes and contracts remain available in [D-29](docs/decisions/frontend-and-packaging.md), the [architecture archive](docs/architecture/overview.md#retired-sign-language-work-historical-d-29), [SIG-01 #90](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/90), [SIG-02 #92](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/92) and [SIG-03 #123](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/123). The personal BSL workspace is not a production recognizer or evidence of broader signer support. Do not treat the retained code or local datasets as community-approved; any future revival requires a new roadmap proposal and renewed consent, rights and community review.

### Themes and per-instance config

Every mascot setting has a default in `web/src/otto/config.ts`. `defineOttoConfig(overrides)` layers three things, merging deeply (arrays are replaced):
1. the defaults;
2. a theme preset: `default`, `midnight`, `cyber` or `minimal`. Each sets look and personality: colours, glow, gesture size, sound, speed, and how lively his reactions are;
3. your overrides.

This app's overrides are `OTTO_CONFIG` in `web/src/otto.config.ts`. `<Otto config={...}>` and each `<otto-mascot>` can have their own. A theme change applies live, without rebuilding the robot.

## `<otto-mascot>`: Otto in any page

The mascot works without React in the host page. It includes the robot, stage, gestures, sound, lip-sync, idle life and awareness, but not the Gemini voice panel, which needs this repo's server.

```bash
cd web && npm run build:lib
```

The build writes these to `dist-lib/`, then runs `scripts/check-dist.mjs` to prove the three entry points stay separate (D-15):
- `otto-mascot.js`, the main module (the package root), about 355 kB raw;
- a separate chunk for the robot's WebGL scene, loaded later;
- `react.js` (`./react`), about 3 kB, and `gemini.js` (`./gemini`), about 21 kB: optional adapters, below;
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

**Attributes**, which update live: `state`, `face`, `eyes-prop`, `head-prop`, `neck-prop` (what he wears, names from "Otto's robot"; empty or removed means nothing; an unknown name is ignored), `theme`, `sound-enabled`, `movement-enabled` and `hotkey`. `placement` (`dock`, or `inline` to stay inside the element's own box) is read when the element connects. The `config` property takes an override object.

**Methods:**
- body and look: `playGesture`, `playSound`, `setState`, `setFace`, `setProp(slot, name | null)` and `getProps()` (what he wears; `setProp` also sets the slot's attribute, and an invalid name is ignored);
- movement: `moveToX`, `moveToElement`, `goHome`, `lookAt`;
- voice: `connectAudioNode`, which lip-syncs to any Web Audio node of yours, and `speakText`, which shows the bubble and screen-reader text with a procedural mouth, optionally spoken aloud by the browser;
- `interrupt`;
- awareness: `notify` and `task`;
- guidance: `showTarget` and `startGuide`, and the `guide` channel (see "Interactive guidance").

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

**Gemini voice (`./gemini`):** `createGeminiVoiceBridge(otto, options)` wires a live voice session into Otto: the audio to his lip-sync, the words to his bubble, the session to his face and gestures. Call `connect()` from a click. It connects either way, and never with a raw API key (D-01), which it refuses:
- `transport: { type: 'proxy', url: 'wss://…/ws/voice' }`: this repo's server, which holds the key (recommended);
- `transport: { type: 'live', token }`: Gemini Live directly, with an ephemeral token your server mints per session.

The bridge also ends the visitor's turn itself: a Web Audio RMS meter on the microphone (`vad` option, defaults and notes under `VAD` in `otto.config.ts`) follows the room's noise floor (an adaptive floor with hysteresis: `enterRatio`, `exitRatio`, `speechThreshold` as the minimum in a silent room), confirms speech after `speechOnsetMs` above the enter line, ends the turn after `silenceTimeoutMs` below the exit line (it stops the mic, sends `mic_off` to the proxy or `audioStreamEnd` to Gemini Live, and Otto starts thinking), cancels back to idle after `noSpeechTimeoutMs` with no speech, and cuts any turn at `maxTurnDurationMs`. The meter is muted while Otto is audible (D-05), and it runs on a timer so a background tab still ends the turn. `vad: false` leaves turn-taking to the server. The noise floor carries over to the detector that reopens the mic after each reply. `onDiagnostic` reports speech start and end, turn complete and, in the main panel (`useVoiceAssistant`, which gates its open mic with the same rules), interruptions accepted or rejected with the reason: levels, durations and reasons only, never audio. The lab has a meter and a simulated cutoff.

The Live protocol details (the endpoint, the model id, message field names, audio formats) are marked `[verify]` in `web/src/otto/gemini/transports.ts`, and haven't been checked against a real endpoint. The direct `type: 'live'` transport is experimental and unsupported; Q-01 is dropped, so no check is planned (D-33).

**Dependencies:** React is bundled inside the element, so a page needs nothing else; a React app gets a second, isolated copy (`./react` itself bundles none, but the element it loads still has its own). There is no Three.js to share: the robot is one WebGL 2 shader. Before publishing, give `web/package.json` a public name and remove `private`.

**Playground:** with `npm run dev`, open http://localhost:5173/preview/. It has a live theme picker, Eyes, Head and Neck selects for what he wears, every method, an `otto:*` event log, an inline Otto, a 20-cycle mount test, and copy-paste snippets. The page's own styles are deliberately hostile, to show that none of them reach Otto.

### Sound

Otto chirps: ten tiny cues synthesised with Web Audio, no audio files (`web/src/otto/sound.ts`): `chirpConnect`, `chirpAcknowledge`, `chirpThinking`, `chirpNegative`, `chirpCelebration`, `chirpGoodbye`, and four for touch, `chirpPurr`, `chirpGiggle`, `chirpDizzy` and `chirpSqueak`. They follow the gestures: each gesture names the cue it plays when it starts in `SOUND_SETTINGS.gestureCues` (`web/src/otto.config.ts`), next to `soundEnabled` and `soundVolume`. Nothing plays from the voice state itself. Browsers only allow sound after the visitor's first click or key press: until then no audio is set up and cues are skipped. To play one yourself, `useGestureSounds(channel)` returns the controller: `sound.current?.play('chirpCelebration')`.

### Showcase website

A dark, scroll-driven showcase for Otto lives at `web/site.html` (code in `web/src/site/`, GSAP and Lenis as dev dependencies, used only by this page). It mounts the real `<Otto>` (walking robot and live chat panel) and walks through what he does, in this order: the chat, the features (in four clusters: Talk, Act, Guide, Extend), how it works (the authority chain, D-22), his faces, a Play chapter (four things to try on Otto: pet, tickle, poke, carry, each ticked off when he feels it, using `<Otto onReaction>`; code in `web/src/site/Play.tsx`, `play.ts`, `play.css`), privacy, and the customiser, then a closing call to action. Its faces chapter puts the feeling faces on a mood map (`web/src/site/MoodMap.tsx`, a listbox for keyboard and screen readers; the arrow keys move on screen) with the status faces in a strip under it, and keeps poses, gestures and the wardrobe behind a Faces | Poses | Gestures | Wardrobe tablist. The wardrobe (`web/src/site/Wardrobe.tsx`, with `outfit.ts` for the rules) has a tab per slot and a shelf of icons (inline SVG): drag a prop onto Otto, or press Enter on it, to dress him, and drag it away or press Delete to take it off; "Surprise me" picks an outfit, and Otto reacts with a face. `Site.tsx` holds what he wears and passes it as `worn` to the page's `<Otto>` and to the faces chapter's robot, so the walking Otto wears it too. The page shows as soon as its fonts are ready (self-hosted with `@fontsource`, no request to Google); the WebGL robot fades in when its code arrives. A host's own "Talk to Otto" button can open the panel with the `panelControls` prop: pass a ref and it is set to `{ open(), close() }` (`PanelControls`, exported from `web/src/otto`).

- **Run it**: `cd web && npm run dev`, then open http://localhost:5173/site.html. Start the voice server (see "Run it") for live chat.
- **Offline**: when `GET /api/v1/health` fails, the chat falls back to a recorded session, labelled as an illustrative replay, with Replay and Show all controls. The primary button then reads "Watch Otto in action" ("Watch the demo" in the nav) and scrolls to the replay instead of opening a panel that can't connect; "Try the live chat again" reruns the health check.
- **Deploy**: `npm run build` emits `dist/site.html` as a static page. Set `VITE_API_URL` to the server origin at build time, and add the site's origin to the server's `CORS_ORIGINS`. A public server should also set its caps: `MAX_TURNS_PER_SESSION` (default 40), `MAX_SESSIONS_PER_IP` (2), `MAX_SESSIONS_PER_IP_PER_HOUR` (12; 0 turns a cap off) and `TRUST_PROXY_HEADERS` (default false; set it only behind a proxy you trust, so the real client IP is used).

## Observability

Every conversation gets a random `session` id and every visitor turn a `turn` id. Each event the server records carries both (D-38): `session.open`, `turn.start`, `tool.proposed`, `policy.decided`, `tool.finished`, `action.sent`, `turn.first_audio`, `turn.end`, `session.close`, and the browser's own reports for the same turn (`client.action_verified` or `client.action_rejected`, `client.playback_started`, `client.playback_finished`). With `LOG_FORMAT=json` one conversation looks like this:

```json
{"event":"session.open","session":"8f21c3a90b4e7d12","language":"en","detail":"short"}
{"event":"turn.start","session":"8f21c3a90b4e7d12","turn":"5c0e…","input":"voice"}
{"event":"tool.proposed","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to"}
{"event":"policy.decided","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to","decision":"allow","risk":"low","request":"…"}
{"event":"tool.finished","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to","decision":"allow","status":"returned","duration_ms":3.1}
{"event":"action.sent","session":"8f21c3a90b4e7d12","turn":"5c0e…","action":"navigate"}
{"event":"client.action_verified","session":"8f21c3a90b4e7d12","turn":"5c0e…","action":"navigate"}
{"event":"turn.first_audio","session":"8f21c3a90b4e7d12","turn":"5c0e…","latency_ms":840.2}
{"event":"turn.end","session":"8f21c3a90b4e7d12","turn":"5c0e…","outcome":"complete","duration_ms":2310.5}
{"event":"client.playback_finished","session":"8f21c3a90b4e7d12","turn":"5c0e…"}
```

**What is never recorded.** Transcripts, tool arguments, page context, memory, cards, URLs and exception messages. This is enforced, not a convention: `server/app/telemetry.py` holds an allow-list of event names and of fields, each with a closed set, a fixed pattern or a bounded number, and drops anything else. A tool name the model invents is recorded as `unregistered`.

**Traces and metrics.** One OpenTelemetry span per turn (not per conversation), and `otto.*` metrics: open sessions, refusals by reason, billed session time, turn duration, time to first audio, tool calls and duration, and browser reports. Metric labels are closed enums only, never a session or turn id, so the number of series stays bounded. Export is off by default. To send them to a collector:

```bash
.venv/bin/pip install opentelemetry-exporter-otlp-proto-http
OTEL_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 .venv/bin/uvicorn app.main:app
```

Otto exports only its own spans, through providers of its own. ADK's spans can hold prompts and tool arguments, so they are never exported, and ADK's content capture is switched off as well. Prometheus, Grafana or an error tracker sit behind the collector and are your choice. If you add an error tracker, send it exception types, not messages, and tell visitors it exists.

## Deploying

- **Server**: any host that supports WebSockets (Render, Railway, Fly). Set `GEMINI_API_KEY` and `CORS_ORIGINS` (your site's exact origin; no wildcards). Free tiers sleep, and the panel shows "Waking Otto up" while the server starts.
- **Continuity (D-26)**: cross-session continuity is off by default. Set `CONTINUITY_TRUST_PROXY=true` only when a trusted host/deployment proxy injects `X-Otto-Continuity-Enabled: true` and an opaque `X-Otto-Continuity-Identity` header. The identity is consumed only on the server and is never put into browser messages, page context, prompts or logs. CI-2 stores only the app scope, task id, step id and save time in SQLite (`CONTINUITY_STORE_PATH`, default `server/data/continuity.sqlite3`), expires records after seven days, and deletes them on task completion/cancellation or **Clear saved task** in the voice panel. CI-3 supports a one-session handoff through a destination id reported by the current interface: old target/task/destination registries are cleared on navigation, and the destination interface must report the same task and step before Otto resumes it. The host maps destination ids to routes; URLs, paths and identity are never stored or sent to the model. Unrelated host/app scopes remain isolated. Without the trusted boundary, Otto keeps the existing same-tab D-20 behaviour.
- **Owner cookie (D-34)**: set `OWNER_COOKIE_SECRET` (32+ characters; `python -c "import secrets;print(secrets.token_hex(32))"`) so each browser gets an anonymous, signed, HttpOnly owner cookie. Empty means off. It is only an identity: memory and task resume stay off for it until the visitor opts in. The cookie is `SameSite=Lax` by default (`OWNER_COOKIE_SAMESITE`), so the web page and the server must be deployed on the same site (for example `app.example.com` and `api.example.com`); across unrelated domains the browser will not send it.
- **Web**: any static host. Set `VITE_API_URL` to the server's URL before `npm run build`.

## Where it came from

The voice guide, the panel and the robot wiring come from the NASA Earth Jukebox (2026 NASA Space Apps Challenge). The voice guide was first ported from the FinAssist voice assistant. The jukebox-only parts (player, sound map, data sets, weather and Planetary Computer tools) are left out. The [architecture and source-attribution register](docs/source-attribution.md) distinguishes these implemented origins from reference-only patterns and records the licence checks still required.
