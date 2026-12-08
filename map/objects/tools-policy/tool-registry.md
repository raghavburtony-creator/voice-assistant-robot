---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/tool_registry.py
description: Tool metadata, policy gate, schemas, validation, result envelope
---

# Tool registry

`tool_registry.py`: per-tool metadata, the policy gate wrapped around every tool, schemas, argument validation and the result envelope.

## Why this shape

One chain for every tool, first-party or extension: the registry wraps each function so no tool can run without a policy decision, bounded time and a typed envelope. It must not import the tools it registers.

## Shape

- `ToolMetadata` fields (risk, permission, timeout, async, verification, side effects): [`server/app/voice/tool_registry.py:29`](../../../server/app/voice/tool_registry.py).
- First-party metadata and `TOOL_METADATA`: [`server/app/voice/tool_registry.py:52`](../../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:74`](../../../server/app/voice/tool_registry.py).
- `ToolRegistry` checks function names equal metadata names: [`server/app/voice/tool_registry.py:85`](../../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:100`](../../../server/app/voice/tool_registry.py).
- `_gateway` wraps each call: invalid arguments denied, policy evaluated, result into an envelope, audit written: [`server/app/voice/tool_registry.py:288`](../../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:320`](../../../server/app/voice/tool_registry.py).
- `adk_tools()` is what the agent receives: [`server/app/voice/tool_registry.py:454`](../../../server/app/voice/tool_registry.py).
- Dependency direction is tested: [`server/tests/test_architecture.py:92`](../../../server/tests/test_architecture.py).

## Connected to

- **owns:** [Policy gate](../tools-policy/policy-gate.md) (called, not owned)
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md) (builds one per session)
- **joins:** [Tool implementations](../tools-policy/tool-implementations.md); [Extension packages](../tools-policy/extension-packages.md)
- **looks-like-but-is-not:** [Tool implementations](../tools-policy/tool-implementations.md) holds the tool bodies; this holds the rules around them.

## If you change this

- **Hits:** [Tool implementations](../tools-policy/tool-implementations.md); [Policy gate](../tools-policy/policy-gate.md); [Extension packages](../tools-policy/extension-packages.md); [ADK bridge](../session-wire/adk-bridge.md)
- **Does not hit:** [Action sink](../tools-policy/action-sink.md); [Message schema](../voice-client/message-schema.md)

## Surfaces

| Surface | Role |
|---|---|
| `tools.py` (`REGISTRY`) | builds first-party registry |
| `bridge.py` | builds the session registry |
| Model | sees only the envelope |

## See

- Source: [`server/app/voice/tool_registry.py`](../../../server/app/voice/tool_registry.py)
- [`docs/README.md`](../../../docs/README.md)
