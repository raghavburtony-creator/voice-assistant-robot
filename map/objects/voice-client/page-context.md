---
type: object
cluster: voice-client
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/context.ts
description: Runtime page info, 16 KB budget, runtimeId (D-23)
---

# Page context and budget

`context.ts` (with `contextBudget.ts`, `runtimeId.ts`): what each screen tells Otto about itself, sent only while a conversation is open (D-23).

## Why this shape

A page publishes small JSON under a key; it is forwarded to the server and read by `get_screen_context`. Every list is capped to the server's size limit before sending, because the server refuses an over-size update and clears that key. Lists that belong to a page are cleared when the page changes.

## Shape

- `publishContext`, `useAssistantContext`, `currentContext`, `subscribeContext`: [`web/src/otto/context.ts:38`](../../../web/src/otto/context.ts), [`web/src/otto/context.ts:75`](../../../web/src/otto/context.ts), [`web/src/otto/context.ts:62`](../../../web/src/otto/context.ts), [`web/src/otto/context.ts:66`](../../../web/src/otto/context.ts).
- Page-scoped keys and `clearPageContext`: [`web/src/otto/context.ts:45`](../../../web/src/otto/context.ts), [`web/src/otto/context.ts:48`](../../../web/src/otto/context.ts).
- `findDestination` checks a destination is still reported before navigating: [`web/src/otto/context.ts:53`](../../../web/src/otto/context.ts).
- 16 KB limit and `capList`: [`web/src/otto/contextBudget.ts:8`](../../../web/src/otto/contextBudget.ts), [`web/src/otto/contextBudget.ts:32`](../../../web/src/otto/contextBudget.ts); the server's number: [`server/app/voice/bridge.py:48`](../../../server/app/voice/bridge.py).
- Id rule 1 to 64 chars: [`web/src/otto/runtimeId.ts:6`](../../../web/src/otto/runtimeId.ts). Its comment names `tools.py` for the server twin; the server rule is in `runtime.py` ([`server/app/voice/runtime.py:7`](../../../server/app/voice/runtime.py)).

## Connected to

- **owns:** nothing
- **owned-by:** [useVoiceAssistant](../voice-client/use-voice-assistant.md) (forwards updates, debounced)
- **joins:** [Runtime page context](../tools-policy/runtime-page-context.md) (server end of the same rules); [Guide targets](../guidance/guide-targets.md) (publishes `guide_targets`); [Page snapshot](../awareness-perception/page-snapshot.md)
- **looks-like-but-is-not:** [Page snapshot](../awareness-perception/page-snapshot.md): the privacy-filtered DOM snapshot is read by the kit; this is what the host page chooses to publish.

## If you change this

- **Hits:** [useVoiceAssistant](../voice-client/use-voice-assistant.md); [Runtime page context](../tools-policy/runtime-page-context.md); [Guide targets](../guidance/guide-targets.md); [Message schema](../voice-client/message-schema.md)
- **Does not hit:** [Environmental awareness](../awareness-perception/environmental-awareness.md)

## Surfaces

| Surface | Role |
|---|---|
| Host pages | publish with `useAssistantContext` |
| Server tools | read via `get_screen_context` |

## See

- Source: [`web/src/otto/context.ts`](../../../web/src/otto/context.ts)
- [`web/src/otto/context.test.ts`](../../../web/src/otto/context.test.ts)
- [`web/src/otto/contextBudget.test.ts`](../../../web/src/otto/contextBudget.test.ts)
