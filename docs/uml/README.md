# UML and architecture diagrams

These diagrams are a visual index of the implemented Otto system and clearly marked planned boundaries. They are not an independent specification.

**Authority.** Accepted decisions in [../decisions/README.md](../decisions/README.md) and architecture sections in [../architecture/README.md](../architecture/README.md) take precedence over every diagram. The root README remains authoritative for public behaviour and setup. The system map remains the implementation navigation/impact layer.

## Diagram conventions

- Mermaid source is kept in each Markdown file so it can be reviewed and rendered by GitHub.
- Every diagram begins with the question it answers and links to the architecture sections and decisions it illustrates.
- Solid arrows represent existing documented flows; dashed arrows represent planned or proposed links only.
- Do not infer a new bus, agent, authority boundary, persistence behaviour or interface from a diagram.
- When a contract or accepted decision changes, update the affected diagram in the same change.

## Catalogue

| ID | Diagram | Represents | Architecture / decisions |
|---|---|---|---|
| UML-01 | [Use cases](01-use-case.md) | Visitor, host and Otto responsibilities | A1, A2, A6, A7; D-14, D-22, D-34 |
| UML-02 | [Components](02-component.md) | Browser, server, provider and checked action components | A2–A6; D-13, D-22, D-27, D-33 |
| UML-03 | [Deployment](03-deployment.md) | Browser/server/Gemini runtime and configured persistence | A3, A4, A7, A10; D-01, D-09, D-26, D-34 |
| UML-04 | [Voice session sequence](04-sequence-voice-session.md) | WebSocket session and media/event flow | A4, A5; D-01, D-04, D-05, D-33 |
| UML-05 | [Tool execution sequence](05-sequence-tool-execution.md) | Registry/policy/tool/sink/host action chain | A5, A6; D-02, D-14, D-22 |
| UML-06 | [Task lifecycle](06-state-task-lifecycle.md) | Current in-session TaskEngine state transitions | A8; D-19, D-22 |
| UML-07 | [Memory consent lifecycle](07-state-memory-consent.md) | Proposal, one-use confirmation, storage and forgetting | A7; D-17, D-22, D-26, D-34 |
| UML-08 | [Frontend package dependencies](08-package-dependencies.md) | Public entry points, core/shell and host composition | A2, A9; D-12, D-13, D-15 |
| UML-09 | [Extension and MCP lifecycle](09-sequence-extension-lifecycle.md) | Deployment enablement, bounded loading, registry integration and shutdown | A6, A8, A10; D-02, D-19, D-22 |

## Maintenance

Confirm every arrow against current code or a decision. Do not turn an unimplemented roadmap item into a solid path. For implementation impact, follow [map/effects/CONTEXT.md](../../map/effects/CONTEXT.md); for the code owner, use the map object/process index rather than adding code inventories here.
