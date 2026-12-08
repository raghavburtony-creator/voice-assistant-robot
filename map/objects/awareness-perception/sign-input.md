---
type: object
cluster: awareness-perception
universe: leftover
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/sign/sign.ts
description: Retired sign-language input; sign/, signRecognition.ts, fakeSignRecognizer
---

# Sign input (retired pilot)

Retired sign-language input slice (D-29): `sign/` rules, hook and panel, plus `signRecognition.ts`. Still mounted in the panel; no provider or language was ever chosen.

## Why this shape

The slice turned recognised signs into text only after the visitor confirmed or corrected them, with a capture lifecycle that never restarts by itself. E4 was retired and Q-09 dropped, so it is kept as leftover, not extended.

## Shape

- State machine and stop reasons: [`web/src/otto/sign/sign.ts:29`](../../../web/src/otto/sign/sign.ts), [`web/src/otto/sign/sign.ts:41`](../../../web/src/otto/sign/sign.ts), [`web/src/otto/sign/sign.ts:69`](../../../web/src/otto/sign/sign.ts).
- Confirmation prefix and low-confidence threshold: [`web/src/otto/sign/sign.ts:13`](../../../web/src/otto/sign/sign.ts), [`web/src/otto/sign/sign.ts:15`](../../../web/src/otto/sign/sign.ts); `confirmSign`, `correctSign`: [`web/src/otto/sign/sign.ts:121`](../../../web/src/otto/sign/sign.ts), [`web/src/otto/sign/sign.ts:125`](../../../web/src/otto/sign/sign.ts).
- Capture caps: [`web/src/otto/sign/sign.ts:38`](../../../web/src/otto/sign/sign.ts), [`web/src/otto/sign/sign.ts:81`](../../../web/src/otto/sign/sign.ts).
- `SignRecognitionGate` validates every adapter update: [`web/src/otto/signRecognition.ts:14`](../../../web/src/otto/signRecognition.ts).
- Hook and panel: [`web/src/otto/sign/useSign.ts`](../../../web/src/otto/sign/useSign.ts), [`web/src/otto/sign/SignInput.tsx`](../../../web/src/otto/sign/SignInput.tsx); mounted at [`web/src/otto/VoiceAssistant.tsx:242`](../../../web/src/otto/VoiceAssistant.tsx); fake adapter for the lab: [`web/src/lab/fakeSignRecognizer.ts`](../../../web/src/lab/fakeSignRecognizer.ts).
- Status in docs: [`docs/decisions.md:383`](../../../docs/decisions.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Sign ML pipeline (retired)](../awareness-perception/sign-ml.md); [Voice panel](../voice-client/voice-panel.md)
- **looks-like-but-is-not:** [Gesture control](../awareness-perception/gesture-control.md) is live hand navigation, not sign language.

## If you change this

- **Hits:** [Voice panel](../voice-client/voice-panel.md); [Sign ML pipeline (retired)](../awareness-perception/sign-ml.md); [`web/e2e/sign.spec.ts`](../../../web/e2e/sign.spec.ts)
- **Does not hit:** [Gesture control](../awareness-perception/gesture-control.md); [Screen capture](../awareness-perception/screen-capture.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | signs, confirms text |
| Lab | drives it with the fake recogniser |

## See

- Source: [`web/src/otto/sign/sign.ts`](../../../web/src/otto/sign/sign.ts)
- [`docs/sign-language-pilot-proposal.md`](../../../docs/sign-language-pilot-proposal.md)
