> **Section:** A13 · **Scope:** Shared meanings for Otto-specific architecture terms used across fragments and decisions.
> **Responsibilities and boundaries:** Defines stable project terms only; code names and product wording remain owned by source documents.
> **Relationships and contracts:** Terms link to the architecture fragments and decision topics that define their contracts.
> **Status:** Documented terminology; no runtime behaviour is specified here.
> **Decisions:** D-13, D-19, D-22, D-26, D-33, D-34, D-35.
> **Implementation:** web/src/otto/; server/app/voice/; server/app/config.py.
> **Tests:** Documentation link checks.
> **Related:** A1–A12; decisions index; map/AGENTS.md.
# A13 Glossary

| Term | Meaning in Otto | Further reading |
|---|---|---|
| **ADK** | Google's Agent Development Kit used by the server bridge to run the Gemini Live agent/session | [A3](backend.md), [A4](voice-session.md) |
| **Core / shell** | The web kit's distinction between pure rules/data and browser/React adapters | [A2](frontend.md), D-13 |
| **Host** | The application embedding Otto; it supplies page/config context and performs the final page action | [A2](frontend.md), [A6](tools-and-actions.md) |
| **Live session** | One browser-to-server voice connection and its server-owned model/session resources | [A4](voice-session.md) |
| **MCP** | Model Context Protocol; Otto can connect to deployment-configured local MCP servers through the extension layer | [A8](extensions-and-tasks.md) |
| **Policy gate** | The per-call risk/permission check between tool validation and checked tool execution | [A6](tools-and-actions.md), D-22 |
| **Task engine** | The bounded in-session asyncio worker engine, distinct from browser guided tasks and planned durable work | [A8](extensions-and-tasks.md), D-35 |
| **ToolRegistry** | The server gateway that validates declared tool metadata/schemas and connects capabilities to policy | [A5](contracts.md), [A6](tools-and-actions.md) |
| **Continuity** | Opt-in, bounded owner-scoped state for task resume; it is not the memory record store | [A7](memory-and-privacy.md), D-26, D-34 |
