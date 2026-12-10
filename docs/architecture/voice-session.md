> **Section:** A4 · **Scope:** The production browser/server voice connection, model session and provider adapter seam.
> **Responsibilities and boundaries:** The browser uses the app-owned WebSocket protocol. The server owns the API key, Gemini Live model connection, ADK bridge and session lifecycle. The optional direct Gemini package transport is separate and experimental.
> **Relationships and contracts:** The route docstring defines inbound/outbound message shapes; PCM audio is binary and control/context are JSON. Output ordering and interruption are handled by the server writer.
> **Status:** Production path is implemented in source. CTX-01 adds pinned ADK compression/resumption and visitor-approved ID-only task/decision handoff. Optional direct browser-to-Gemini transport is Experimental and unsupported; no compatibility claim is made. Q-01 is dropped as a scope decision, not a test result.
> **Decisions:** D-01, D-04, D-05, D-08, D-09, D-33, D-35, D-37; Q-01 (dropped).
> **Implementation:** server/app/voice/route.py; bridge.py; session/; context_steward.py; handoff.py; model.py; events.py; output.py; web/src/otto/messages.ts; web/src/otto/useVoiceAssistant.ts; web/src/otto/session/; web/src/otto/VoiceAssistant.tsx; web/src/otto/gemini/transports.ts.
> **Tests:** server/tests/test_voice.py; test_voice_split.py; test_context_steward.py; web message and lab fake-server tests.
> **Related:** A2, A3, A5, A6; voice-and-sessions and contracts-and-protocol decisions; UML 02–04; map/processes/session-start.md and voice-turn.md.
# A4 Voice session and provider boundary

## Voice provider boundary (D-33)

The first-party application uses Otto's `/api/v1/voice/live` WebSocket. The browser protocol is app-owned; the server owns the Gemini API key, ADK Live session, provider event translation and tool execution. This is the production path shown above.

The optional `web/src/otto/gemini/transports.ts` `type: 'live'` transport is a separate direct-to-Gemini adapter for consumers of the optional mascot subpath. It is experimental and unsupported, not the app's production route or a compatibility promise: its v1alpha constrained-token assumptions differ from Google's current v1beta ephemeral-token guidance and the pinned Python SDK's documented v1alpha token support. It also does not implement a checked tool-response path, so it cannot replace the server path for Otto's actions.

The intended replacement seam is the server's `LiveSession` adapter (`connect_adk` / `_AdkLiveSession` and `model.py`) producing app-owned `VoiceEvent` values for `Bridge` and `output.py`. **Current limitation:** `LiveSession.events()` still yields raw ADK event objects and `Bridge` translates them. That event-model leak must move inside the adapter before a second provider is added. The `ToolRegistry`, policy engine, checked tools and sink remain shared and provider-independent (D-02, D-19, D-22). Q-01 is dropped because the project is not pursuing a supported direct-browser provider path; this does not remove the typed-event prerequisite for any future second server-side provider.

In the web kit, **core** files hold the rules and **shell** files hold the adapters and React (D-13, enforced by `layers.test.ts`). The server has the same split (adapters `route.py` and `bridge.py`, checked actions in `tools.py`, app settings in `app_config.py`), but no test enforces it there (Q-05).

## Current wire/session facts

The production connection is `/api/v1/voice/live`, mounted under the server voice router. The browser sends 16 kHz mono PCM16 microphone data as binary frames, along with JSON control messages. The server returns 24 kHz mono PCM16 speech as binary frames and JSON event messages. The route docstring is the detailed protocol source; this fragment does not duplicate that schema.

The session is bounded by `MAX_SESSION_SECONDS` and `MAX_SESSIONS` (D-04); context compression and provider resumption do not extend that cap. For the pinned Gemini 3.8 Live model, ADK `RunConfig` enables session resumption and sliding-window compression at 104,858 prompt tokens (80% of the 131,072-token input window), targeting 65,536 tokens. The steward observes final per-turn usage only and reports once at 80% and 95%; missing usage is unknown, never estimated or stored. The server checks configured origins and refuses untrusted origins (D-09). The API key remains server-only (D-01). The browser and model loops remain separate from the output queue so speech, interruptions and messages preserve their own handling (D-05).

## Known seam and deferred verification

The existing architecture records a current adapter limitation: `LiveSession.events()` still yields raw ADK event objects and the bridge translates them. The provider adapter is therefore not yet a fully provider-neutral typed-event boundary. Q-01 is dropped because the optional direct package adapter is not a supported product path and will not be live-verified under the current scope. Its endpoint/authentication and wire compatibility remain unknown; this is not evidence that the experimental transport works. Any future second server-side provider still needs the typed-event adapter boundary and the existing checked tool path.

## Traceability

- Protocol source: [server/app/voice/route.py](../../server/app/voice/route.py) docstring.
- Server bridge: [server/app/voice/bridge.py](../../server/app/voice/bridge.py).
- Browser schema: [web/src/otto/messages.ts](../../web/src/otto/messages.ts).
- See the [risk register](risks.md) and [Q-01](../decisions/voice-and-sessions.md).
