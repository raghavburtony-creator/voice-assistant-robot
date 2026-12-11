# Voice and sessions
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [voice-session.md](../architecture/voice-session.md)
## Accepted decisions
## D-01 The Gemini key stays on the server

**Decision:** Only the server holds `GEMINI_API_KEY`. The browser talks to the server over a WebSocket and never sees the key.
**Why:** Live audio is billed to the key's owner, and anything in the browser is public.
**Where:** `server/app/config.py`; README, "How it works".

## D-04 Sessions are capped in length and number

**Decision:** `max_session_seconds` (600) and `max_sessions` (4) limit live sessions. The server tells the browser the limit in `ready`.
**Why:** Live audio is billed per minute.
**Where:** `server/app/config.py`, `server/app/voice/route.py`.

## D-05 The microphone is silent while Otto is audible

**Decision:** While Otto speaks, the browser sends no microphone audio. The page listens for a voice clearly louder than his echo (`BARGE_IN`), then sends what it held back. "Clearly louder" is judged against the room: a level above `BARGE_IN.level` and above `floorRatio` times a noise floor learned while Otto is silent, for `holdMs`. The open mic sends only a validated turn (`VAD`, `speechGate.ts`), so steady background noise is neither streamed nor read as speech.
**Why:** Browsers don't cancel Otto's echo reliably, so the model would hear itself.
**Where:** `BARGE_IN` and `VAD` in `web/src/otto.config.ts`, `web/src/otto/speechGate.ts`; README, "How it works". `BARGE_IN.level` still needs tuning on real hardware.

## D-08 "Hey Otto" is off until the visitor turns it on

**Decision:** The wake word is off by default, and a banner shows whenever it is listening.
**Why:** In Chrome and Edge, browser speech recognition sends microphone sound to the browser maker.
**Where:** `web/src/otto/wakeWord.ts` (`useWakeSetting`), `web/src/otto/Otto.tsx` (the "Listening for…" status); README, "How it works".

## D-09 CORS lists explicit origins

**Decision:** `CORS_ORIGINS` must name exact origins. A wildcard is refused at startup.
**Why:** A wildcard would let any site open a billed session.
**Where:** `server/app/config.py`; test `test_foreign_origin_is_refused`.

## D-33 The production voice path is Otto's server-owned provider adapter

**Decision:**
- **Production transport.** First-party voice sessions use Otto's own `/api/v1/voice/live` WebSocket protocol. The browser sends Otto protocol messages and 16 kHz PCM16; the server returns Otto protocol messages and 24 kHz PCM16. The Gemini API key, Live session and provider credentials remain server-side (D-01). The browser does not connect to a provider endpoint in the production application flow.
- **Provider boundary.** Gemini-specific session construction belongs in the server adapter: `model.py`, `connect_adk` and `_AdkLiveSession` in `bridge.py`, with provider-event translation in `events.py`. The app-owned contract is the `LiveSession` lifecycle, typed `VoiceEvent` values, the `Bridge`/output path, and the existing `ToolRegistry` → policy → checked-tool/sink chain. A replacement provider must adapt to that contract; it must not create a second agent/router or execute tools outside D-02/D-22.
- **Known seam gap.** The contract is not fully provider-neutral yet: `LiveSession.events()` currently yields raw ADK event objects (`Any`), and `Bridge` relies on `EventTranslator` to read their ADK-shaped fields. Before adding another provider, move that translation inside the provider adapter and make `LiveSession.events()` yield app-owned `VoiceEvent` values. This decision records the boundary; it does not claim that refactor or a second provider is shipped.
- **Direct browser transport.** The optional `type: 'live'` path in `web/src/otto/gemini/transports.ts` is an experimental, unsupported adapter, not the production assistant path or a promised compatibility contract. It currently targets the v1alpha constrained endpoint and a Gemini 2.5 preview model; the current Google ephemeral-token guide documents v1beta and `gemini-3.8-live`, while the pinned `google-genai==2.34.0` source documents ephemeral-token Live connections as v1alpha-only. The browser parser reduces `toolCall` to a thinking event and has no checked tool-response route through the server's `ToolRegistry`. This path will not receive credential-backed validation or production promotion under the current scope. Do not rely on it or change its protocol defaults. Reconsider it only through a new product-scoped issue, a live credential-backed test plan, and a tool route that preserves D-02/D-22.
- **Source review versus endpoint proof.** The pinned SDK's public types and Google's Live documentation support 16 kHz PCM input, 24 kHz PCM output, the setup/content fields, `realtimeInput.audioStreamEnd`, and the `serverContent` event fields parsed by the adapter. That is source-level confirmation, not a live compatibility test. The exact endpoint/auth handshake, token acceptance for the pinned version, text versus binary JSON frames, and image/video limits remain unverified; no compatibility claim is made for the optional browser transport. Q-01 is dropped because D-33 establishes the supported server-owned production boundary and the optional direct browser path is not being pursued as a supported capability. Dropping the question is not evidence that the experimental wire format works.

