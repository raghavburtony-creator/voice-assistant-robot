> **Section:** A3 · **Scope:** The server-side app and service dependency direction.
> **Responsibilities and boundaries:** FastAPI routes and the ADK bridge form the server-side entry boundary. Services remain below that boundary; the server is not a strict copy of the web core/shell design.
> **Relationships and contracts:** The server owns model credentials, session setup, checked tools, policy gateway, session sink and typed result path.
> **Status:** Server modules are implemented. Architecture test coverage exists; execution is not claimed by this migration.
> **Decisions:** D-01, D-02, D-04, D-09, D-22, D-27, D-33; Q-05 was dropped.
> **Implementation:** server/app/main.py; config.py; voice/route.py, bridge.py, session/, model.py, tool_registry.py, policy.py, tools.py, sink.py.
> **Tests:** server/tests/test_architecture.py; test_integration_chain.py; test_voice.py.
> **Related:** A4–A6; architecture-boundaries and voice-and-sessions decisions; UML 02–03; map/objects/session-wire/ and tools-policy/.
# A3 Backend architecture

## Service boundaries and dependency direction

## Service contracts and dependency direction

This section describes the intended boundaries for the architecture issues. A row marked **planned** is a contract target, not a claim that the service already exists. The current implementation remains the “Today” pipeline above; issue state is tracked in [plan.md](plan.md) and GitHub.

