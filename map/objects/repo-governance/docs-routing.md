---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: docs/README.md
description: Which files to load for a task
---

# Docs routing table

`docs/README.md`: the routing table that says, for each kind of task, which decisions, README sections and files to load.

## Why this shape

Load only the rows a task needs. Each row names the decisions, the README section headings (kept stable because the table cites them) and the files, so an agent finds the owning code from a task name. A new area gets a row.

## Shape

- Precedence line and archived work: [`docs/README.md:3`](../../../docs/README.md), [`docs/README.md:5`](../../../docs/README.md).
- The table: [`docs/README.md:11`](../../../docs/README.md).
- Editing rules for the table: [`docs/README.md:67`](../../../docs/README.md).
- Rows are updated in the same change as a behaviour change: [`docs/decisions.md:14`](../../../docs/decisions.md).
- Linked from the agent rules: [`CLAUDE.md:57`](../../../CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Decisions log](../repo-governance/decisions-log.md); [Agent rules](../repo-governance/agent-rules.md)
- **looks-like-but-is-not:** [Decisions log](../repo-governance/decisions-log.md) holds decisions; the routing table only points.

## If you change this

- **Hits:** [Agent rules](../repo-governance/agent-rules.md); [Decisions log](../repo-governance/decisions-log.md); this map (`map/AGENTS.md` routes to the table)
- **Does not hit:** [Contributing workflow](../repo-governance/contributing-workflow.md)

## Surfaces

| Surface | Role |
|---|---|
| Agents and contributors | start tasks here |

## See

- Source: [`docs/README.md`](../../../docs/README.md)
- [`README.md`](../../../README.md)
