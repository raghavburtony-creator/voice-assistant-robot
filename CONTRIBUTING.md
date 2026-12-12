# Contributing

How a piece of work moves from an issue to a merged pull request. The decisions are in [docs/decisions/README.md](docs/decisions/README.md), the plan in [docs/architecture/plan.md](docs/architecture/plan.md), and what to read for a given task in the routing table in [docs/README.md](docs/README.md). Otto is maintained by Raghav Burtony.

## From issue to merged PR

1. **Define.** Open the issue with a template: **Task** (one PR's worth), **Epic** (a capability), **Architecture question** (investigates a `Q-xx`), or **Bug report**. Fill every section. Under *Read first*, name the decisions and the [docs/README.md](docs/README.md) routing-table row. Add one `type:`, one `priority:` and one `difficulty:` label, the `area:` labels it touches, and a milestone if it is scheduled.
2. **Check dependencies.** Read *Blocked by*. If a blocking issue is open, the issue gets `status: blocked` and waits. If it depends on an open `Q-xx`, it gets `status: needs-decision` and waits for that question, and no one picks an answer in code. If you find a new conflict or an unknown while working, add a `Q-xx` row to the relevant `docs/decisions/` topic file and its index, and say so in the issue.
3. **Inspect the repository.** Load the routing-table row and the decisions it names, then the code they point to. Check that the issue still matches the code. If it doesn't, comment on the issue before you write code.
4. **Implement** on a feature branch, one issue per branch. Keep to *Scope*, and follow the [rules for code](#rules-for-code). Mark an unavoidable guess with `ASSUMPTION:`.
5. **Test.** New behaviour gets a test (`server/tests/` or a `*.test.ts`). Run every check under [Build, test and lint](#build-test-and-lint) and say in the PR which ones you couldn't run.
6. **Update docs** in the same PR: the README section for any behaviour change, the routing row for a new area, and the relevant `docs/decisions/` topic file and `docs/decisions/README.md` index for a new or changed decision.
7. **Open the PR** against `main` and fill in the PR template (`.github/pull_request_template.md`): `Closes #n`, each *Done when* item with how it was checked, and the real check results. Mention any decision it changes in the title.
8. **Review and merge.** The maintainer reviews every PR and squash-merges it into `main`. A PR that adds or changes a decision, or answers a `Q-xx`, needs the maintainer's explicit sign-off (D-19).

An epic closes when its sub-issues are closed and its *Done when* holds. A question closes when a PR adds the answering `D-xx` or marks it `dropped`.

## Build, test and lint

Requirements: Node.js 22+, Python 3.11+. A Gemini key is needed only for real voice sessions.

```bash
# Install
cd server && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && cp -n .env.example .env
cd web && npm ci

# Dev
cd server && .venv/bin/uvicorn app.main:app --reload --port 8000
cd web && npm run dev            # http://localhost:5173; /lab.html and /preview/ need no key

# Test, typecheck, build (run all before a PR)
cd server && .venv/bin/python -m pytest
cd web && npm test && npm run typecheck && npm run build
cd web && npm run build:lib      # when element/, react/, gemini/ or the public API changes; ends with scripts/check-dist.mjs
cd web && npm run test:e2e       # Playwright, Chromium; first run: npx playwright install chromium
# A Chromium already on the machine instead of Playwright's download: PLAYWRIGHT_CHROMIUM=/path/to/chrome npm run test:e2e
```

No linter or formatter is configured. `npm run typecheck` (`tsc -b`) is the strictest static check.

## Rules for code

- **The model's output is untrusted.** Every tool argument is checked on the server (`server/app/voice/tools.py`), and every action is checked again in the browser (`toAssistantAction` in `web/src/otto/messages.ts`) (D-02).
- **The Gemini key never reaches the browser** (D-01). No `VITE_` variable holds a secret. `CORS_ORIGINS` is an explicit list; no wildcard (D-09).
- **The page snapshot is privacy-filtered (D-17).** It never reads `[data-otto-private]`, Otto's own panel, password, hidden or payment fields, or any typed value, and is sent only while a conversation is open. Don't add an option that turns an exclusion off.
- **Two channels (D-18).** Speech stays plain; what must be read goes on a `show_card` card, rendered as text: no HTML, no links from the model.
- **Two configs, one list.** Pages and commands live in `web/src/otto.config.ts` and `server/app/voice/app_config.py`, plus the `PageId` and `Command` literals in `tools.py`. Change all of them together; `server/tests/test_voice.py` checks they match (D-03).
- **The wire protocol has two ends.** A message type added in `server/app/voice/bridge.py` or `route.py` needs its schema in `messageSchema` in `web/src/otto/messages.ts`, its handler, and `web/src/lab/fakeServer.ts`. Both ends ship in the same change. Binary frames stay 16 kHz mono PCM16 up and 24 kHz mono PCM16 down.
- **Live audio is billed per minute.** Keep the session caps (`max_session_seconds`, `max_sessions` in `server/app/config.py`) (D-04).
- **Otto is decorative.** The robot is hidden from screen readers. Everything he says or does is also in the panel as text (D-06).
- **Reduced motion:** body motion and walking stop (he snaps); the mouth still moves (D-07).
- **No sound before a user gesture.** Cues are synthesised with Web Audio; no audio files (D-11).
- **Nothing leaks.** Stop and disconnect audio nodes, cancel frame loops, remove listeners and release the WebGL context on unmount. `<otto-mascot>` must survive 20 mount and unmount cycles clean.
- **Layers (D-13).** In `web/src/otto/`, *core* files are pure rules and data: no React, no packages, no browser globals, no app config, and they import only core. The list is `CORE` in `web/src/otto/layers.test.ts`. Everything else in the kit is *shell* and may read `otto.config.ts`. The kit never imports `App.tsx`, `main.tsx` or the lab, and `<otto-mascot>` never reaches `otto.config.ts`.
- **Pinned where it matters.** `google-genai` and `google-adk` are pinned exactly in `server/requirements.txt`; keep them pinned and check an API against that version before using it.
- Don't invent config keys, message types, tools or library APIs that aren't in the code or the docs.

## Labels

Defined in [.github/labels.json](.github/labels.json), which a workflow (`.github/workflows/sync-labels.yml`) applies to the repository. Edit that file, never the labels on GitHub by hand, and keep this table in step: `server/tests/test_docs.py` checks both.

Every issue has one `type:`, one `priority:` and, unless it is an epic, one `difficulty:`. `status:` and `area:` labels are added as they apply.

| Label | Meaning |
|---|---|
| `type: epic` | A product capability made of several issues. No code of its own. |
| `type: feature` | New behaviour a visitor or a host developer can see. |
| `type: bug` | Behaviour that breaks the README or a decision. |
| `type: docs` | Docs only: README and docs/. |
| `type: chore` | Tooling, tests, CI or refactoring with no change in behaviour. |
| `type: question` | An investigation that answers a Q-xx in docs/decisions/README.md. |
| `priority: p0` | A security, privacy or cost rule is broken (D-01, D-04, D-09, D-17). Drop other work. |
| `priority: p1` | Blocks the current milestone. |
| `priority: p2` | Planned for the current or next milestone. |
| `priority: p3` | Worth doing; not scheduled. |
| `difficulty: starter` | One area, a few files, all named by the routing table. |
| `difficulty: intermediate` | Crosses one boundary: both ends of the protocol, or core and shell. |
| `difficulty: advanced` | Several areas, or an open question nearby. Read the decisions first. |
| `status: blocked` | Waits on another issue, named under Blocked by. |
| `status: needs-decision` | Waits on a Q-xx in docs/decisions/README.md. Don't pick an answer in code. |
| `area: server` | server/: route, bridge, tools, config. |
| `area: kit` | web/src/otto/: guidance, awareness, context, the panel. |
| `area: voice` | Live audio, playback, barge-in, wake word, sound. |
| `area: robot` | The robot, faces, gestures, movement. |
| `area: packaging` | `<otto-mascot>`, the adapters, the library build. |

## Milestones

A milestone is a release: a set of issues that ship together and that a visitor or a host developer would notice. Milestones are not areas or difficulty levels, and an epic may span several of them. Defined in [.github/milestones.json](.github/milestones.json).

| Milestone | What ships |
|---|---|
| 0.2 Task-aware Otto, in page | The model knows which guided task is running, where the visitor is in it, and what the app is busy with, within one page session. Nothing new is stored. |
| 0.3 Task continuity | A guided task survives a reload in the same tab, as D-20 decides. |
| 0.6 Personal memory | Otto remembers what the web visitor tells him across restarts, recalls it when asked, and shows and forgets it on request. |
| 0.7 Extensions and MCP | Skills and MCP servers add tools to Otto through the existing tool gateway and policy, without changing the orchestrator. |
| 0.9 Durable tasks, approvals and delivery | Background work, approvals and Otto's replies survive a restart of the server or a reload of the browser tab; work that needs the visitor waits as a pending item until answered. |

Unscheduled work has no milestone. Give it one when it is planned, not when it is filed.
