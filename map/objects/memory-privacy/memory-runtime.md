---
type: object
cluster: memory-privacy
universe: live
status: verified
verified: 2026-12-10
commit: eb39f98
entity: server/app/voice/memory_runtime.py
description: The one shared SQLiteMemoryService instance, below tools and the Bridge
---

# Memory runtime instance

`memory_runtime.py`: one module-level `SQLiteMemoryService` built from `settings.memory_store_path`, so tools and the Bridge reach the same store.

## Why this shape

`bridge.py` imports `tools.py` lazily and `tools.py` must not import the bridge, so the shared instance sits in a leaf both can import. Tests swap the store by patching this one name.

## Shape

- The whole module is the instance: [`server/app/voice/memory_runtime.py:5`](../../../server/app/voice/memory_runtime.py).
- The Bridge imports it at module load: [`server/app/voice/bridge.py:47`](../../../server/app/voice/bridge.py).
- Tools import it inside `_memory_store`, only when a memory tool runs: [`server/app/voice/tools.py:250`](../../../server/app/voice/tools.py).
- `forget_identity` does not import it; the Bridge passes the instance in: [`server/app/voice/session/memory_panel.py:191`](../../../server/app/voice/session/memory_panel.py).

## Connected to

- **owns:** nothing; it only holds the instance
- **owned-by:** nothing
- **joins:** [Memory service](../memory-privacy/memory-service.md) (the class it instantiates); [ADK bridge](../session-wire/adk-bridge.md) and [Tool implementations](../tools-policy/tool-implementations.md) (its two importers)
- **looks-like-but-is-not:** [Memory service](../memory-privacy/memory-service.md) holds the rules and the SQL; this file only constructs one instance.

## If you change this

- **Hits:** [Memory service](../memory-privacy/memory-service.md); [ADK bridge](../session-wire/adk-bridge.md); [Tool implementations](../tools-policy/tool-implementations.md)
- **Does not hit:** [Continuity store](../memory-privacy/continuity-store.md) (the Bridge builds its own `continuity_store` in `bridge.py`)

## Surfaces

| Surface | Role |
|---|---|
| `bridge.py`, `tools.py` | import the instance |
| `server/app/config.py` | `memory_store_path` decides the file |

## See

- Source: [`server/app/voice/memory_runtime.py`](../../../server/app/voice/memory_runtime.py)
