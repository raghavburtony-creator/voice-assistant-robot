# UML-01 — Otto use cases

**Question:** Which interactions belong to the visitor, the host application and the Otto runtime? This view intentionally shows user-facing responsibilities rather than internal implementation detail.

**Authority:** [A1 system overview](../architecture/overview.md), [A2 frontend](../architecture/frontend.md), [A6 runtime authority](../architecture/tools-and-actions.md), [A7 memory/privacy](../architecture/memory-and-privacy.md). Decisions: D-14, D-22, D-34. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
flowchart LR
  Visitor[Visitor]
  Host[Host application]
  subgraph Browser[Browser / Otto kit]
    Panel[Voice panel and robot]
    Context[Page context and guidance]
    Confirm[Consent and memory controls]
    ActionCheck[Browser action validation]
  end
  subgraph Server[Otto server]
    Session[Voice session and ADK bridge]
    Gateway[Tool registry and policy]
    Memory[Owner-scoped memory services]
  end
  Model[Gemini Live]
  Visitor -->|talk, type, share, confirm| Panel
  Host -->|page config and context| Context
  Context --> Panel
  Panel -->|audio and typed messages| Session
  Session <--> Model
  Session --> Gateway
  Gateway -->|checked action message| ActionCheck
  ActionCheck -->|host callback| Host
  Panel <--> Confirm
  Confirm <--> Memory
  Session -->|memory proposal| Confirm
```

Visitor actions such as starting a share, enabling microphone/wake-word access, confirming a memory proposal and stopping a task remain visitor-controlled. The host owns final page action execution; the model does not directly control the host.