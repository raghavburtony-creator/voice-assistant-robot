---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/gesture-control/gesture.ts
description: Local hand tracking and swipe navigation (D-31)
---

# Gesture control

Local hand tracking and swipe navigation (D-31): `gesture-control/gesture.ts` rules and `useGestureControl.ts` camera and MediaPipe lifecycle.

## Why this shape

Hand control is independently consented and stays on the device: video and landmarks never leave the browser module. Pure rules (`gesture.ts`) decide what a hand and a swipe are; the hook only loads the model and the camera.

## Shape

- Hand description and swipe recogniser: [`web/src/otto/gesture-control/gesture.ts:38`](../../../web/src/otto/gesture-control/gesture.ts), [`web/src/otto/gesture-control/gesture.ts:105`](../../../web/src/otto/gesture-control/gesture.ts); camera-mirrored direction: [`web/src/otto/gesture-control/gesture.ts:9`](../../../web/src/otto/gesture-control/gesture.ts).
- Next or previous destination: [`web/src/otto/gesture-control/gesture.ts:73`](../../../web/src/otto/gesture-control/gesture.ts); destination ids use the runtime id rule: [`web/src/otto/gesture-control/gesture.ts:1`](../../../web/src/otto/gesture-control/gesture.ts).
- Hook phases and MediaPipe load: [`web/src/otto/gesture-control/useGestureControl.ts:9`](../../../web/src/otto/gesture-control/useGestureControl.ts), [`web/src/otto/gesture-control/useGestureControl.ts:13`](../../../web/src/otto/gesture-control/useGestureControl.ts).
- Mounted in the panel when the host passes `gestureNavigation`: [`web/src/otto/VoiceAssistant.tsx:196`](../../../web/src/otto/VoiceAssistant.tsx).
- In `CORE`: [`web/src/otto/layers.test.ts:21`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Voice panel](../voice-client/voice-panel.md)
- **looks-like-but-is-not:** [Screen capture](../awareness-perception/screen-capture.md): that sends still frames to the server; this never does.

## If you change this

- **Hits:** [Voice panel](../voice-client/voice-panel.md); [Page context and budget](../voice-client/page-context.md)
- **Does not hit:** [Screen capture](../awareness-perception/screen-capture.md); [Perception gateway](../awareness-perception/perception-gateway.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | turns it on, swipes |
| Host `onNavigate` | receives a destination id |

## See

- Source: [`web/src/otto/gesture-control/gesture.ts`](../../../web/src/otto/gesture-control/gesture.ts)
- [`docs/decisions.md`](../../../docs/decisions.md)
