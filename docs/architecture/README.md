# Architecture specification — Otto

This is the authoritative, indexed description of Otto's accepted architecture. It describes the system that exists and the accepted direction where clearly marked; it does not turn a proposed capability into an implemented one.

**Authority.** Accepted decisions in [../decisions/README.md](../decisions/README.md) govern architectural choices. This specification explains their system-level consequences. The root [README](../../README.md) remains authoritative for user-facing behaviour, setup and the published kit surface. Source code and executable tests establish what is currently implemented; when they contradict an accepted decision or this specification, record the drift and resolve it rather than silently rewriting the design. [UML](../uml/README.md) illustrates this specification. [The system map](../../map/AGENTS.md) navigates implementation and impact; it is not another architecture specification.

**Status vocabulary.** Use **Implemented**, **Tested**, **Documented**, **Proposed**, **Planned**, **Experimental**, **Retired** and **Not implemented**. An implementation claim cites code. A test claim cites a test and is only marked Tested when that test has actually been executed for the stated revision. The current migration does not claim test execution.

## Fragments

Load only the fragment relevant to the change. Each fragment names its implementation boundaries, contracts, decision links and related checks.

| Section | Fragment | Scope |
|---|---|---|
| A1 | [overview.md](overview.md) | Current system, system flow, target direction and design principles |
| A2 | [frontend.md](frontend.md) | Browser kit, core/shell boundaries, robot presentation and package adapters |
| A3 | [backend.md](backend.md) | FastAPI server, service boundaries and dependency direction |
| A4 | [voice-session.md](voice-session.md) | WebSocket lifecycle, Gemini Live adapter and provider boundary |
| A5 | [contracts.md](contracts.md) | Wire messages, structured tool outcomes, failures and evidence |
| A6 | [tools-and-actions.md](tools-and-actions.md) | Runtime authority chain, tools, permissions and environmental proposals |
| A7 | [memory-and-privacy.md](memory-and-privacy.md) | Consent, memory, privacy classes, retention and forgetting |
| A8 | [extensions-and-tasks.md](extensions-and-tasks.md) | Long-running tasks, skills, plugins, MCP and perception attachments |
| A9 | [testing.md](testing.md) | Test layers, architecture guards and CI checks |
| A10 | [deployment.md](deployment.md) | Runtime configuration, hosting and deployment trust boundaries |
| A11 | [plan.md](plan.md) | Product epics, slices, dependencies and retired roadmap work |
| A12 | [risks.md](risks.md) | Open technical risks and evidence gaps |
| A13 | [glossary.md](glossary.md) | Otto-specific vocabulary |

## Section map

| ID | Heading | Location |
|---|---|---|
| A1 | System overview and architectural direction | [overview.md#a1-system-overview](overview.md#a1-system-overview) |
| A2 | Frontend architecture and package boundaries | [frontend.md#a2-frontend-architecture](frontend.md#a2-frontend-architecture) |
| A3 | Backend architecture and service boundaries | [backend.md#a3-backend-architecture](backend.md#a3-backend-architecture) |
| A4 | Voice session and provider boundary | [voice-session.md#a4-voice-session-and-provider-boundary](voice-session.md#a4-voice-session-and-provider-boundary) |
| A5 | Protocol and result contracts | [contracts.md#a5-protocol-and-result-contracts](contracts.md#a5-protocol-and-result-contracts) |
| A6 | Tool execution and runtime authority | [tools-and-actions.md#a6-tool-execution-and-runtime-authority](tools-and-actions.md#a6-tool-execution-and-runtime-authority) |
| A7 | Memory, privacy and visitor control | [memory-and-privacy.md#a7-memory-privacy-and-visitor-control](memory-and-privacy.md#a7-memory-privacy-and-visitor-control) |
| A8 | Tasks, extensions and perception | [extensions-and-tasks.md#a8-tasks-extensions-and-perception](extensions-and-tasks.md#a8-tasks-extensions-and-perception) |
| A9 | Testing and quality gates | [testing.md#a9-testing-and-quality-gates](testing.md#a9-testing-and-quality-gates) |
| A10 | Deployment and configuration | [deployment.md#a10-deployment-and-configuration](deployment.md#a10-deployment-and-configuration) |
| A11 | Product plan | [plan.md](plan.md) |
| A12 | Risks and evidence gaps | [risks.md#a12-risks-and-evidence-gaps](risks.md#a12-risks-and-evidence-gaps) |
| A13 | Glossary | [glossary.md#a13-glossary](glossary.md#a13-glossary) |

## Maintenance

- Change a fragment when its described boundary, contract, status or source path changes. Update this index and section map in the same change.
- Add a decision before treating a contested architectural choice as accepted. Keep every D-/Q- ID in the decision index; never reuse an ID.
- Update a diagram in the same change as the specification it illustrates. The specification and accepted decision take precedence.
- Use relative Markdown links. Verify links, anchors, Mermaid parsing, the decision register and map links before merging.
- Keep implementation navigation in `map/`; do not copy object cards or process descriptions into this folder.