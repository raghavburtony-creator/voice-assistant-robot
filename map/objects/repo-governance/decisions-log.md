---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: docs/decisions.md
description: D-xx decisions and Q-xx questions; wins over every doc
---

# Decisions log

`docs/decisions.md`: the `D-xx` decisions and `Q-xx` open questions. It wins over every other doc.

## Why this shape

A decision is a numbered section with Decision, Why and Where (the code or test that enforces it), listed in an index. Numbers are never reused or deleted, a changed decision is amended or superseded by a newer one, and an answered question gets a new decision.

## Shape

- Precedence statement: [`docs/decisions.md:3`](../../../docs/decisions.md).
- Rules for entries and the next free numbers (checked by tests): [`docs/decisions.md:7`](../../../docs/decisions.md), [`docs/decisions.md:9`](../../../docs/decisions.md).
- Index table: [`docs/decisions.md:17`](../../../docs/decisions.md); a decision section: [`docs/decisions.md:75`](../../../docs/decisions.md).
- Tests: unique numbers, correct next-free line, index complete, each decision has Decision/Why/Where: [`server/tests/test_docs.py:44`](../../../server/tests/test_docs.py), [`server/tests/test_docs.py:50`](../../../server/tests/test_docs.py), [`server/tests/test_docs.py:71`](../../../server/tests/test_docs.py).
- A PR that adds or changes a decision, or answers a `Q-xx`, is merged by a person, not an agent: [`CLAUDE.md:17`](../../../CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Docs routing table](../repo-governance/docs-routing.md); [Agent rules](../repo-governance/agent-rules.md)
- **looks-like-but-is-not:** [Docs routing table](../repo-governance/docs-routing.md) says what to load; this says what was decided.

## If you change this

- **Hits:** [Docs routing table](../repo-governance/docs-routing.md); [Agent rules](../repo-governance/agent-rules.md); the cards whose headers cite a `D-xx`
- **Does not hit:** [.github CI](../repo-governance/ci-workflows.md)

## Surfaces

| Surface | Role |
|---|---|
| All agents and contributors | read |
| Owner | decides `Q-xx` |

## See

- Source: [`docs/decisions.md`](../../../docs/decisions.md)
- [`docs/architecture.md`](../../../docs/architecture.md)