**Why:** Keeping the vendor protocol and credentials behind the server preserves D-01, makes the existing checked tool path the only route to actions (D-02, D-22), and prevents an optional client adapter from becoming a second runtime or bypassing the application protocol. A second provider should replace one server adapter, not change the browser contract or tool authority.

**Where:** The production WebSocket and message protocol are `server/app/voice/route.py` and `web/src/otto/messages.ts`; the server session seam is `server/app/voice/bridge.py` (`LiveSession`, `connect_adk`, `_AdkLiveSession`), `server/app/voice/model.py`, and `server/app/voice/events.py`; checked tools remain in `tool_registry.py`, `policy.py`, `tools.py` and `sink.py`. The experimental direct path is `web/src/otto/gemini/transports.ts` and its tests.
## D-38 Telemetry is correlated by session and turn, and carries no user content

**Decision:**
- **Correlation.** Every server event carries a random per-conversation `session` id (not the ADK session id) and, inside a visitor turn, a per-turn `turn` id. A turn runs from the visitor's first transcript chunk or typed message to the model's `turn_complete` or a barge-in. Ordinary log lines written during a session carry both ids too.
- **What may be recorded.** Only identifiers, closed enums, counts and timings. `server/app/telemetry.py` enforces it with an allow-list of event names and of fields, each with a closed set, a fixed pattern or a bounded number. Anything else is dropped and counted. Transcripts, tool arguments, page context (D-17), memory, cards, URLs and exception messages are never recorded; an exception is recorded by its type name only. A tool name the registry does not hold is recorded as `unregistered`.
- **Traces.** One OpenTelemetry span per turn, never one per conversation, with each event as a span event and the session id as an attribute. The server depends on the OpenTelemetry API only (already pulled in by `google-adk`); with export off, every call is a no-op.
- **Metrics.** OpenTelemetry instruments named `otto.*`: open sessions, refusals, billed session time (D-04), turn duration, time to first audio, tool calls and their duration, and browser reports. Labels are closed enums only, never a session or turn id.
- **Export.** Off by default. `LOG_FORMAT=json` gives one JSON object per log line. `OTEL_ENABLED=true` exports Otto's spans and metrics over OTLP through private providers, never the global ones, so ADK's spans are never exported by Otto. A scope filter guards that a second time, and ADK's message-content capture (on by default in `google-adk` 2.13.0) is switched off. Collectors, dashboards (Prometheus, Grafana) and error trackers are the host's choice, outside the kit.
- **Browser reports.** The server sends `{"type":"turn","id"}` when a turn starts and puts `turn` on every `action`. While a conversation is open, the browser reports `action_verified`, `action_rejected`, `playback_started` and `playback_finished` for that turn. The server counts a report only for a current or recent turn of the same session, at most 500 per session, and ignores every other field.

**Why:** One conversation's work spans the browser, the server, the policy gate and the model, and was not correlated anywhere. Correlation must not become a new path for user content to leave the server (D-17, D-26). A whole conversation as one trace is the wrong shape, and per-session metric labels would make the number of series unbounded.

**Where:** `server/app/telemetry.py` (the allow-list, turns, spans, metrics, export), `server/app/config.py` (`log_format`, `otel_enabled`), `server/app/main.py`, `server/app/voice/route.py` (session lifecycle and the protocol docstring), `server/app/voice/bridge.py` (turns, first audio, actions, browser reports), `server/app/voice/tool_registry.py` and `policy.py` (proposed, decided, finished); `web/src/otto/turnTelemetry.ts` (core), `useVoiceAssistant.ts`, `messages.ts`, `web/src/lab/fakeServer.ts`. Tests: `server/tests/test_telemetry.py`, `web/src/otto/turnTelemetry.test.ts`, `web/e2e/lab.spec.ts`. README, "Observability".

## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-01 | Is the Gemini Live wire format in `web/src/otto/gemini/transports.ts` right, and is it the right boundary? D-33 resolves the supported production boundary as the server-owned provider adapter and Otto's `/live` protocol. The optional direct browser transport remains experimental and unsupported. Its endpoint/auth handshake, token acceptance, WebSocket frame encoding, and image/video limits have not been verified against a live endpoint, and no compatibility is claimed. The project is not pursuing this transport as a supported product capability; a future requirement needs a new scoped issue and credential-backed test plan. | none; revisit only with a new product-scoped proposal | project owner | dropped |