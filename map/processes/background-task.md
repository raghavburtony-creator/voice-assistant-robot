---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Start, run and cancel a server task beside the live session (TASK-01)
consumes: [../objects/tools-policy/task-engine.md, ../objects/tools-policy/research-retrieval.md, ../objects/tools-policy/tool-implementations.md]
produces: [../objects/tools-policy/task-engine.md]
---

# Background task

Long work, today a search of the project docs, runs as its own task beside the voice session; the visitor can stop it, and its answer arrives on a card that the model never reads.

## Input → Movement → Output

Input: the model's `start_project_research` call. Movement: the tool only asks, through the sink; the Bridge, which owns the one engine, submits a server-built worker; the engine runs it with bounds and reports through avatar events. Output: a card in the panel on success, a status line to the model on any ending, and a Stop button while it runs.

## Why this shape

The model can start a task but not shape it: the tool validates a short query and the worker, title and limits are server code. The task never calls tools or reaches the browser itself, and its result goes only to the card, so worker text cannot become an instruction to the model (D-19, D-22).

## Steps

1. `start_project_research` cleans the query, refuses when too many tasks are unfinished, and queues a `task_request` on the sink; it never touches the engine: [`server/app/voice/tools.py:446`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:458`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:461`](../../server/app/voice/tools.py).
2. The Bridge reads the request again and submits a worker it builds itself, with a fixed title, a verifier and a timeout: [`server/app/voice/bridge.py:746`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:570`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:582`](../../server/app/voice/bridge.py).
3. The engine allows 4 unfinished tasks and 2 running at once, queues the rest, and moves state only through a fixed transition table: [`server/app/voice/tasks.py:80`](../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:81`](../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:371`](../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:59`](../../server/app/voice/tasks.py).
4. The worker is a leaf that reads the allow-listed docs through the research service and returns a short string: [`server/app/voice/task_workers.py:40`](../../server/app/voice/task_workers.py).
5. `_run` times the worker out (no retry), then runs the verifier; anything but `True` is `failed`, never `completed`: [`server/app/voice/tasks.py:910`](../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:954`](../../server/app/voice/tasks.py).
6. The engine announces `working`, `success` or `failure` through the avatar path, and the panel lists tasks from the `working` event: [`server/app/voice/tasks.py:1095`](../../server/app/voice/tasks.py), [`web/src/otto/session/panelMessages.ts:71`](../../web/src/otto/session/panelMessages.ts).
7. Each step refreshes `background_tasks` in state, which `get_background_tasks` reads as status only: [`server/app/voice/bridge.py:453`](../../server/app/voice/bridge.py), [`server/app/voice/tools.py:471`](../../server/app/voice/tools.py).
8. A completed task puts its result on a card, capped and rendered as text, for the browser only: [`server/app/voice/session/background.py:105`](../../server/app/voice/session/background.py), [`server/app/voice/session/background.py:124`](../../server/app/voice/session/background.py).
9. When a task that ran ends, the server tells the model in closed fields, at most once per gap: [`server/app/voice/session/background.py:54`](../../server/app/voice/session/background.py).
10. The visitor's Stop sends `cancel_task`; only the visitor can, and a task that cannot be stopped safely keeps running: [`web/src/otto/useVoiceAssistant.ts:737`](../../web/src/otto/useVoiceAssistant.ts), [`server/app/voice/session/background.py:133`](../../server/app/voice/session/background.py), [`server/app/voice/tasks.py:502`](../../server/app/voice/tasks.py).
11. Closing the session cancels every unfinished task: [`server/app/voice/bridge.py:692`](../../server/app/voice/bridge.py).

## Stops

- A refused start (busy, closed, invalid) is relayed to the model as a status, not an instruction: [`server/app/voice/bridge.py:587`](../../server/app/voice/bridge.py).
- A worker's exception text is never kept or sent: [`server/app/voice/tasks.py:939`](../../server/app/voice/tasks.py).

## If you change this

- **Hits:** [Task engine and workers](../objects/tools-policy/task-engine.md); [Research and project knowledge](../objects/tools-policy/research-retrieval.md); [Tool implementations](../objects/tools-policy/tool-implementations.md); [ADK bridge](../objects/session-wire/adk-bridge.md); [Avatar state](../objects/awareness-perception/avatar-state.md) (progress is reported as avatar events)
- **Does not hit:** [Guided task](../objects/guidance/guided-task.md) (a page tour; see [guided-task-run](guided-task-run.md))

## Surfaces

| Surface | Role |
|---|---|
| `tools.py` | asks for a task |
| `bridge.py` | starts, relays, cancels |
| `tasks.py`, `task_workers.py` | the engine and the worker |
| `VoiceAssistant.tsx`, `useVoiceAssistant.ts` | the Stop list |

## See

- Objects: [Task engine and workers](../objects/tools-policy/task-engine.md), [Research and project knowledge](../objects/tools-policy/research-retrieval.md), [Tool implementations](../objects/tools-policy/tool-implementations.md)
- Source: [`server/app/voice/tasks.py`](../../server/app/voice/tasks.py), [`server/app/voice/task_workers.py`](../../server/app/voice/task_workers.py), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py)
