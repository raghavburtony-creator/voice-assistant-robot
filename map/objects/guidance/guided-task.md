---
type: object
cluster: guidance
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: web/src/otto/guidance/task.ts
description: The only task state: steps, persistence, resume (D-16)
---

# Guided task

`guidance/task.ts`: the only guided-task state, a pure state machine of steps with progress, persistence and resume (D-16, D-20). Not the server's background task.

## Why this shape

One task state, not two: a step may say what finishes or undoes it, so Otto can see progress for himself. What survives a reload is ids and a time only, never words, and expires after 30 minutes. Resume never guesses the nearest step.

## Shape

- State machine, with `doneWhen`, `undoneWhen`, `cancelWhen` signals: [`web/src/otto/guidance/task.ts:156`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:161`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:162`](../../../web/src/otto/guidance/task.ts); `createGuideTask`: [`web/src/otto/guidance/task.ts:111`](../../../web/src/otto/guidance/task.ts).
- Moves `stop`, `back`, `next` (checked by `toAssistantAction`): [`web/src/otto/guidance/task.ts:52`](../../../web/src/otto/guidance/task.ts).
- Progress the voice model sees (title 80, say 200 chars): [`web/src/otto/guidance/task.ts:77`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:82`](../../../web/src/otto/guidance/task.ts).
- Saved record, 30-minute expiry, `savedTask`, `resumeFrom`: [`web/src/otto/guidance/task.ts:88`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:90`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:93`](../../../web/src/otto/guidance/task.ts), [`web/src/otto/guidance/task.ts:101`](../../../web/src/otto/guidance/task.ts).
- `Otto.tsx` publishes it as context `guide_task_running` and saves and resumes it per tab: [`web/src/otto/Otto.tsx:218`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:226`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:233`](../../../web/src/otto/Otto.tsx).
- Server end: the bridge persists a running task for an opted-in identity: [`server/app/voice/session/continuity_flow.py:11`](../../../server/app/voice/session/continuity_flow.py).

## Connected to

- **owns:** nothing
- **owned-by:** [Guide](../guidance/guide.md)
- **joins:** [Guide targets](../guidance/guide-targets.md) (`registerGuideTask`); [Continuity store](../memory-privacy/continuity-store.md) (server persistence)
- **looks-like-but-is-not:** [Task engine and workers](../tools-policy/task-engine.md): that is long server work beside the voice session; a guided task is page guidance.

## If you change this

- **Hits:** [Guide](../guidance/guide.md); [Task runner](../guidance/task-runner.md); [Guide targets](../guidance/guide-targets.md); [Message schema](../voice-client/message-schema.md); [Continuity store](../memory-privacy/continuity-store.md)
- **Does not hit:** [Task engine and workers](../tools-policy/task-engine.md); [Spotlight](../guidance/spotlight.md)

## Surfaces

| Surface | Role |
|---|---|
| Voice model | starts and moves it through checked tools |
| Host | registers task specs |
| Tab storage | keeps the saved record |

## See

- Source: [`web/src/otto/guidance/task.ts`](../../../web/src/otto/guidance/task.ts)
- [`web/src/otto/guidance/task.test.ts`](../../../web/src/otto/guidance/task.test.ts)
