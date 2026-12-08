---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/extensions.py
description: Opt-in read-only skills, plugins and MCP adapters
---

# Extension packages

`extensions.py`: opt-in, read-only skills, plugins and MCP adapters that a deployment enables by id.

## Why this shape

Extensions add capability without adding a second authority: nothing is on by default, only host-approved ids start, and every tool they add still goes through the one registry and policy chain. Mutating or unclassified MCP tools are denied.

## Shape

- Entry-point group and limits (8 extensions, 24 tools): [`server/app/voice/extensions.py:28`](../../../server/app/voice/extensions.py), [`server/app/voice/extensions.py:29`](../../../server/app/voice/extensions.py), [`server/app/voice/extensions.py:31`](../../../server/app/voice/extensions.py).
- `ExtensionManager`: [`server/app/voice/extensions.py:462`](../../../server/app/voice/extensions.py); MCP adapter: [`server/app/voice/extensions.py:390`](../../../server/app/voice/extensions.py).
- `SKILL.md` files are read from `server/skills/<id>/` as bounded text, never executed: [`server/app/voice/extensions.py:498`](../../../server/app/voice/extensions.py).
- Enabled by `OTTO_ENABLED_EXTENSIONS` and `OTTO_MCP_SERVERS`: [`server/app/config.py:65`](../../../server/app/config.py).
- Only the bridge starts the manager: [`server/app/voice/bridge.py:192`](../../../server/app/voice/bridge.py).
- Write extensions are denied by policy: [`server/app/voice/policy.py:81`](../../../server/app/voice/policy.py).

## Connected to

- **owns:** nothing
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md)
- **joins:** [Tool registry](../tools-policy/tool-registry.md); [Policy gate](../tools-policy/policy-gate.md); [Server app and settings](../session-wire/server-app.md)
- **looks-like-but-is-not:** [Tool implementations](../tools-policy/tool-implementations.md): first-party tools; these are deployment-installed.

## If you change this

- **Hits:** [Tool registry](../tools-policy/tool-registry.md); [Policy gate](../tools-policy/policy-gate.md); [ADK bridge](../session-wire/adk-bridge.md); [Server app and settings](../session-wire/server-app.md)
- **Does not hit:** [Research and project knowledge](../tools-policy/research-retrieval.md)

## Surfaces

| Surface | Role |
|---|---|
| Deployment | enables by id |
| Model | uses the tools the registry exposes |

## See

- Source: [`server/app/voice/extensions.py`](../../../server/app/voice/extensions.py)
- [`server/tests/test_extensions.py`](../../../server/tests/test_extensions.py)
