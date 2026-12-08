---
type: object
cluster: tools-policy
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/tools.py
description: Otto's checked tools and TOOL_FUNCTIONS; PageId and Command literals
---

# Tool implementations

`tools.py`: Otto's checked tool functions and `TOOL_FUNCTIONS`; the `PageId` and `Command` literals live here.

## Why this shape

The model's output is untrusted (D-02), so each tool checks its arguments against a `Literal`, an allow-list or what the page reported, and only then puts an action on the sink. Ids the page did not report are refused.

## Shape

- `PageId`, `Command`, `TaskMove`, `MemoryWriteKind` literals: [`server/app/voice/tools.py:37`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:38`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:40`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:41`](../../../server/app/voice/tools.py).
- `navigate_to` accepts static pages or ids the page reported: [`server/app/voice/tools.py:61`](../../../server/app/voice/tools.py).
- `show_target` accepts only reported target ids and refuses hidden ones: [`server/app/voice/tools.py:139`](../../../server/app/voice/tools.py).
- `show_card` caps (title, body, code, follow-ups): [`server/app/voice/tools.py:189`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:208`](../../../server/app/voice/tools.py).
- Memory, camera, research and task tools: [`server/app/voice/tools.py:285`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:347`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:446`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:471`](../../../server/app/voice/tools.py).
- `TOOL_FUNCTIONS`, `REGISTRY`, `TOOLS`: [`server/app/voice/tools.py:483`](../../../server/app/voice/tools.py), [`server/app/voice/tools.py:503`](../../../server/app/voice/tools.py).

## Connected to

- **owns:** nothing
- **owned-by:** [Tool registry](../tools-policy/tool-registry.md) (registers them)
- **joins:** [Action sink](../tools-policy/action-sink.md); [App config and parity](../tools-policy/app-config-parity.md); [Research and project knowledge](../tools-policy/research-retrieval.md); [Task engine and workers](../tools-policy/task-engine.md)
- **looks-like-but-is-not:** [Message schema](../voice-client/message-schema.md) (`toAssistantAction`) is the browser's second check of the same actions.

## If you change this

- **Hits:** [Tool registry](../tools-policy/tool-registry.md); [App config and parity](../tools-policy/app-config-parity.md); [Message schema](../voice-client/message-schema.md); [Action sink](../tools-policy/action-sink.md); `server/tests/test_voice.py`
- **Does not hit:** [Voice route](../session-wire/voice-route.md)

## Surfaces

| Surface | Role |
|---|---|
| Model | calls through the registry |
| `bridge.py` | reads the sink they fill |

## See

- Source: [`server/app/voice/tools.py`](../../../server/app/voice/tools.py)
- [`docs/README.md`](../../../docs/README.md)
