---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/capture.ts
description: Screen share lifecycle and stop rules (D-21); useScreenShare, ScreenShare
---

# Screen capture

`capture.ts` with `useScreenShare.ts` and `ScreenShare.tsx`: the camera or screen share lifecycle and when it must stop (D-21).

## Why this shape

A share sends still frames only while the visitor shares, never keeps them, and stops by itself for four reasons. The pure rules say when and how big; the shell does the capture. The camera asks for video only: the microphone has its own consent (D-05).

## Shape

- `CaptureStopReason` and `captureStop`: [`web/src/otto/capture.ts:6`](../../../web/src/otto/capture.ts), [`web/src/otto/capture.ts:26`](../../../web/src/otto/capture.ts).
- At most one frame a second (client interval 1100 ms), 768 px long side: [`web/src/otto/capture.ts:10`](../../../web/src/otto/capture.ts), [`web/src/otto/capture.ts:11`](../../../web/src/otto/capture.ts); `maskBoxes` masks private regions: [`web/src/otto/capture.ts:47`](../../../web/src/otto/capture.ts).
- `useScreenShare` phases off, notice, starting, on: [`web/src/otto/useScreenShare.ts:13`](../../../web/src/otto/useScreenShare.ts); private elements to mask: [`web/src/otto/useScreenShare.ts:36`](../../../web/src/otto/useScreenShare.ts).
- `ScreenShare` shows the notice and sends `capture` and `frame` messages: [`web/src/otto/ScreenShare.tsx:33`](../../../web/src/otto/ScreenShare.tsx).
- The server checks again: [`server/app/voice/bridge.py:510`](../../../server/app/voice/bridge.py).
- Generation counter for stale shares: [`web/src/otto/useVoiceAssistant.ts:224`](../../../web/src/otto/useVoiceAssistant.ts).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Perception gateway](../awareness-perception/perception-gateway.md); [Environmental awareness](../awareness-perception/environmental-awareness.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **looks-like-but-is-not:** [Gesture control](../awareness-perception/gesture-control.md): hand control uses the camera locally and sends nothing.

## If you change this

- **Hits:** [Perception gateway](../awareness-perception/perception-gateway.md); [Environmental awareness](../awareness-perception/environmental-awareness.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Voice panel](../voice-client/voice-panel.md)
- **Does not hit:** [Gesture control](../awareness-perception/gesture-control.md); [Page snapshot](../awareness-perception/page-snapshot.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | starts and stops, sees a text status |
| Server | receives frames |

## See

- Source: [`web/src/otto/capture.ts`](../../../web/src/otto/capture.ts)
- [`web/src/otto/capture.test.ts`](../../../web/src/otto/capture.test.ts)
- [`web/src/otto/useScreenShare.test.ts`](../../../web/src/otto/useScreenShare.test.ts)
