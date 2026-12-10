> **Section:** A8 · **Scope:** The in-session task engine, opt-in extension lifecycle and multimodal/perception attachment points.
> **Responsibilities and boundaries:** Tasks run beside the voice loop under bridge ownership; extensions are deployment-enabled and contribute bounded capabilities/guidance through the existing registry; perception is consent-bound and transient.
> **Relationships and contracts:** Task transitions/cancellation are governed by TaskEngine. Extension tools pass through ToolRegistry and PermissionPolicy. Perception proposals are validated before entering existing awareness/runtime paths.
> **Status:** Task engine and extension loader are implemented in source with dedicated tests. No extension is enabled by default. The task engine is process-wide and durable for an opted-in owner (TASK-02, #172, D-35); approvals and the policy audit are persistent (POL-03, #173); pending items (`needs_you`, #174) are implemented; completed durable task cards use the web outbox (OUT-01, #175, D-36); CTX-01 adds a visitor-approved ID-only task/decision selection, never automatic conversation content.
> **Decisions:** D-16, D-19, D-20, D-21, D-22, D-30, D-35, D-36; Q-02, Q-10, Q-14.
> **Implementation:** server/app/voice/tasks.py; task_store.py; work_db.py; outbox.py; handoff.py; context_steward.py; task_workers.py; extensions.py; bridge.py; session/background.py; session/inbox.py; session/handoff_flow.py; route.py; config.py; perception.py; environmental.py; web/src/otto/guidance/; web/src/otto/messages.ts; useVoiceAssistant.ts; VoiceAssistant.tsx; lab/fakeServer.ts.
> **Tests:** server/tests/test_tasks.py; test_durable_tasks.py; test_outbox.py; test_handoff.py; test_context_steward.py; test_voice.py; test_privacy.py; test_task_start.py; test_task_cancel.py; test_extensions.py; test_environmental.py; web/src/otto/messages.test.ts; web/src/lab/fakeServer.test.ts; CI map link checker.
> **Related:** A6–A7, A10–A12; extensions-and-tasks and tools-and-permissions decisions; UML 02, 05, 06; map/processes/background-task.md and guided-task-run.md.
# A8 Tasks, extensions and perception

## Long-running task engine

`server/app/voice/tasks.py` implements bounded asynchronous work beside the live voice loop. It is a pure asyncio leaf; one engine serves the whole process (created in `bridge.py`, started and closed by the app lifespan) and each session attaches to its owner's tasks. For an owner who switched durable work on, tasks are written through to SQLite (`task_store.py`, `work_db.py`) and a restart re-runs the resumable ones, delivering only inputs never taken; the README's "Task engine" section has the contract. Workers are supplied by the server, not by model-generated code. Progress uses the existing avatar/event path; this module adds no new event bus, tool or action route.

The implemented state vocabulary is `created`, `queued`, `running`, `waiting`, `verifying`, `completed`, `failed` and `cancelled`. Allowed transitions are defined in `TRANSITIONS`; terminal states are completed, failed and cancelled. The engine has explicit bounds for active/running/kept/submitted work, retries, timeout and priority. Verification must return exactly `True` for a task to be completed; failed verification is failure, not success.

**Boundary:** session tasks remain in-memory. For opted-in owners, TASK-02 persists the task engine under D-35, while OUT-01 persists only completed result cards in the checked outbox under D-36. Pending visitor actions keep using their own durable store and receive refreshed one-use tokens on reconnect.

## Extension and MCP lifecycle

`server/app/voice/extensions.py` defines opt-in extension adapters. A deployment explicitly enables installed extension IDs and local MCP server configurations through `server/app/config.py`. The loader limits extension and tool counts, schema depth/fields, inputs, outputs, skill-file sizes and start/close timeouts. Extension tools declare risk/permission metadata and are wrapped by the existing registry and session policy; skills are bounded prompt guidance, not executable code.

The runtime owner is the bridge. Extensions must not create a second agent, registry, action route or permission path. An MCP server is not automatically trusted because it is configured; its tools remain subject to registry schema and policy checks. No extensions are enabled by default.

## Perception and awareness

Perception is a provider-independent, consent-aware attachment to the live session. The specialist specification is [perception.md](../perception.md); implementation navigation is `map/objects/awareness-perception/` and [camera-awareness](../../map/processes/camera-awareness.md). D-21 governs capture consent/retention; D-30 governs bounded environmental proposals. Observations do not directly execute host actions.

## Implementation and tests

| Capability | Source | Tests / map |
|---|---|---|
| Long-running task lifecycle | `server/app/voice/tasks.py`, `task_workers.py`, bridge | `server/tests/test_tasks.py`, `test_task_start.py`, `test_task_cancel.py`; [background task](../../map/processes/background-task.md) |
| Durable result outbox | `server/app/voice/outbox.py`, `work_db.py`, bridge and route | `server/tests/test_outbox.py`; `web/src/otto/messages.test.ts`; `web/src/lab/fakeServer.test.ts`; D-36 |
| Visitor-approved ID-only context handoff | `server/app/voice/handoff.py`, `context_steward.py`, bridge and route | `server/tests/test_handoff.py`; `test_context_steward.py`; `test_voice.py`; web message and lab tests; CTX-01 / D-37 |
| Extensions and MCP | `server/app/voice/extensions.py`, `config.py`, bridge | `server/tests/test_extensions.py`; [extension packages](../../map/objects/tools-policy/extension-packages.md) |
| Perception | `server/app/voice/perception.py`, `environmental.py`, web share path | `server/tests/test_environmental.py`, specialist [perception doc](../perception.md) |
