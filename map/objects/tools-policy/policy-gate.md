---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/policy.py
description: Risk, permission decisions, consent receipts, bounded session audit (D-22)
---

# Policy gate

`policy.py`: risk classification, permission decisions, consent receipts and a bounded session audit for every tool call (D-22).

## Why this shape

The model proposes and the server decides. Risk comes only from reviewed registry metadata, never from model text; a tool whose permission the policy does not recognise is denied, and a high-risk tool is denied unless it goes through the host approval boundary.

## Shape

- Risk from `ToolMetadata.risk_level`, anything else is `invalid`: [`server/app/voice/policy.py:46`](../../../server/app/voice/policy.py).
- Permissions resolved: `voice_session`, `memory_opt_in`, `active_capture`, `active_camera_share`, `extension:<id>`; write extensions and unknown permissions deny: [`server/app/voice/policy.py:70`](../../../server/app/voice/policy.py), [`server/app/voice/policy.py:121`](../../../server/app/voice/policy.py).
- `confirmation_required` is only a request to the host UI, not a grant: [`server/app/voice/policy.py:124`](../../../server/app/voice/policy.py).
- `PolicyEngine.evaluate` combines them; high risk without confirmation is denied: [`server/app/voice/policy.py:188`](../../../server/app/voice/policy.py).
- Audit is bounded to 50 records in session state: [`server/app/voice/policy.py:15`](../../../server/app/voice/policy.py), [`server/app/voice/policy.py:140`](../../../server/app/voice/policy.py).
- Singleton used by the registry gateway: [`server/app/voice/policy.py:226`](../../../server/app/voice/policy.py), [`server/app/voice/tool_registry.py:329`](../../../server/app/voice/tool_registry.py).

## Connected to

- **owns:** nothing
- **owned-by:** [Tool registry](../tools-policy/tool-registry.md)
- **joins:** [Extension packages](../tools-policy/extension-packages.md) (`extension:` permissions); [Memory service](../memory-privacy/memory-service.md) (`memory_opt_in`)
- **looks-like-but-is-not:** [Tool registry](../tools-policy/tool-registry.md) holds the metadata and calls the gate; this card is the decision.

## If you change this

- **Hits:** [Tool registry](../tools-policy/tool-registry.md); [Extension packages](../tools-policy/extension-packages.md); [Tool implementations](../tools-policy/tool-implementations.md)
- **Does not hit:** [Message schema](../voice-client/message-schema.md) (the browser's second check is separate, D-02)

## Surfaces

| Surface | Role |
|---|---|
| `tool_registry.py` gateway | calls |
| `server/tests/test_architecture.py` | keeps it free of voice imports |

## See

- Source: [`server/app/voice/policy.py`](../../../server/app/voice/policy.py)
- [`server/tests/test_architecture.py`](../../../server/tests/test_architecture.py)
