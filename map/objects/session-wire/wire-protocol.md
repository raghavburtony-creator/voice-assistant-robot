---
type: object
cluster: session-wire
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: server/app/voice/route.py
description: Every message type, both directions; docstring in route.py, checked by messages.ts
---

# Wire protocol

Every message type in both directions between browser and server. The code home is the `route.py` module docstring; the browser checks it in `messageSchema`.

## Why this shape

The protocol has two ends and no schema file: the docstring is the server's statement and `messageSchema` is the browser's check (D-02), so a change must land on both in one PR. Binary frames are 16 kHz mono PCM16 up and 24 kHz mono PCM16 down.

## Shape

- Client to server list: [`server/app/voice/route.py:3-11`](../../../server/app/voice/route.py).
- Server to client list and the `ended` and `error` codes: [`server/app/voice/route.py:12-30`](../../../server/app/voice/route.py).
- Browser check of server messages (`messageSchema`, `parseServerMessage`): [`web/src/otto/messages.ts:12`](../../../web/src/otto/messages.ts), [`web/src/otto/messages.ts:66`](../../../web/src/otto/messages.ts).
- Server reads client messages in `browser_to_model`; frames over 64 KB and text over 2000 chars are cut or dropped: [`server/app/voice/bridge.py:535`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:44`](../../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:45`](../../../server/app/voice/bridge.py).
- The lab's fake server speaks the same protocol: [`web/src/lab/fakeServer.ts`](../../../web/src/lab/fakeServer.ts).

## Connected to

- **owns:** nothing
- **owned-by:** [Voice route](../session-wire/voice-route.md)
- **joins:** [Message schema](../voice-client/message-schema.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md)
- **looks-like-but-is-not:** [Message schema](../voice-client/message-schema.md) is the browser's checker, not the contract's source.

## If you change this

- **Hits:** [ADK bridge](../session-wire/adk-bridge.md); [Message schema](../voice-client/message-schema.md); [useVoiceAssistant](../voice-client/use-voice-assistant.md); [`web/src/lab/fakeServer.ts`](../../../web/src/lab/fakeServer.ts)
- **Does not hit:** [Tool registry](../tools-policy/tool-registry.md) (a new tool changes an `action` payload, not the message type list, unless it adds a type)

## Surfaces

| Surface | Role |
|---|---|
| Server `route.py`, `bridge.py` | write and read |
| Browser `messages.ts`, `useVoiceAssistant.ts` | check and read |
| Lab `fakeServer.ts` | mimics |

## See

- Source: [`server/app/voice/route.py`](../../../server/app/voice/route.py)
- [`docs/README.md`](../../../docs/README.md)
