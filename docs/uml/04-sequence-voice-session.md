# UML-04 — voice-session sequence

**Question:** How does the production browser/server voice session start, exchange media and close? This sequence is based on the server route contract and bridge lifecycle.

**Authority:** [A4 voice session](../architecture/voice-session.md), [A5 protocol contracts](../architecture/contracts.md). Decisions: D-01, D-04, D-05, D-09, D-33; open question Q-01. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
sequenceDiagram
  participant V as Visitor
  participant B as Browser / Otto kit
  participant R as route.py
  participant X as bridge.py / ADK
  participant G as Gemini Live
  V->>B: Start voice interaction
  B->>R: WebSocket connect + start JSON
  R->>R: Check origin, capacity and start contract
  R->>X: Open bounded server-owned session
  X->>G: ADK Live session
  R-->>B: ready + session limit
  loop During live session
    B->>R: 16 kHz mono PCM16 binary / JSON control
    R->>X: Browser input pump
    X->>G: LiveRequestQueue input
    G-->>X: Audio, transcripts, tool calls and events
    X-->>R: Ordered typed/output events
    R-->>B: JSON events and 24 kHz mono PCM16 binary
  end
  V->>B: Stop, disconnect or end interaction
  B->>R: stop / WebSocket close
  R->>X: Cancel pumps and close session
  X->>G: Close ADK session
  R-->>B: ended / closed
```

The sequence omits individual message variants for readability. The authoritative full protocol is the docstring in `server/app/voice/route.py`; the browser schema is `web/src/otto/messages.ts`.