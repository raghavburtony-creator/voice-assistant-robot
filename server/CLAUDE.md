# server/CLAUDE.md — the backend

Python 3.11+, FastAPI, pydantic-settings, Google ADK and `google-genai` (both pinned exactly in `requirements.txt`). Every rule in the root [CLAUDE.md](../CLAUDE.md) still applies. This file adds the map. For a task, start from its row in the [routing table](../docs/README.md). Load only the decision topic files and architecture fragments named there; use its UML and map links when the change affects a flow or implementation dependency.

## Commands

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && cp -n .env.example .env
.venv/bin/uvicorn app.main:app --reload --port 8000     # needs GEMINI_API_KEY only for real voice
.venv/bin/python -m pytest                              # all tests; no key or network needed
.venv/bin/python -m pytest tests/test_voice.py -q       # one area
```

## Module map (`app/`)

| File | Owns |
|---|---|
| `main.py` | The FastAPI app, CORS middleware, `/api/v1/health`, mounting the voice router |
| `telemetry.py` | Correlated telemetry (D-38): the allow-listed `event()`, turns and their spans, `otto.*` metrics, JSON logs, OTLP export of Otto's spans only. A leaf: no voice imports |
| `config.py` | `settings`: the key (a `SecretStr`), `CORS_ORIGINS` (no wildcard, D-09), `max_session_seconds` / `max_sessions` (D-04), extensions, continuity, owner cookie (`OWNER_COOKIE_SECRET`, D-34) |
| `voice/route.py` | The `/api/v1/voice/live` WebSocket. Its **docstring is the wire protocol** (both directions). Origin check, the busy check, the start timeout, `_active`, `_scrub` |
| `voice/bridge.py` | The one entry point (D-22): the process-wide stores and hooks, `connect_adk` (the ADK `Runner.run_live` session, pinned compression/resumption config and agent) and `Bridge`: all per-session state, the `browser_to_model` dispatch, the model, outbox and output pumps, `avatar`, `_deliver`, `_start_task` (only the bridge reaches worker kinds), `close()`, and thin methods that delegate to `voice/session/` with the stores it owns |
| `voice/session/` | The bridge's behaviour split by area, as functions over a `SessionHost` (`ports.py`): `limits.py` (size and rate caps, `context_bytes`, `task_specs`; re-exported from `bridge.py`), `page_context.py` (`set_page`, `update_context`), `capture.py` (`set_capture`, `send_frame`), `continuity_flow.py` (persist, resume, withdraw), `memory_panel.py` (memory consent, panel state, switch, forget), `inbox.py` (pending items, `answer_approval`, approval requests, outbox ack and delivery), `handoff_flow.py` (options, save, seed), `background.py` (task events and endings to the model, result cards, cancel/pause/resume, the durable-work switch). Only the bridge imports it; an area builds no store and imports no bridge, route, tools, worker or SDK (`test_architecture.py`) |
| `voice/events.py`, `output.py` | Typed model events, and the one ordered writer to the browser (`interrupted` drops queued speech) |
| `voice/tools.py` | Otto's checked tools and `TOOL_FUNCTIONS`. Every argument is checked against a `Literal` or an allow-list (D-02). The `PageId` and `Command` literals live here |
| `voice/tool_registry.py` | Tool metadata, the policy gate, schemas, validation, the result envelope |
| `voice/policy.py` | Risk, permission decisions, consent receipts, the bounded session audit (D-22); a high-risk tool asks `approvals` |
| `voice/approvals.py` | `ApprovalCenter`: one row per request, bound to an argument hash, allow-once, 120 s; the durable policy audit (D-35). Only the bridge calls `decide` (`session/inbox.py` `answer_approval` for the visitor's answer, and the task-approval hook in `bridge.py`) |
| `voice/sink.py` | Checked actions waiting for one browser session, kept out of the serialisable ADK state |
| `voice/app_config.py` | **Edit per project:** pages, commands, languages, `system_instruction`. Must match `web/src/otto.config.ts` (D-03) |
| `voice/runtime.py`, `context.py` | Checks for runtime page ids and labels, and page-scoped context rules (D-23) |
| `voice/tasks.py` | The task engine: one per process, long work beside the live session, never inside it; durable for an opted-in owner |
| `voice/task_store.py`, `voice/work_db.py`, `voice/outbox.py`, `voice/handoff.py` | Durable work, checked result cards and one-use ID-only task/decision handoffs; hashed owner key, expiry, shared purge and forget lifecycle |
| `voice/task_workers.py` | Worker adapters for the engine (today the project-docs search). A leaf that returns a string; the bridge starts it and shows the result on a card |
| `voice/avatar.py`, `environmental.py`, `perception.py` | The `avatar` message, camera-awareness proposals (D-30), the perception gateway |
| `voice/memory_service.py`, `memory_consent.py` | Identity-scoped memory, and visitor-confirmed memory proposals (D-26) |
| `voice/privacy.py`, `forget.py` | What may be stored, redaction, forgetting one visitor (D-17), including handoff-note retention |
| `voice/continuity.py`, `continuity_store.py` | Host-supplied identity, the signed anonymous owner cookie (D-34; `memory_opt_in`/`tasks_opt_in` stay off for it), and the SQLite guided-task record (D-20) |
| `voice/context_steward.py` | Per-session final prompt-usage thresholds (80% warning, 95% critical); no usage history is stored |
| `voice/extensions.py` | Opt-in, read-only skills, plugins and MCP adapters (`OTTO_ENABLED_EXTENSIONS`) |
| `voice/research.py` | Provider-neutral retrieval, ranking and provenance |
| `voice/model.py` | The Gemini model with the server's key. The only place the key is used |

## The life of one session (`route.py`)

1. **Origin check.** A missing or foreign Origin is refused with 1008 when `origin_required` (production).
2. `accept`. Then `not_configured` if there's no key, then **`busy` if `_active >= max_sessions`**. Both checks run *before* any ADK work.
3. Wait at most 10 s for the `start` message, then sanitise language, page, title and detail.
4. `_active += 1`, then `_run`, which opens the ADK session, seeds any consumed visitor-approved task/decision ID selection, sends `ready` and runs the four pumps (browser, model, outbox, output) under `_wait` (capped by `max_session_seconds`). **The `finally` does `_active -= 1` exactly once.**
5. `_wait` cancels and awaits the pumps still pending. A `WebSocketDisconnect` is a normal end, never `upstream`. Errors go out through `_scrub`, so the key can't leak.

When you change this flow, keep every rule in "Session caps" and "Async in the server" in the root CLAUDE.md's review guidelines.

## Recipes

- **Add a tool:** follow README "Adding a tool". Implement and check it in `tools.py`, register it in `tool_registry.py`, add its policy in `policy.py`, mention it in `system_instruction` in `app_config.py`, add its action to `messageSchema` in `web/src/otto/messages.ts` and to `fakeServer.ts`, and test it in `tests/test_voice.py`.
- **Add a message type:** update the `route.py` docstring and `bridge.py` (the `browser_to_model` dispatch, plus a thin `Bridge` method if needed), put its behaviour in the matching area module in `voice/session/`, then the web end in the same PR (see web/CLAUDE.md).
- **Add a page or command:** change `app_config.py`, the literals in `tools.py` and `web/src/otto.config.ts` together. `test_voice.py` checks they match.

## Tests (`tests/`)

| Test | Covers |
|---|---|
| `test_voice.py` | The route end to end with a fake Gemini session, the tools, and config parity with the web app |
| `test_voice_split.py` | Typed events, the one output writer, interruption |
| `test_architecture.py`, `test_integration_chain.py`, `test_orchestration_contract.py` | The D-22 authority chain: dependency direction (including `voice/session/`: only the bridge imports it), tool → policy → host receipt → model |
| `test_tool_registry.py`, `test_adk_state.py` | Registry envelopes; tools working on ADK's `State` |
| `test_approvals.py` | Approval expiry, argument binding, allow-once, restart, audit retention, and that only the browser's answer approves |
| `test_durable_tasks.py`, `test_outbox.py`, `test_handoff.py`, `test_context_steward.py` | Restart recovery, pause and resume, inputs, retention, consent, outbox delivery, handoff consumption/expiry and context thresholds |
| `test_tasks.py`, `test_task_start.py`, `test_task_cancel.py` | Task engine lifecycle, bounds, cancellation; starting a task by voice, its worker, its card, and the voice loop turning meanwhile; the visitor's `cancel_task` |
| `test_privacy.py`, `test_memory_*.py`, `test_continuity*.py` | Storage, redaction, consent, forgetting, continuity |
| `test_extensions.py`, `test_research.py`, `test_perception.py`, `test_environmental.py`, `test_avatar.py` | The capability layers |
| `test_telemetry.py` | The telemetry allow-list, session and turn correlation across tasks, tool events, spans and metrics, browser reports and their budget |
| `test_docs.py` | Decision numbering and index, labels and milestones vs CONTRIBUTING.md, the issue templates |

Tests that run the route replace `route.connect_adk` with a fake (`monkeypatch.setattr(route, "connect_adk", ...)` in `test_voice.py`), so no test touches the network. `conftest.py` keeps the continuity store in a temp directory, outside the repo.
