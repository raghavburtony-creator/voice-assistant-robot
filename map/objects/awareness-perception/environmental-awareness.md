---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/environmental.py
description: Camera-awareness proposals (D-30); awareness/environmental.ts
---

# Environmental awareness

Camera-awareness proposals (D-30): server `environmental.py` validates what the model proposes, browser `awareness/environmental.ts` checks it again.

## Why this shape

A proposal is not an action or a fact; it can only ask Otto to pay minor attention to one of four bounded topics, while a fresh, visitor-shared camera frame belongs to this session. Both ends gate it independently, and no frame or reasoning is kept.

## Shape

- Topics, 120-char message, 5 s freshness, 15 s gap, 60 s duplicate window: [`server/app/voice/environmental.py:14`](../../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:17`](../../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:18`](../../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:19`](../../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:20`](../../../server/app/voice/environmental.py).
- `accept_environmental_proposal` needs camera (not screen) capture, a granted camera frame and the rate limits: [`server/app/voice/environmental.py:72`](../../../server/app/voice/environmental.py).
- The model's tool: [`server/app/voice/tools.py:347`](../../../server/app/voice/tools.py); the bridge forwards it only when the generation still matches: [`server/app/voice/bridge.py:777`](../../../server/app/voice/bridge.py).
- Browser: topic list, `parseEnvironmentalProposal`, and `toEnvironmentalAttention` (camera only, matching generation, becomes a minor `attention` event): [`web/src/otto/awareness/environmental.ts:2`](../../../web/src/otto/awareness/environmental.ts), [`web/src/otto/awareness/environmental.ts:16`](../../../web/src/otto/awareness/environmental.ts), [`web/src/otto/awareness/environmental.ts:25`](../../../web/src/otto/awareness/environmental.ts).
- Handled in the hook: [`web/src/otto/useVoiceAssistant.ts:592`](../../../web/src/otto/useVoiceAssistant.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Perception gateway](../awareness-perception/perception-gateway.md) (the frame it depends on); [Screen capture](../awareness-perception/screen-capture.md) (share lifecycle and generation); [Awareness event bus and reactions](../awareness-perception/awareness-events.md)
- **looks-like-but-is-not:** [Avatar state](../awareness-perception/avatar-state.md) is server-driven status; this is a camera-derived proposal.

## If you change this

- **Hits:** [Perception gateway](../awareness-perception/perception-gateway.md); [Screen capture](../awareness-perception/screen-capture.md); [Tool implementations](../tools-policy/tool-implementations.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Awareness event bus and reactions](../awareness-perception/awareness-events.md)
- **Does not hit:** [Gesture control](../awareness-perception/gesture-control.md)

## Surfaces

| Surface | Role |
|---|---|
| Model | proposes through a tool |
| Visitor | sees it only as a minor attention reaction |

## See

- Source: [`server/app/voice/environmental.py`](../../../server/app/voice/environmental.py)
- [`server/tests/test_environmental.py`](../../../server/tests/test_environmental.py)
