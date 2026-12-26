# Decision register

This is the single index for Otto's accepted decisions (`D-xx`) and open/resolved questions (`Q-xx`). The authoritative record for each ID lives in exactly one topic file. Never delete, renumber or reuse an ID.

**Authority.** An accepted D-record has higher architectural authority than an architecture fragment, product narrative, diagram, map card or agent instruction. A Q-record preserves unresolved or historically resolved uncertainty; it does not authorise an implementer to choose an answer. See the [architecture index](../architecture/README.md) and the [documentation entry point](../README.md).

## Topic files

| Topic | Records |
|---|---|
| [scope-and-process.md](scope-and-process.md) | Scope, change process, project shape and deferred renderer choice |
| [architecture-boundaries.md](architecture-boundaries.md) | Layering and runtime authority boundaries |
| [voice-and-sessions.md](voice-and-sessions.md) | Credentials, sessions, audio and provider boundary |
| [contracts-and-protocol.md](contracts-and-protocol.md) | Page/command contracts, runtime registration and voice/card channels |
| [tools-and-permissions.md](tools-and-permissions.md) | Checked tools, guidance authority and environmental proposals |
| [memory-and-privacy.md](memory-and-privacy.md) | Capture, memory, identity, retention, consent and forgetting |
| [extensions-and-tasks.md](extensions-and-tasks.md) | Same-tab task continuity and extension/durable task direction |
| [frontend-and-packaging.md](frontend-and-packaging.md) | Robot presentation, accessibility, assets and package entry points; includes retired sign-language decision history |

## Complete ID index

