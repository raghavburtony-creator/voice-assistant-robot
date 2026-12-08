---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: CLAUDE.md
description: CLAUDE.md rules; AGENTS.md pointer; area CLAUDE.md files
---

# Agent rules

`CLAUDE.md`, the single source of truth for every agent, with `AGENTS.md` as a pointer and `server/CLAUDE.md` and `web/CLAUDE.md` as area detail.

## Why this shape

One rule file for Claude Code, Codex, ChatGPT and review bots, so rules cannot fork. Area files add detail under it and never relax a rule; `AGENTS.md` only points here.

## Shape

- Pointer for other agents: [`AGENTS.md:3`](../../../AGENTS.md).
- Branch and commit rules (including the commit identity): [`CLAUDE.md:7`](../../../CLAUDE.md), [`CLAUDE.md:15`](../../../CLAUDE.md).
- Review and merge gate: [`CLAUDE.md:17`](../../../CLAUDE.md).
- Which doc wins and the documentation map: [`CLAUDE.md:43`](../../../CLAUDE.md), [`CLAUDE.md:57`](../../../CLAUDE.md).
- Rules for code and the review guidelines: [`CLAUDE.md:130`](../../../CLAUDE.md), [`CLAUDE.md:183`](../../../CLAUDE.md).
- Tickets need the owner's approval of the exact draft: [`CLAUDE.md:275`](../../../CLAUDE.md).
- Area files: [`server/CLAUDE.md`](../../../server/CLAUDE.md), [`web/CLAUDE.md`](../../../web/CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Decisions log](../repo-governance/decisions-log.md); [Docs routing table](../repo-governance/docs-routing.md); [Agents and skills](../repo-governance/agent-setup.md)
- **looks-like-but-is-not:** [Decisions log](../repo-governance/decisions-log.md) wins over this file where it states a decision.

## If you change this

- **Hits:** [Agents and skills](../repo-governance/agent-setup.md); [Contributing workflow](../repo-governance/contributing-workflow.md); [Docs routing table](../repo-governance/docs-routing.md); this map (`map/AGENTS.md` routes to it)
- **Does not hit:** [.github CI](../repo-governance/ci-workflows.md)

## Surfaces

| Surface | Role |
|---|---|
| Claude Code, Codex, ChatGPT, PR review bots | read |
| Owner | approves changes to the merge section (D-19) |

## See

- Source: [`CLAUDE.md`](../../../CLAUDE.md)
- [`AGENTS.md`](../../../AGENTS.md)
