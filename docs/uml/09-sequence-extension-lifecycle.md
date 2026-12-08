# UML-09 — extension and MCP lifecycle

**Question:** How does a deployment-enabled extension or local MCP server enter a voice session, and where do its tools receive Otto's existing validation and permission checks? The diagram shows the extension adapter lifecycle only; it is not a second runtime or authority chain.

**Authority:** [A6 tool execution](../architecture/tools-and-actions.md), [A8 tasks/extensions](../architecture/extensions-and-tasks.md), [A10 deployment](../architecture/deployment.md). Decisions: D-02, D-19, D-22. See `server/app/voice/extensions.py`, `server/app/config.py`, the bridge owner and `server/tests/test_extensions.py`.

```mermaid
sequenceDiagram
  participant D as Deployment config
  participant B as Voice bridge
  participant L as Extension loader
  participant E as Extension / local MCP
  participant R as ToolRegistry
  participant P as PermissionPolicy
  participant W as Tool worker
  D->>B: Enabled extension IDs and MCP server configs
  B->>L: Load bounded session extensions
  L->>E: Start extension or connect MCP client
  E-->>L: Manifest, skills and declared tools
  L->>L: Validate IDs, schemas, counts, timeouts and limits
  L-->>B: Bounded guidance and ToolMetadata
  B->>R: Register extension tools
  Note over R,P: Calls still use the existing registry and session policy
  W->>R: Tool call with structured arguments
  R->>P: Risk, permission and prerequisite check
  P-->>R: Allow or deny
  R-->>W: Structured outcome
  B->>L: Session shutdown
  L->>E: Close extension / MCP resources
```

A configured extension is not automatically trusted. A tool still uses the ordinary registry and policy gate, while a skill is bounded prompt guidance and is not executable code. Loader shutdown releases session-owned resources.
