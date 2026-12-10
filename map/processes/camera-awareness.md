---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Camera frame to checked proposal to a minor attention event (D-21, D-30)
consumes: [../objects/awareness-perception/perception-gateway.md, ../objects/awareness-perception/environmental-awareness.md]
produces: [../objects/awareness-perception/awareness-events.md]
---

# Camera awareness

While the visitor shares the camera, the model may suggest one small thing it noticed; two independent checks decide whether it becomes a minor `attention` event on Otto's awareness bus.

## Input → Movement → Output

Input: JPEG frames from a camera share and the model's `notice_environmental_observation` call. Movement: the server checks consent, size, rate and freshness, forwards the frame and drops its bytes, then checks the proposal, and the browser checks again that the camera share is the same one. Output: an `attention` event (importance minor) passed to `otto.notify`; no action is taken.

## Why this shape

A frame is a bystander's image, so consent is checked on both ends and only metadata is kept (D-21). The model's remark is bounded to four topics and 120 plain characters, rate-limited, tied to a share generation, and can only ever become a reaction, never a tool action (D-30).

## Steps

1. The visitor starts a camera share. The hook numbers the share (a generation) and tells the server: [`web/src/otto/useScreenShare.ts:172`](../../web/src/otto/useScreenShare.ts), [`web/src/otto/useVoiceAssistant.ts:723`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:726`](../../web/src/otto/useVoiceAssistant.ts).
2. The Bridge accepts only a newer generation, records the source and grants perception consent to that source alone: [`server/app/voice/session/capture.py:18`](../../server/app/voice/session/capture.py), [`server/app/voice/session/capture.py:25`](../../server/app/voice/session/capture.py).
3. The browser sends a JPEG about once a second: [`web/src/otto/useScreenShare.ts:161`](../../web/src/otto/useScreenShare.ts), [`web/src/otto/useVoiceAssistant.ts:800`](../../web/src/otto/useVoiceAssistant.ts).
4. `send_frame` re-checks a share is on, the gap, base64, size and JPEG magic, then the gateway checks consent and rate: [`server/app/voice/session/capture.py:30`](../../server/app/voice/session/capture.py), [`server/app/voice/session/capture.py:34`](../../server/app/voice/session/capture.py), [`server/app/voice/perception.py:62`](../../server/app/voice/perception.py).
5. The frame goes to the model, and only its metadata stays: [`server/app/voice/session/capture.py:51`](../../server/app/voice/session/capture.py), [`server/app/voice/session/capture.py:53`](../../server/app/voice/session/capture.py).
6. The model may call `notice_environmental_observation` with a topic, a short message and a confidence: [`server/app/voice/tools.py:347`](../../server/app/voice/tools.py).
7. `accept_environmental_proposal` needs: a known topic and confidence `sufficient`; a camera (not screen) share; a granted camera frame at most 5 seconds old; 15 seconds since the last proposal; and no repeat of the same topic within 60 seconds. The message is cleaned, link-free and at most 120 characters: [`server/app/voice/environmental.py:57`](../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:72`](../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:87`](../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:18`](../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:19`](../../server/app/voice/environmental.py), [`server/app/voice/environmental.py:20`](../../server/app/voice/environmental.py).
8. It is queued on the sink with the share's generation: [`server/app/voice/tools.py:368`](../../server/app/voice/tools.py).
9. The Bridge sends an `environmental` message only if the camera share and generation still match: [`server/app/voice/bridge.py:749`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:753`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:756`](../../server/app/voice/bridge.py).
10. The browser accepts it only for the current camera share and generation and turns it into `{ type: 'attention', importance: 'minor', topic, message }`: [`web/src/otto/session/panelMessages.ts:76`](../../web/src/otto/session/panelMessages.ts), [`web/src/otto/awareness/environmental.ts:25`](../../web/src/otto/awareness/environmental.ts), [`web/src/otto/awareness/environmental.ts:33`](../../web/src/otto/awareness/environmental.ts).
11. `Otto` hands it to the awareness bus, where Otto's own judgement decides whether and how much to react: [`web/src/otto/Otto.tsx:134`](../../web/src/otto/Otto.tsx), [`web/src/otto/awareness/events.ts:90`](../../web/src/otto/awareness/events.ts).

## Stops

- Any failed check returns `accepted: False` to the model, or silently drops the message, and nothing reaches Otto: [`server/app/voice/tools.py:366`](../../server/app/voice/tools.py).
- Stopping the share (generation advances) makes a late proposal stale on both ends: [`server/app/voice/session/capture.py:26`](../../server/app/voice/session/capture.py), [`web/src/otto/awareness/environmental.ts:31`](../../web/src/otto/awareness/environmental.ts).

## If you change this

- **Hits:** [Perception gateway](../objects/awareness-perception/perception-gateway.md); [Environmental awareness](../objects/awareness-perception/environmental-awareness.md); [Awareness event bus and reactions](../objects/awareness-perception/awareness-events.md); [Screen capture](../objects/awareness-perception/screen-capture.md); [Tool implementations](../objects/tools-policy/tool-implementations.md)
- **Does not hit:** [Avatar state](../objects/awareness-perception/avatar-state.md) (server avatar events are a separate message; this chain ends as an `attention` awareness event); [Gesture control](../objects/awareness-perception/gesture-control.md)

## Surfaces

| Surface | Role |
|---|---|
| `useScreenShare.ts`, `useVoiceAssistant.ts` | capture, frames, the generation |
| `bridge.py`, `perception.py` | consent, limits, forward and drop |
| `environmental.py`, `tools.py` | the proposal rules and tool |
| `awareness/environmental.ts`, `Otto.tsx` | browser gate and handoff |

## See

- Objects: [Perception gateway](../objects/awareness-perception/perception-gateway.md), [Environmental awareness](../objects/awareness-perception/environmental-awareness.md), [Awareness event bus and reactions](../objects/awareness-perception/awareness-events.md)
- Source: [`server/app/voice/environmental.py`](../../server/app/voice/environmental.py), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py), [`web/src/otto/awareness/environmental.ts`](../../web/src/otto/awareness/environmental.ts)
