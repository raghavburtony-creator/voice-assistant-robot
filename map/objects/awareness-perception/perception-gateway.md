---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/perception.py
description: Provider-independent latest-observation boundary; web perception.ts
---

# Perception gateway

`PerceptionGateway` (`perception.py`): the provider-independent boundary that holds only the latest observation per source for one live session; browser contract in `perception.ts`.

## Why this shape

Camera, screen and page context all enter the model through one gateway that checks consent, size and rate, keeps the latest observation in memory only, and drops frame bytes once forwarded, so no provider decides on its own what reaches the model (D-21).

## Shape

- Limits: [`server/app/voice/perception.py:19`](../../../server/app/voice/perception.py), [`server/app/voice/perception.py:20`](../../../server/app/voice/perception.py), JPEG magic [`server/app/voice/perception.py:21`](../../../server/app/voice/perception.py).
- `ingest_frame`, `ingest_context`, `latest`, `summary`, `drop_frame_data`: [`server/app/voice/perception.py:62`](../../../server/app/voice/perception.py), [`server/app/voice/perception.py:88`](../../../server/app/voice/perception.py), [`server/app/voice/perception.py:113`](../../../server/app/voice/perception.py), [`server/app/voice/perception.py:119`](../../../server/app/voice/perception.py), [`server/app/voice/perception.py:135`](../../../server/app/voice/perception.py).
- `Bridge.send_frame` re-checks rate, size and JPEG, forwards, then drops the bytes: [`server/app/voice/bridge.py:510`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:533`](../../../server/app/voice/bridge.py).
- The model reads metadata only through `get_perception_context`: [`server/app/voice/tools.py:92`](../../../server/app/voice/tools.py).
- Browser envelope and the rule that a revoked consent cannot publish: [`web/src/otto/perception.ts:17`](../../../web/src/otto/perception.ts), [`web/src/otto/perception.ts:35`](../../../web/src/otto/perception.ts).
- Flow diagram and privacy boundary: [`docs/perception.md`](../../../docs/perception.md).

## Connected to

- **owns:** nothing
- **owned-by:** [ADK bridge](../session-wire/adk-bridge.md)
- **joins:** [Screen capture](../awareness-perception/screen-capture.md) (the browser sender); [Environmental awareness](../awareness-perception/environmental-awareness.md)
- **looks-like-but-is-not:** [Page snapshot](../awareness-perception/page-snapshot.md): the page snapshot travels as context, not as a perception frame.

## If you change this

- **Hits:** [Screen capture](../awareness-perception/screen-capture.md); [Environmental awareness](../awareness-perception/environmental-awareness.md); [Tool implementations](../tools-policy/tool-implementations.md); [ADK bridge](../session-wire/adk-bridge.md)
- **Does not hit:** [Gesture control](../awareness-perception/gesture-control.md); [Memory service](../memory-privacy/memory-service.md)

## Surfaces

| Surface | Role |
|---|---|
| `Bridge` | owns one per session |
| Model | sees frames and metadata only |

## See

- Source: [`server/app/voice/perception.py`](../../../server/app/voice/perception.py)
- [`server/tests/test_perception.py`](../../../server/tests/test_perception.py)
