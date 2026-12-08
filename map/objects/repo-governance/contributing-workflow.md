---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: CONTRIBUTING.md
description: Issue to PR flow, labels, milestones
---

# Contributing workflow

`CONTRIBUTING.md`: the issue-to-PR flow, label meanings and milestones.

## Why this shape

Work moves one way: an issue from a template, dependencies checked, code on a feature branch, checks, docs in the same PR, then review and merge. Labels and milestones are defined in JSON files and the text must match them, which a test enforces.

## Shape

- Eight steps from define to merge: [`CONTRIBUTING.md:5`](../../../CONTRIBUTING.md).
- Labels and milestones sections: [`CONTRIBUTING.md:18`](../../../CONTRIBUTING.md), [`CONTRIBUTING.md:47`](../../../CONTRIBUTING.md).
- Defined labels and milestones: [`.github/labels.json`](../../../.github/labels.json), [`.github/milestones.json`](../../../.github/milestones.json).
- `test_docs.py` checks the labels and milestones documented here equal the JSON files: [`server/tests/test_docs.py:95`](../../../server/tests/test_docs.py).
- Issue templates use only defined labels: [`server/tests/test_docs.py:103`](../../../server/tests/test_docs.py).
- A new milestone is an edit to the JSON plus a CONTRIBUTING row, through a PR: [`CLAUDE.md:275`](../../../CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Agent rules](../repo-governance/agent-rules.md); [.github CI](../repo-governance/ci-workflows.md) (`sync-labels`)
- **looks-like-but-is-not:** [Agent rules](../repo-governance/agent-rules.md) holds the code and merge rules; this holds the ticket flow.

## If you change this

- **Hits:** [.github CI](../repo-governance/ci-workflows.md); [Agents and skills](../repo-governance/agent-setup.md); [`.github/labels.json`](../../../.github/labels.json); [`.github/milestones.json`](../../../.github/milestones.json)
- **Does not hit:** [Decisions log](../repo-governance/decisions-log.md)

## Surfaces

| Surface | Role |
|---|---|
| Contributors and agents | follow |
| `test_docs.py` | checks the label and milestone text |

## See

- Source: [`CONTRIBUTING.md`](../../../CONTRIBUTING.md)
- [`docs/roadmap.md`](../../../docs/roadmap.md)
