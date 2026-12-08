# UML-03 — Otto deployment view

**Question:** Which resources run in the browser, which run on the server, and where do credentials and optional persistent stores live? This is a logical deployment view; it does not prescribe a hosting vendor.

**Authority:** [A3 backend](../architecture/backend.md), [A4 voice session](../architecture/voice-session.md), [A7 memory/privacy](../architecture/memory-and-privacy.md), [A10 deployment](../architecture/deployment.md). Decisions: D-01, D-04, D-09, D-26, D-34. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
flowchart TB
  subgraph Client[Visitor device / browser]
    Static[Static web app and Otto kit]
    Cookie[Optional signed owner cookie]
  end
  subgraph Runtime[Server deployment]
    Api[FastAPI and WebSocket route]
    RuntimeBridge[ADK bridge and checked tool path]
    Config[Environment settings and server secret]
    Continuity[(Optional continuity SQLite store)]
    Memory[(Optional memory SQLite store)]
    Api --> RuntimeBridge
    Config --> Api
    RuntimeBridge --> Continuity
    RuntimeBridge --> Memory
  end
  Gemini[Google Gemini Live API]
  Static <-->|HTTPS / WebSocket| Api
  RuntimeBridge <-->|server-side provider session| Gemini
  Cookie -.->|owner identity only| Api
```

The API key remains in the server deployment. Continuity and memory are separate owner-scoped features with explicit enablement/consent requirements; the diagram does not imply that either store is enabled by default.