| ID | Title / question | Area | Topic file | Status |
|---|---|---|---|---|
| D-01 | The Gemini key stays on the server | security | [voice-and-sessions](voice-and-sessions.md) | current |
| D-02 | Every action is checked twice | security | [tools-and-permissions](tools-and-permissions.md) | current |
| D-03 | Pages and commands are listed in both configs | contracts | [contracts-and-protocol](contracts-and-protocol.md) | superseded by D-45 |
| D-04 | Sessions are capped in length and number | cost | [voice-and-sessions](voice-and-sessions.md) | current |
| D-05 | The microphone is silent while Otto is audible | voice | [voice-and-sessions](voice-and-sessions.md) | current |
| D-06 | The robot is decorative | accessibility | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-07 | Reduced motion stops the body, not the mouth | accessibility | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-08 | "Hey Otto" is off until the visitor turns it on | privacy | [voice-and-sessions](voice-and-sessions.md) | current |
| D-09 | CORS lists explicit origins | security | [voice-and-sessions](voice-and-sessions.md) | current |
| D-10 | The initial clay renderer was vendored, with marked changes | robot | [frontend-and-packaging](frontend-and-packaging.md) | superseded by D-39 |
| D-11 | Sound is synthesised and waits for a gesture | sound | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-12 | One shader, no 3D library | robot | [frontend-and-packaging](frontend-and-packaging.md) | superseded by D-42 |
| D-13 | The web kit has two layers, and the dependency points inward | layers | [architecture-boundaries](architecture-boundaries.md) | current |
| D-14 | Guidance: the host says what, Otto decides how | guidance | [tools-and-permissions](tools-and-permissions.md) | current |
| D-15 | Adapters are optional subpaths | packaging | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-16 | Otto sees task progress and offers help himself; the voice can start offered tasks | guidance | [tools-and-permissions](tools-and-permissions.md) | current |
| D-17 | The page snapshot is privacy-filtered, budgeted and sent only while talking | privacy | [memory-and-privacy](memory-and-privacy.md) | current |
| D-18 | Two channels: the voice speaks plainly, cards carry what must be read | channels | [contracts-and-protocol](contracts-and-protocol.md) | current |
| D-19 | New capabilities extend the existing pipeline | architecture | [scope-and-process](scope-and-process.md) | current |
| D-20 | A running task survives a reload in the same tab, as ids only | tasks | [extensions-and-tasks](extensions-and-tasks.md) | current |
| D-21 | Camera and screen are sent only while the visitor shares them, as still frames, and never kept | privacy | [memory-and-privacy](memory-and-privacy.md) | superseded by D-48 |
| D-22 | Runtime authority is a chain of checks, not one component | architecture | [architecture-boundaries](architecture-boundaries.md) | current |
| D-23 | What the page may report at runtime, and what the deployment must register | contracts | [contracts-and-protocol](contracts-and-protocol.md) | current |
| D-24 | Desktop context is opt-in, metadata-only and limited to the active conversation | privacy | [memory-and-privacy](memory-and-privacy.md) | superseded by D-32 |
| D-25 | Desktop actions require per-action approval and a closed native allow-list | security | [memory-and-privacy](memory-and-privacy.md) | superseded by D-32 |
| D-26 | Continuity identity is supplied by the host; cross-session task state is opt-in and bounded | continuity, privacy | [memory-and-privacy](memory-and-privacy.md) | amended by D-34 |
| D-27 | The server voice layer is not a pure core/shell architecture | layers | [architecture-boundaries](architecture-boundaries.md) | current |
| D-28 | Defer spatial/AR renderer selection until a target is specified | robot, architecture | [scope-and-process](scope-and-process.md) | superseded by D-44 |
| D-29 | Sign recognition uses a dedicated temporal adapter and text-only handoff | accessibility, privacy | [frontend-and-packaging](frontend-and-packaging.md) | amended by D-41 |
| D-30 | Environmental observations propose bounded checked awareness events | awareness, privacy | [tools-and-permissions](tools-and-permissions.md) | superseded by D-48 |
| D-31 | Local hand control is independently consented and stays on the device | privacy, accessibility | [memory-and-privacy](memory-and-privacy.md) | superseded by D-43 |
| D-32 | Otto is web-only | architecture, scope | [scope-and-process](scope-and-process.md) | current |
| D-33 | The production voice path is Otto's server-owned provider adapter | voice, architecture | [voice-and-sessions](voice-and-sessions.md) | current |
| D-34 | A web visitor's memory belongs to an anonymous per-browser owner | memory, privacy | [memory-and-privacy](memory-and-privacy.md) | current |
| D-35 | Durable work belongs to the web owner, is separately consented and time-bounded | persistence, privacy | [memory-and-privacy](memory-and-privacy.md) | amended by D-36 |
| D-36 | Durable task results use an acknowledged web reconnect outbox | persistence, delivery | [memory-and-privacy](memory-and-privacy.md) | current |
| D-37 | Long Gemini Live sessions use bounded compression and visitor-approved ID-only web handoff | voice, context, privacy | [memory-and-privacy](memory-and-privacy.md) | current |
| D-38 | Telemetry is correlated by session and turn, and carries no user content | observability, privacy | [voice-and-sessions](voice-and-sessions.md) | current |
| D-39 | Otto's clay renderer is independently authored | robot, packaging | [frontend-and-packaging](frontend-and-packaging.md) | amended by D-42 |
| D-40 | The browser Gemini bridge is proxy-only | voice, packaging | [voice-and-sessions](voice-and-sessions.md) | current |
| D-41 | The retired sign-language prototype is removed from the shipped source | accessibility, privacy | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-42 | Otto is a posed clay mesh, drawn in WebGL 2 with no 3D library | robot, packaging | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-43 | Hand control moves out of Otto into its own repository | architecture, scope | [scope-and-process](scope-and-process.md) | amended by D-44 |
| D-44 | Phone AR is removed from Otto | architecture, scope | [scope-and-process](scope-and-process.md) | current |
| D-45 | One site map file for pages, sections, FAQ and commands, and `lead_to` | contracts | [contracts-and-protocol](contracts-and-protocol.md) | current |
| D-46 | `otto-mascot/navigation` is the browser link for actions on a page without React | packaging, contracts | [frontend-and-packaging](frontend-and-packaging.md) | current |
| D-47 | Accessibility profiles change the page only by id, for this visit, and are never remembered | privacy, accessibility | [memory-and-privacy](memory-and-privacy.md) | current |
| D-48 | Camera and screen sharing move out of Otto | architecture, scope, privacy | [scope-and-process](scope-and-process.md) | current |
| Q-01 | Gemini Live wire and provider boundary | question | [voice-and-sessions](voice-and-sessions.md) | dropped |
| Q-02 | Task-state storage and retention | question | [extensions-and-tasks](extensions-and-tasks.md) | answered by D-20 |
| Q-03 | Visitor identity across sessions/interfaces | question | [memory-and-privacy](memory-and-privacy.md) | answered by D-26 |
| Q-04 | Runtime authority chain or single component | question | [architecture-boundaries](architecture-boundaries.md) | answered by D-22 |
| Q-05 | Whether to enforce a server core/shell boundary | question | [architecture-boundaries](architecture-boundaries.md) | dropped |
| Q-06 | Spatial/AR renderer target | question | [scope-and-process](scope-and-process.md) | answered by D-28 |
| Q-07 | Camera/screen consent and privacy | question | [memory-and-privacy](memory-and-privacy.md) | answered by D-21 |
| Q-08 | Runtime page/command/target allow-lists | question | [contracts-and-protocol](contracts-and-protocol.md) | answered by D-23 |
| Q-09 | Sign-language pilot scope and community validation | question | [frontend-and-packaging](frontend-and-packaging.md) | dropped |
| Q-10 | Environmental proposal/reaction path | question | [tools-and-permissions](tools-and-permissions.md) | answered by D-30 |
| Q-11 | Desktop window context and control | question | [scope-and-process](scope-and-process.md) | dropped |
| Q-12 | Persistent personal memory for web visitors | question | [memory-and-privacy](memory-and-privacy.md) | answered by D-34 |
| Q-13 | Desktop pointer and hand-control scope | question | [scope-and-process](scope-and-process.md) | dropped |
| Q-14 | Persistent assistant state and retention | question | [memory-and-privacy](memory-and-privacy.md) | answered by D-35 |
| Q-15 | Owner identity for web visitor memory | question | [memory-and-privacy](memory-and-privacy.md) | answered by D-34 |
| Q-16 | One server for several sites (site keys) | question | [contracts-and-protocol](contracts-and-protocol.md) | open |
| Q-17 | Voice form filling: authority, confirmation and excluded fields | question | [tools-and-permissions](tools-and-permissions.md) | open |

