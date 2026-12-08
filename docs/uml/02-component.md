# UML-02 — Otto component view

**Question:** Which components own the browser/server/provider boundaries and the D-22 action authority chain? The diagram shows the current application architecture, not a generic agent framework.

**Authority:** [A2 frontend](../architecture/frontend.md), [A3 backend](../architecture/backend.md), [A4 voice session](../architecture/voice-session.md), [A5 contracts](../architecture/contracts.md), [A6 tools/actions](../architecture/tools-and-actions.md). Decisions: D-13, D-22, D-27, D-33. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
flowchart LR
  subgraph Web[Web application]
    Host[Host app / configuration]
    Kit[Otto browser kit]
    Schema[Message schema and action check]
    Host --> Kit
    Kit --> Schema
  end
  subgraph Api[FastAPI server]
    Route[route.py / WebSocket]
    Bridge[bridge.py / ADK runtime]
    Registry[ToolRegistry]
    Policy[PermissionPolicy]
    Tools[Checked tools]
    Sink[Session action sink]
    Route --> Bridge
    Bridge --> Registry
    Registry --> Policy
    Policy --> Tools
    Tools --> Sink
  end
  Gemini[Gemini Live]
  Kit <-->|audio and JSON protocol| Route
  Bridge <-->|ADK Live session| Gemini
  Sink -->|action message| Schema
  Schema -->|validated callback| Host
```

ToolRegistry, policy, tools and sink remain separate responsibilities. The web kit uses its tested core/shell rule; the server boundary is not claimed to be the same architecture (D-27, Q-05).