---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Start, run, save and resume a guided task, by voice or by the page
consumes: [../objects/guidance/guided-task.md, ../objects/guidance/task-runner.md, ../objects/guidance/guide-targets.md, ../objects/memory-privacy/continuity-store.md]
produces: [../objects/guidance/guided-task.md, ../objects/memory-privacy/continuity-store.md]
---

# Guided task run

A page offers a task, Otto walks the visitor through it step by step, and for an opted-in owner the task and step are saved on the server so a later session can offer to resume it.

## Input → Movement → Output

Input: tasks the page registered, and the visitor's request or the page's own start. Movement: the voice model can start only a task the page reported; the browser runs the state machine and the runner; progress is published back as context; the server saves ids only. Output: steps shown on the page, and (for an owner with `tasks_opt_in`) one [Continuity store](../objects/memory-privacy/continuity-store.md) record, resumed later if the page still offers that task and step.

## Why this shape

The model can start only what the page reported and the browser repeats the check, so a made-up task id does nothing. The saved record is two ids and a time, and resume happens only when the page still has that exact task and step, never a nearest guess.

## Steps

1. The page registers a task; Otto publishes the registry as the `guide_tasks` context, capped: [`web/src/otto/guidance/targets.ts:130`](../../web/src/otto/guidance/targets.ts), [`web/src/otto/Otto.tsx:211`](../../web/src/otto/Otto.tsx).
2. The server keeps it in session state; the model reads it through `get_screen_context`: [`server/app/voice/session/page_context.py:44`](../../server/app/voice/session/page_context.py), [`server/app/voice/tools.py:109`](../../server/app/voice/tools.py).
3. `start_guided_task` accepts only an id the page reported and queues a `task` action: [`server/app/voice/tools.py:159`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:167`](../../server/app/voice/tools.py).
4. The browser checks the action against the live registry and starts it: [`web/src/otto/messages.ts:233`](../../web/src/otto/messages.ts), [`web/src/otto/Otto.tsx:121`](../../web/src/otto/Otto.tsx).
5. The task is a state machine: each step names a target, and `observe` moves it on from what the visitor does, or `complete` does when the host says so: [`web/src/otto/guidance/task.ts:111`](../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:162`](../../web/src/otto/guidance/task.ts). The runner shows the target and speaks the step: [`web/src/otto/guidance/runner.ts:55`](../../web/src/otto/guidance/runner.ts).
6. Otto publishes the running task as `guide_task_running` (ids, step number, say text) and clears it when it ends: [`web/src/otto/Otto.tsx:218`](../../web/src/otto/Otto.tsx), [`web/src/otto/guidance/task.ts:84`](../../web/src/otto/guidance/task.ts).
7. Server save: `_persist_running_task` runs on each update, and writes only for an owner with `tasks_opt_in` who has not withdrawn, and only when the task and step are in the registry the page offered: [`server/app/voice/session/page_context.py:46`](../../server/app/voice/session/page_context.py), [`server/app/voice/session/continuity_flow.py:13`](../../server/app/voice/session/continuity_flow.py), [`server/app/voice/session/continuity_flow.py:46`](../../server/app/voice/session/continuity_flow.py).
8. The store keeps scope, task, step and time, for 7 days: [`server/app/voice/continuity_store.py:21`](../../server/app/voice/continuity_store.py), [`server/app/voice/continuity_store.py:16`](../../server/app/voice/continuity_store.py). The tab also keeps its own copy in session storage for 30 minutes: [`web/src/otto/guidance/task.ts:93`](../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:90`](../../web/src/otto/guidance/task.ts).
9. A finished or cancelled task ends as `guide_task_running: null`, which deletes the record, except one marked navigation handoff: [`server/app/voice/session/continuity_flow.py:20`](../../server/app/voice/session/continuity_flow.py), [`server/app/voice/session/continuity_flow.py:25`](../../server/app/voice/session/continuity_flow.py).
10. Resume: at connect the Bridge loads the record; when the page's non-empty `guide_tasks` arrives it sends `task_resume` only if that task and step are offered, otherwise it deletes the record: [`server/app/voice/bridge.py:400`](../../server/app/voice/bridge.py), [`server/app/voice/session/page_context.py:48`](../../server/app/voice/session/page_context.py), [`server/app/voice/session/continuity_flow.py:68`](../../server/app/voice/session/continuity_flow.py).
11. The browser checks `task_resume` against the registry and restarts at that step: [`web/src/otto/messages.ts:234`](../../web/src/otto/messages.ts), [`web/src/otto/Otto.tsx:125`](../../web/src/otto/Otto.tsx).
12. The visitor can steer by voice with `move_guided_task` (stop, back, next), or withdraw the saved task with `continuity_clear`: [`server/app/voice/tools.py:173`](../../server/app/voice/tools.py), [`web/src/otto/Otto.tsx:128`](../../web/src/otto/Otto.tsx), [`server/app/voice/bridge.py:641`](../../server/app/voice/bridge.py).

## Stops

- A browser-cookie owner has `tasks_opt_in` off, so the server saves nothing for them; the tab's own copy still resumes after a reload: [`server/app/voice/continuity.py:116`](../../server/app/voice/continuity.py).
- A saved task whose page no longer offers it, or whose step is gone, is dropped, never resumed at a guess: [`web/src/otto/guidance/task.ts:101`](../../web/src/otto/guidance/task.ts), [`server/app/voice/session/continuity_flow.py:62`](../../server/app/voice/session/continuity_flow.py).
- Forget all disables the record: see [forget-visitor](forget-visitor.md).

## If you change this

- **Hits:** [Guided task](../objects/guidance/guided-task.md); [Task runner](../objects/guidance/task-runner.md); [Guide targets](../objects/guidance/guide-targets.md); [Continuity store](../objects/memory-privacy/continuity-store.md); [Tool implementations](../objects/tools-policy/tool-implementations.md); [ADK bridge](../objects/session-wire/adk-bridge.md)
- **Does not hit:** [Task engine and workers](../objects/tools-policy/task-engine.md) (the server background task engine is a different thing; see [background-task](background-task.md))

## Surfaces

| Surface | Role |
|---|---|
| `guidance/task.ts`, `runner.ts` | the state machine and the display |
| `Otto.tsx` | publishes registry and progress, starts and resumes |
| `tools.py` | the two task tools |
| `bridge.py` | saves, resumes, deletes |
| `continuity_store.py` | the record |

## See

- Objects: [Guided task](../objects/guidance/guided-task.md), [Task runner](../objects/guidance/task-runner.md), [Guide targets](../objects/guidance/guide-targets.md), [Continuity store](../objects/memory-privacy/continuity-store.md)
- Source: [`web/src/otto/guidance/task.ts`](../../web/src/otto/guidance/task.ts), [`web/src/otto/Otto.tsx`](../../web/src/otto/Otto.tsx), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py)