## Rules for entries

## Rules for entries

- Take the next free number. Next free: **D-49**, **Q-18**. Before using one, check `main` and the open PRs for the same number. `server/tests/test_docs.py` (checks all topic files and this index) fails if a number repeats, if this line is wrong, or if the index below misses an entry.
- A decision is a `## D-xx` section with **Decision**, **Why** and **Where** (the code or test that enforces it). Change one only in a PR that says so in its title.
- A decision's status is in the index: `current`, `amended by D-xx` (the newer record says what changed; the old one stays), or `superseded by D-xx`. Never delete a decision or reuse its number.
- An open question is a row in the table at the end: ID, question, what it blocks, owner, status (`open`, `answered by D-xx`, `dropped`). An issue that waits on one gets the `status: needs-decision` label and links the `Q-xx`. Use the **Question** issue template to investigate one.
- Answer a question with a new decision. Set the question's status to `answered by D-xx`, and leave the row.
- When a decision changes behaviour, update the root `README.md` and the routing table in [documentation index](../README.md) in the same commit.
- [architecture index](../architecture/README.md) describes how the decisions fit together. It doesn't make decisions.


## Questions and conflicts

Every Q-row remains in its owning topic file with its original full question, blocking context, owner and status. A question is answered only by a new D-record; the old Q-row remains and changes to `answered by D-xx`. A dropped question stays visible as `dropped`. When two current authoritative sources conflict, add a Q-record and stop the dependent implementation until the owner resolves it.