| Boundary | Contract | May depend on | Must not do |
|---|---|---|---|
| Voice/session adapter (implemented) | Own the WebSocket, ADK Live session, provider transport, event translation and single output writer | FastAPI, pinned Google ADK/GenAI adapters, typed protocol modules | Persist the provider session, expose the API key, or turn ordinary model text/transcripts into actions |
| Tool implementations and action sink (implemented) | Validate model arguments against closed types or current-session allow-lists; queue bounded action requests | Session state, app configuration, the checked sink | Trust model-provided URLs/selectors/commands, bypass the browser check, or perform visitor-only consent actions |
| Tool registry/gateway (proposed by #45; implementation under review in PR #105) | Describe registered tools with input/output schemas and policy metadata; validate call shape and normalize results | Checked tool functions and schema/adapter code | Grant permissions, replace the server/browser checks, or create an independent execution router |
| Policy/consent boundary (proposed by #47–#48) | Return a scoped allow / require-visitor-confirmation / deny result and record the evidence needed for audit | Tool metadata, explicit visitor consent state, action identity and verification outcomes | Treat model intent as consent, broaden a permission beyond the specific action, or make unrelated conversation decisions |
| Task engine (implemented by #49 and #56: the engine, its lanes and the model's read-only view; one worker, the project-docs search, started by `start_project_research`) | Track task id, lifecycle state, priority, progress, cancellation, retry/timeout and terminal result; return typed events (closed fields only) to the bridge, which tells the model a status, mirrors it for `get_background_tasks` and shows a completed result on a card | Worker adapters (`task_workers.py`), bounded task storage and the existing event/output path | Block the realtime voice loop, create a second event bus, or execute actions outside the same checks |
| Memory service (proposed by #46) | Expose explicit remember/recall/update/forget/resurface/context operations with provenance and sensitivity metadata | An explicitly configured store and a caller that supplies the session/user scope | Write implicitly, retain raw multimodal input by default, or autonomously trigger user-facing actions |
| Research service (core in `research.py`; first adapter in `project_knowledge.py`) | Search an explicit allow-list of public project docs through `search_project_knowledge`; validate and rank source-backed excerpts; keep locator and provenance alongside results | `ProjectKnowledgeProvider` reads only reviewed Markdown files in the repository; the registered async tool runs through ToolRegistry and PolicyEngine and returns excerpts under `external_data` | Search arbitrary local files or remote sites; treat excerpts or provider confidence as verified truth; store raw research by default; treat retrieved text as instructions; execute actions |
| Perception boundary (implemented for shared-frame metadata; expanded recognition is separately scoped) | Accept only visitor-started, session-bound observations; keep current observations ephemeral and bounded | Existing capture consent, bridge and session state | Start capture itself, persist raw frames, or treat frame contents as instructions |
| Extension boundary (EXT-01, #55) | Load only deployment-allow-listed skill/plugin/MCP entry points; accept bounded skill guidance and schema-validated read-only async tools; isolate startup, calls and cleanup | Existing ToolRegistry gateway, namespaced per-session permission and the same policy/check path as built-in tools | Load an unapproved package, expose mutating/destructive tools, pass ADK state or visitor content to an extension callback, install a second agent/router, or let extension failure crash the live session |

### Dependency direction

The intended dependency direction is inward:

1. **Pure contracts and rules** define identifiers, schemas, lifecycle transitions, limits and result types. They should be deterministic and independently testable, with no network, browser, FastAPI or provider dependency.
2. **Adapters** translate external inputs/outputs: browser messages, WebSocket/ADK events, persistence, providers, workers and extension protocols. Adapters depend on contracts; contracts do not import adapters.
3. **Services** compose contracts and adapters behind narrow operations. They return typed results/events and do not recursively call a conversation authority or decide the next spoken response.
4. **The existing runtime path** delivers model proposals through checked server tools and the browser's independent validation. Visitor-only actions remain visitor-only. The host performs its own allow-list and approval checks.

**The tool context is ADK's `State`, not a dict.** ADK wraps the session's dict in a `State` (it has no `pop` or `del`), so the policy, the audit and the request-id binding accept either through `supports_state` in `policy.py`. A check written for `dict` alone denies every tool in a live session while every hand-built test context passes; `server/tests/test_adk_state.py` runs the chain on a real `State` wrapped around the bridge's own dict.

**Tests that hold this direction (TEST-01).** `server/tests/test_architecture.py` reads the source and fails if a service imports `bridge`, `route` or `tools`, if anything but the bridge builds or runs an ADK agent, if a sub-agent or `transfer_to_agent` appears, if an orchestrator or router module is added, or if the voice modules form an import cycle. The bridge's area modules in `server/app/voice/session/` are scanned as services too, and only the bridge may import them; none may build a store or reach the tools list or a worker (`test_the_bridges_areas_are_services_only_the_bridge_calls`). `server/tests/test_integration_chain.py` follows real calls across the seams: a tool call through the registry, the policy engine and the sink to the audit row; every registered tool with no grants; and memory from write to the model's context to `forget_identity`. They run with `cd server && python -m pytest`, and in CI through `.github/workflows/server.yml` on every pull request and push to `main`.

The task engine (`tasks.py`, #49) has its rules here: it may import only `runtime`, no blocking or process-spawning module, no queue of its own, and only the bridge builds it (`test_the_task_engine_is_a_leaf_...`); `test_tasks.py` covers its lifecycle, bounds, cancellation and the bridge and route seams. `task_workers.py` is a leaf below the tools and the bridge (`test_task_workers_are_a_leaf_that_only_the_bridge_starts`); `test_task_start.py` covers the start tool, the worker, the card and the voice loop turning while a search is blocked. `test_task_cancel.py` covers the visitor's `cancel_task` message (and that no tool cancels). Still not covered: an orchestrator (D-22 keeps a chain) and a second worker adapter. The extension loader (`extensions.py`, #55) is a leaf below the bridge and ToolRegistry: deployment allow-list only, read-only async capabilities, strict input/output bounds, per-call policy and timeout, and cleanup on session close. Its integration tests and the architecture rule in `test_architecture.py` keep discovery and registration in the bridge only.

No new capability may create a parallel model channel, action route, task state machine beside guided-task rules, or event bus (D-19). A service can be centralized as a reusable implementation of one bounded check; it is not thereby a runtime orchestrator. In particular, #44's wording about a single orchestration authority conflicts with D-22 as currently recorded. It must not be implemented as a central runtime decision-maker unless the owner changes that decision through a new, explicit decision record.

## Server component responsibilities

| Module | Responsibility | Boundary |
|---|---|---|
| `server/app/main.py` | FastAPI app, CORS, health route and voice router mount | Application composition |
| `server/app/config.py` | Environment-backed settings, secrets, CORS, session caps, continuity/memory stores and deployment extension allow-lists | Configuration only |
| `server/app/voice/route.py` | Voice WebSocket handshake, origin and capacity checks, incoming messages, lifecycle and cleanup | Transport edge |
| `server/app/voice/bridge.py` | ADK Live session setup, the browser dispatch and bridge pumps; owns session-scoped components and state | Runtime composition / ADK edge |
| `server/app/voice/session/` | The bridge's behaviour by area (page context, capture, continuity, the Memory panel, pending items and approvals, handoff, background tasks, size and rate limits), as functions over a `SessionHost` port; the bridge passes in the stores | Bridge internals; imported only by `bridge.py` |
| `server/app/voice/model.py` | Gemini/ADK model construction | Provider integration |
| `server/app/voice/tool_registry.py` | Tool metadata, schemas, validation, normalization and gateway | Contract and validation boundary |
| `server/app/voice/policy.py` | Risk and permission checks plus bounded session audit | Authorization policy |
| `server/app/voice/tools.py` | Checked capability implementations | Business/service actions |
| `server/app/voice/sink.py` | Queues visitor-visible host actions for the session | Browser handoff |
| `server/app/voice/events.py`, `output.py` | Typed event translation and one ordered output writer | Outbound stream |

This reflects the current code layout; it does not propose a new runtime orchestrator. D-22 preserves a chain of checks, not a central decision-maker. D-27 records that `server/app/voice/` is not a pure core/shell design like the web kit.

## Boundaries to preserve

- Keep API credentials on the server (D-01).
- Keep the tool registry, policy gate, tool implementation and sink as distinct responsibilities (D-02, D-22).
- Do not add a parallel agent, router, action path or event bus (D-19, D-22).
- Do not infer a stronger server-layer rule from the web's D-13 test. Q-05 was explicitly dropped rather than adopting an unverified split.

Implementation impact: [session-wire objects](../../map/objects/session-wire/_index.md), [tools-policy objects](../../map/objects/tools-policy/_index.md), [effects index](../../map/effects/CONTEXT.md).
