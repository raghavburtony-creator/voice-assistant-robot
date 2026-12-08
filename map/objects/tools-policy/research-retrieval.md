---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/research.py
description: Provider-neutral retrieval, ranking, provenance; public docs allow-list
---

# Research and project knowledge

`research.py` and `project_knowledge.py`: provider-neutral retrieval with validation, ranking and provenance, and the one provider (this repo's public docs).

## Why this shape

Retrieved text is untrusted data. The service validates and ranks evidence from providers and never executes or stores it; the project provider reads only a fixed list of Markdown files and never a caller-supplied path (D-19, D-22).

## Shape

- Bounds on query, results, providers, excerpts: [`server/app/voice/research.py:21`](../../../server/app/voice/research.py), [`server/app/voice/research.py:22`](../../../server/app/voice/research.py), [`server/app/voice/research.py:29`](../../../server/app/voice/research.py).
- `ResearchService.search` and its `ResearchProvider` protocol: [`server/app/voice/research.py:91`](../../../server/app/voice/research.py), [`server/app/voice/research.py:130`](../../../server/app/voice/research.py), [`server/app/voice/research.py:83`](../../../server/app/voice/research.py).
- Allow-list of documents: [`server/app/voice/project_knowledge.py:20`](../../../server/app/voice/project_knowledge.py).
- Used as `search_project_knowledge` (inline) and `start_project_research` (background): [`server/app/voice/tools.py:383`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:390`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:446`](../../../server/app/voice/tools.py).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Tool implementations](../tools-policy/tool-implementations.md); [Task engine and workers](../tools-policy/task-engine.md)
- **looks-like-but-is-not:** [Memory service](../memory-privacy/memory-service.md): memory is the visitor's own records; research reads repo docs.

## If you change this

- **Hits:** [Tool implementations](../tools-policy/tool-implementations.md); [Task engine and workers](../tools-policy/task-engine.md)
- **Does not hit:** [Extension packages](../tools-policy/extension-packages.md)

## Surfaces

| Surface | Role |
|---|---|
| Model | calls the two tools |
| Card | shows a background result |

## See

- Source: [`server/app/voice/research.py`](../../../server/app/voice/research.py)
- [`server/tests/test_research.py`](../../../server/tests/test_research.py)
- [`server/tests/test_project_knowledge.py`](../../../server/tests/test_project_knowledge.py)
