---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/VoiceAssistant.tsx
description: Panel UI, ui.tsx, voice.css, consent.ts
---

# Voice panel

`VoiceAssistant.tsx` (with `ui.tsx`, `voice.css`, `consent.ts`): the voice panel, its few controls and the visitor's remembered mic choices.

## Why this shape

Everything Otto says or does is also in the panel as text, because the robot is decorative (D-06). Controls are minimal and restylable in `voice.css`; storage can be blocked, so each read and write in `consent.ts` is guarded.

## Shape

- `VoiceAssistant` component takes an `assistant` (the hook's result), `currentPage`, `onClose`: [`web/src/otto/VoiceAssistant.tsx:87`](../../../web/src/otto/VoiceAssistant.tsx).
- `VoiceCard` renders a card as text with follow-up chips: [`web/src/otto/VoiceAssistant.tsx:28`](../../../web/src/otto/VoiceAssistant.tsx).
- Answer-length choice: [`web/src/otto/VoiceAssistant.tsx:85`](../../../web/src/otto/VoiceAssistant.tsx).
- `ui.tsx` controls: [`web/src/otto/ui.tsx:22`](../../../web/src/otto/ui.tsx), [`web/src/otto/ui.tsx:31`](../../../web/src/otto/ui.tsx).
- Mic consent, push or open mic, answer length stored under `STORAGE_PREFIX`: [`web/src/otto/consent.ts:12`](../../../web/src/otto/consent.ts), [`web/src/otto/consent.ts:34`](../../../web/src/otto/consent.ts).
- The memory proposal card and the Memory section (switch, list, Forget) also render in this file; they are catalogued as [Memory panel](../memory-privacy/memory-panel.md): [`web/src/otto/VoiceAssistant.tsx:63`](../../../web/src/otto/VoiceAssistant.tsx), [`web/src/otto/VoiceAssistant.tsx:273`](../../../web/src/otto/VoiceAssistant.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** [Otto component](../robot-presence/otto-component.md)
- **joins:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Screen capture](../awareness-perception/screen-capture.md)
- **looks-like-but-is-not:** [Otto component](../robot-presence/otto-component.md) (`Otto.tsx`) owns the session lifecycle; this is only the panel.

## If you change this

- **Hits:** [Otto component](../robot-presence/otto-component.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **Does not hit:** [Robot renderer](../robot-presence/robot-renderer.md); [Wake word](../voice-client/wake-word.md)

## Surfaces

| Surface | Role |
|---|---|
| Visitor | reads transcript and cards, sets mic and length |
| `localStorage` | stores choices |

## See

- Source: [`web/src/otto/VoiceAssistant.tsx`](../../../web/src/otto/VoiceAssistant.tsx)
- [`web/src/otto/voice.css`](../../../web/src/otto/voice.css)
