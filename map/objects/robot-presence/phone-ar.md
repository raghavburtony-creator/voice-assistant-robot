---
type: object
cluster: robot-presence
universe: live
status: verified
verified: 2026-12-11
commit: 8b9ee95
entity: web/src/otto/robot/usePhoneAR.ts
description: Opt-in Android WebXR AR presentation; usePhoneAR, PhoneARControls, phoneAR.ts (core)
---

# Phone AR

An opt-in presentation path for Android phones: `usePhoneAR` starts a WebXR `immersive-ar` session and draws the existing Otto canvas as a transparent plane, `PhoneARControls` is its touch overlay, and `phoneAR.ts` holds the pure rules (D-13).

## Why this shape

It is a picture adapter, not a second robot: the robot, its state and every action stay in the kit, and only the image is placed in the room. Touch is the complete interaction path; hand tracking only adds a shortcut. Camera frames, depth and poses stay in the frame loop. Only the runtime's opaque anchor handle may be saved, and only after the visitor presses "Remember this spot".

This card describes what the code does. It makes no claim that any device has been tested.

## Shape

- **Rules (core, in `CORE`):** [`web/src/otto/layers.test.ts:34`](../../../web/src/otto/layers.test.ts). `phoneAR.ts` has no React and no browser globals; the hook re-exports it at [`web/src/otto/robot/usePhoneAR.ts:20`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Capability:** `isAndroidPhone` and `supportsPhoneAR` need an Android Mobile user agent and `isSessionSupported('immersive-ar')`: [`web/src/otto/robot/phoneAR.ts:89`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:93`](../../../web/src/otto/robot/phoneAR.ts); the hook asks once at [`web/src/otto/robot/usePhoneAR.ts:391`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Session request:** `phoneARSessionInit` asks floating mode for `dom-overlay` only, and placement modes for optional `local`, `hit-test`, `anchors`, `hand-tracking` and, when the browser exposes it, `depth-sensing`: [`web/src/otto/robot/phoneAR.ts:231`](../../../web/src/otto/robot/phoneAR.ts). The hook calls `requestSession` before its first `await`, while the tap is active: [`web/src/otto/robot/usePhoneAR.ts:671`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Renderer:** `createPhoneARRenderer` compiles the presentation shader, draws the snapshot plane per view and releases texture, buffer and program in `dispose`: [`web/src/otto/robot/usePhoneAR.ts:124`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:318`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:322`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Placement:** `PHONE_AR_FLOATING_MODEL` puts Otto in front of the viewer; `phoneARPlacementMatrix` lifts a hit or anchor pose by a fixed offset: [`web/src/otto/robot/phoneAR.ts:178`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:205`](../../../web/src/otto/robot/phoneAR.ts). Hit testing and anchors are used when present: [`web/src/otto/robot/phoneAR.ts:116`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:120`](../../../web/src/otto/robot/phoneAR.ts); the hook's use: [`web/src/otto/robot/usePhoneAR.ts:730`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:817`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Touch and hand input:** `phoneARTouchActions` lists place, reposition, return to floating and exit (floating shows only Exit): [`web/src/otto/robot/phoneAR.ts:128`](../../../web/src/otto/robot/phoneAR.ts). `phoneARHandInput` is `available` only when `hand-tracking` was granted and a hand source exists, and `isHandSelectEvent` stops a phone tap from confirming a placement: [`web/src/otto/robot/phoneAR.ts:142`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:151`](../../../web/src/otto/robot/phoneAR.ts).
- **Depth occlusion:** `phoneARDepthFormat` accepts a granted CPU-optimised session in a decodable format, `phoneARDepthSample` validates each buffer, `phoneARDepthOcclusion` turns missing frames into `active` or `paused`, and `phoneARDepthVisibility` mirrors the shader's soft edge: [`web/src/otto/robot/phoneAR.ts:281`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:294`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:317`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:349`](../../../web/src/otto/robot/phoneAR.ts). The hook reads it per frame and treats a throw as a gap: [`web/src/otto/robot/usePhoneAR.ts:95`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:289`](../../../web/src/otto/robot/usePhoneAR.ts). `phoneAR.ts` marks the depth-axis convention as an `ASSUMPTION`: [`web/src/otto/robot/phoneAR.ts:325`](../../../web/src/otto/robot/phoneAR.ts).
- **Saved placement (local, opt-in):** the record holds `handle`, `mode` and `savedAt` only; it is restorable 30 days and then marked for deletion for 30 more: [`web/src/otto/robot/phoneAR.ts:367`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/phoneAR.ts:379`](../../../web/src/otto/robot/phoneAR.ts). `phoneARRestorePlan` picks none, restore, unsupported or missing: [`web/src/otto/robot/phoneAR.ts:452`](../../../web/src/otto/robot/phoneAR.ts). The hook stores it under `PHONE_AR_PLACEMENT_KEY`, saves in `savePlacement`, clears in `forgetSavedPlacement`, and gives up a restore after `PHONE_AR_RESTORE_TIMEOUT_MS`: [`web/src/otto/robot/usePhoneAR.ts:35`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:485`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:529`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:890`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Cleanup:** `disposePhoneARResources` cancels the frame, the end listener, the hit-test source and the anchor, then the renderer; on unmount the hook also ends the session and loses its WebGL context: [`web/src/otto/robot/phoneAR.ts:163`](../../../web/src/otto/robot/phoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:613`](../../../web/src/otto/robot/usePhoneAR.ts), [`web/src/otto/robot/usePhoneAR.ts:943`](../../../web/src/otto/robot/usePhoneAR.ts).
- **Overlay:** `PhoneARControls` renders the four touch actions plus "Remember this spot" / "Forget this spot", a polite status line and an always-present Exit button, and moves focus when the group changes: [`web/src/otto/robot/PhoneARControls.tsx:48`](../../../web/src/otto/robot/PhoneARControls.tsx), [`web/src/otto/robot/PhoneARControls.tsx:91`](../../../web/src/otto/robot/PhoneARControls.tsx), [`web/src/otto/robot/PhoneARControls.tsx:121`](../../../web/src/otto/robot/PhoneARControls.tsx). Wording helpers: [`web/src/otto/robot/PhoneARControls.tsx:10`](../../../web/src/otto/robot/PhoneARControls.tsx), [`web/src/otto/robot/PhoneARControls.tsx:24`](../../../web/src/otto/robot/PhoneARControls.tsx), [`web/src/otto/robot/PhoneARControls.tsx:37`](../../../web/src/otto/robot/PhoneARControls.tsx).
- **Wiring:** `Otto.tsx` calls `usePhoneAR` and renders the overlay; `VoiceAssistant` receives the controls as a prop: [`web/src/otto/Otto.tsx:104`](../../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:342`](../../../web/src/otto/Otto.tsx), [`web/src/otto/VoiceAssistant.tsx:133`](../../../web/src/otto/VoiceAssistant.tsx).
- **Privacy guards under test:** no network, storage or camera APIs in these files, and depth is read through `getDepthInformation`: [`web/src/otto/layers.test.ts:84`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:92`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:101`](../../../web/src/otto/layers.test.ts).

## Connected to

- **owns:** the AR session, its renderer and the saved-placement record
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [Robot renderer](../robot-presence/robot-renderer.md) (its canvas is the image drawn on the plane)
- **looks-like-but-is-not:** [Movement stage](../robot-presence/movement-stage.md) walks Otto across the page; this places a picture of him in the room.

## If you change this

- **Hits:** [Otto component](../robot-presence/otto-component.md); [Robot renderer](../robot-presence/robot-renderer.md)
- **Does not hit:** [Movement stage](../robot-presence/movement-stage.md); [Idle lifecycle](../robot-presence/idle-lifecycle.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | opts in on a supported Android phone; uses touch buttons (hand pinch is an optional shortcut) |
| Host | none |

## See

- Source: [`web/src/otto/robot/usePhoneAR.ts`](../../../web/src/otto/robot/usePhoneAR.ts)
- Routing row "Android phone AR" in [`docs/README.md`](../../../docs/README.md)
