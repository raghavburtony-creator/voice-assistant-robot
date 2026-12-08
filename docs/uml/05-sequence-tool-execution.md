# UML-05 — checked tool execution sequence

**Question:** How does a model proposal pass validation, permission checks and host-side action verification? The diagram illustrates the existing D-22 authority chain.

**Authority:** [A5 protocol contracts](../architecture/contracts.md), [A6 tool execution](../architecture/tools-and-actions.md). Decisions: D-02, D-14, D-22, D-23. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
sequenceDiagram
  participant M as Gemini / model
  participant B as bridge.py
  participant T as ToolRegistry
  participant P as PermissionPolicy
  participant I as Checked tool implementation
  participant S as Session sink
  participant W as Browser message validator
  participant H as Host application
  M->>B: Registered tool call + arguments
  B->>T: Dispatch declared tool
  T->>T: Validate schema and normalize input
  T->>P: Check risk, permissions and prerequisites
  alt Denied or invalid
    P-->>T: Denial / validation outcome
    T-->>B: Structured result
    B-->>M: Tool result
  else Approved
    P-->>T: Allowed + bounded audit outcome
    T->>I: Invoke checked implementation
    I-->>T: Structured tool outcome
    opt Tool proposes page action
      I->>S: Queue session-bound action message
      S-->>W: Send action payload
      W->>W: Validate again in browser
      W->>H: Invoke host callback
      H-->>W: Host-side outcome
    end
    T-->>B: Structured tool result
    B-->>M: Tool result
  end
```

Model text is not an approval. Browser validation does not replace server validation, and server validation does not replace the host's own checks.