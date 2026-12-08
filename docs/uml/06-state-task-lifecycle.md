# UML-06 — current TaskEngine lifecycle

**Question:** Which states and transitions exist in the current in-session asynchronous task engine? This diagram is derived from `TRANSITIONS` in `server/app/voice/tasks.py`; it does not model the separately planned durable-task contract.

**Authority:** [A8 tasks and extensions](../architecture/extensions-and-tasks.md). Decisions: D-19, D-22; D-35 governs the separate durable-work direction. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
stateDiagram-v2
  [*] --> created
  created --> queued
  created --> cancelled
  queued --> running
  queued --> cancelled
  running --> waiting
  running --> verifying
  running --> completed
  running --> failed
  running --> cancelled
  waiting --> running
  waiting --> failed
  waiting --> cancelled
  verifying --> completed
  verifying --> failed
  verifying --> cancelled
  completed --> [*]
  failed --> [*]
  cancelled --> [*]
```

These are the current engine transitions. The worker is asynchronous and session-bounded; restart persistence, approval resumption and ordered delivery are separately specified under D-35 and the architecture plan.