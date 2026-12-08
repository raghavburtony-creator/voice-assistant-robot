---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/tasks.py
description: Long work beside the live session, never inside it; worker adapters
---

# Task engine and workers

`tasks.py`: long work that runs beside the live voice session, never inside it, with a fixed lifecycle and hard bounds.

## Why this shape

A slow job must not stall the voice loop, and it must not become a second event bus or action route (D-19, D-22). Workers are async functions the server hands in, never model text; the engine reports through `emit`, which the bridge points at `avatar`.

## Shape

- Lifecycle and `TRANSITIONS`: [`server/app/voice/tasks.py:8-16`](../../../server/app/voice/tasks.py).
- Bounds: [`server/app/voice/tasks.py:58`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:59`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:60`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:63`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:65`](../../../server/app/voice/tasks.py).
- `TaskEngine`, `submit`, `cancel`, `close`: [`server/app/voice/tasks.py:177`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:196`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:248`](../../../server/app/voice/tasks.py), [`server/app/voice/tasks.py:261`](../../../server/app/voice/tasks.py).
- The one worker today (project docs search) is a leaf: [`server/app/voice/task_workers.py:1`](../../../server/app/voice/task_workers.py).
- The bridge builds one engine per session and starts tasks from a sink request: [`server/app/voice/bridge.py:330`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:667`](../../../server/app/voice/bridge.py).
- Visitor Stop is a `cancel_task` message, not a tool: [`server/app/voice/route.py:10`](../../../server/app/voice/route.py).

## Connected to

- **owns:** nothing
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md)
- **joins:** [Research and project knowledge](../tools-policy/research-retrieval.md) (the worker); [Avatar state](../awareness-perception/avatar-state.md) (`emit`)
- **looks-like-but-is-not:** [Guided task](../guidance/guided-task.md): a guided task is browser page guidance; this is a server background job.

## If you change this

- **Hits:** [ADK bridge](../session-wire/adk-bridge.md); [Avatar state](../awareness-perception/avatar-state.md); [Tool implementations](../tools-policy/tool-implementations.md)
- **Does not hit:** [Guided task](../guidance/guided-task.md); [Task runner](../guidance/task-runner.md)

## Surfaces

| Surface | Role |
|---|---|
| `Bridge` | owns, submits, closes |
| Visitor | cancels one task |
| Model | reads status through `get_background_tasks` |

## See

- Source: [`server/app/voice/tasks.py`](../../../server/app/voice/tasks.py)
- [`server/tests/test_tasks.py`](../../../server/tests/test_tasks.py)
