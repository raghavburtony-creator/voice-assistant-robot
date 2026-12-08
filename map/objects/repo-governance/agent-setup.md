---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: .claude/agents/otto-code-reviewer.md
description: Project agents, /otto-* skills, .mcp.json
---

# Agents and skills

The project's agents (`.claude/agents/`), the `/otto-*` skills (`.claude/skills/`), the settings allow-list and `.mcp.json` (the jCodeMunch index).

## Why this shape

The review, implement and ticket workflows are written once as agents and skills so every session follows the same gates. Some agents are imported from ECC with a project note; the `/otto-*` skills never override CLAUDE.md.

## Shape

- Skill table and project agents: [`CLAUDE.md:295`](../../../CLAUDE.md).
- Reviewer agent: [`.claude/agents/otto-code-reviewer.md`](../../../.claude/agents/otto-code-reviewer.md); other project agents (`otto-implementer`, `otto-worker`, `otto-pr-reviewer`, `otto-design-reviewer`, `otto-voice-engineer`, `otto-docs-keeper`) sit beside it, e.g. [`.claude/agents/otto-worker.md`](../../../.claude/agents/otto-worker.md).
- Skills (`otto-ticket`, `otto-implement`, `otto-orchestrate`, `otto-handoff`, `otto-docs-sync`, ...): [`.claude/skills/otto-ticket/SKILL.md`](../../../.claude/skills/otto-ticket/SKILL.md), [`.claude/skills/otto-implement/SKILL.md`](../../../.claude/skills/otto-implement/SKILL.md).
- jCodeMunch server pinned in `.mcp.json`; usage rules: [`.mcp.json:5`](../../../.mcp.json), [`CLAUDE.md:171`](../../../CLAUDE.md).
- Permissions allow-list and enabled MCP server: [`.claude/settings.json:2`](../../../.claude/settings.json).
- Imported ECC agents and their licence: [`.claude/THIRD_PARTY_LICENSES/ecc.txt`](../../../.claude/THIRD_PARTY_LICENSES/ecc.txt).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Agent rules](../repo-governance/agent-rules.md); [Contributing workflow](../repo-governance/contributing-workflow.md)
- **looks-like-but-is-not:** [Agent rules](../repo-governance/agent-rules.md) holds the rules; this holds the tools that apply them.

## If you change this

- **Hits:** [Agent rules](../repo-governance/agent-rules.md); [Contributing workflow](../repo-governance/contributing-workflow.md)
- **Does not hit:** [.github CI](../repo-governance/ci-workflows.md); [Decisions log](../repo-governance/decisions-log.md)

## Surfaces

| Surface | Role |
|---|---|
| Claude Code sessions | load agents, skills, MCP server |
| Owner | approves tickets before they are created |

## See

- Source: [`.claude/agents/otto-code-reviewer.md`](../../../.claude/agents/otto-code-reviewer.md)
- [`CLAUDE.md`](../../../CLAUDE.md)
