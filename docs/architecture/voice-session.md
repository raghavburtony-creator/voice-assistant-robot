> **Section:** A4 · **Scope:** The production browser/server voice connection, model session and provider adapter seam.
> **Responsibilities and boundaries:** The browser uses the app-owned WebSocket protocol. The server owns the API key, Gemini Live model connection, ADK bridge and session lifecycle. The optional direct Gemini package transport is separate and experimental.
> **Relationships and contracts:** The route docstring defines inbound/outbound message shapes; PCM audio is binary and control/context are JSON. Output ordering and interruption are handled by the server writer.
> **Status:** Production path is implemented in source. CTX-01 adds pinned ADK compression/resumption and visitor-approved ID-only task/decision handoff. The optional `otto-mascot/gemini` bridge is proxy-only. The former direct browser-to-Gemini transport and raw SDK-message path were removed by D-40; no compatibility claim was made for them.
> **Decisions:** D-01, D-04, D-05, D-08, D-09, D-33, D-35, D-37, D-40; Q-01 (dropped).
> **Implementation:** server/app/voice/route.py; bridge.py; session/; context_steward.py; handoff.py; model.py; events.py; output.py; web/src/otto/messages.ts; web/src/otto/useVoiceAssistant.ts; web/src/otto/session/; web/src/otto/VoiceAssistant.tsx; web/src/otto/gemini/transports.ts.
> **Tests:** server/tests/test_voice.py; test_voice_split.py; test_context_steward.py; web message and lab fake-server tests.
> **Related:** A2, A3, A5, A6; voice-and-sessions and contracts-and-protocol decisions; UML 02–04.
# A4 Voice session and provider boundary

## Voice provider boundary (D-33, D-40)

The first-party application uses Otto's `/api/v1/voice/live` WebSocket. The browser protocol is app-owned; the server owns the Gemini API key, ADK Live session, provider event translation and tool execution. This is the production path shown above.

The optional `otto-mascot/gemini` subpath now accepts only the host backend's Otto-protocol WebSocket (`type: 'proxy'`). The former direct `type: 'live'` transport, Gemini SDK message parser and transport-less `feed()` path were removed by D-40. The former endpoint/auth handshake was never checked against a live endpoint, so no compatibility claim was made. The backend remains responsible for Gemini credentials, SDK messages, provider session management and the checked tool path.

The intended replacement seam is the server's `LiveSession` adapter (`connect_adk` / `_AdkLiveSession` and `model.py`) producing app-owned `VoiceEvent` values for `Bridge` and `output.py`. **Current limitation:** `LiveSession.events()` still yields raw ADK event objects and `Bridge` translates them. That event-model leak must move inside the adapter before a second provider is added. The `ToolRegistry`, policy engine, checked tools and sink remain shared and provider-independent (D-02, D-19, D-22). Q-01 is dropped because the project is not pursuing a direct-browser provider path; D-40 removes the former package implementation. This does not remove the typed-event prerequisite for any future second server-side provider.

In the web kit, **core** files hold the rules and **shell** files hold the adapters and React (D-13, enforced by `layers.test.ts`). The server has the same split (adapters `route.py` and `bridge.py`, checked actions in `tools.py`, app settings in `app_config.py`), but no test enforces it there (Q-05).

## Current wire/session facts

The production connection is `/api/v1/voice/live`, mounted under the server voice router. The browser sends 16 kHz mono PCM16 microphone data as binary frames, along with JSON control messages. The server returns 24 kHz mono PCM16 speech as binary frames and JSON event messages. The route docstring is the detailed protocol source; this fragment does not duplicate that schema.

The session is bounded by `MAX_SESSION_SECONDS` and `MAX_SESSIONS` (D-04); context compression and provider resumption do not extend that cap. For the pinned Gemini 3.8 Live model, ADK `RunConfig` enables session resumption and sliding-window compression at 104,858 prompt tokens (80% of the 131,072-token input window), targeting 65,536 tokens. The steward observes final per-turn usage only and reports once at 80% and 95%; missing usage is unknown, never estimated or stored. The server checks configured origins and refuses untrusted origins (D-09). The API key remains server-only (D-01). The browser and model loops remain separate from the output queue so speech, interruptions and messages preserve their own handling (D-05).

## Known seam and deferred verification

The existing architecture records a current adapter limitation: `LiveSession.events()` still yields raw ADK event objects and the bridge translates them. The provider adapter is therefore not yet a fully provider-neutral typed-event boundary. Q-01 is dropped because the former optional direct package adapter was retired under D-40 rather than live-verified. Its endpoint/authentication and wire compatibility remain unknown; no compatibility is claimed. Any future second server-side provider still needs the typed-event adapter boundary and the existing checked tool path.

## Traceability

- Protocol source: [server/app/voice/route.py](../../server/app/voice/route.py) docstring.
- Server bridge: [server/app/voice/bridge.py](../../server/app/voice/bridge.py).
- Browser schema: [web/src/otto/messages.ts](../../web/src/otto/messages.ts).
- See the [risk register](risks.md) and [Q-01](../decisions/voice-and-sessions.md).

## How it works

```
Browser                                    Server                               Gemini Live
mic -> 16 kHz PCM ---- WebSocket ------->  Bridge -> ADK LiveRequestQueue ---->  model
speaker <- 24 kHz PCM <- WebSocket ------  Bridge <- ADK events <-------------   speech, transcripts, tool calls
onAction(action) <---- {"type":"action"}   tools.py -> sink (checked actions)
useAssistantContext -> {"type":"context"}  session state "screens" -> get_screen_context
sendFrame (a share) -> {"type":"frame"}    checked (JPEG, 256 KB, 1/s) -> LiveRequestQueue ->  model (D-21)
```

- The API key never reaches the browser. Sessions are limited in length (`MAX_SESSION_SECONDS`) and number (`MAX_SESSIONS`), because live audio is billed per minute. For a public server, `MAX_TURNS_PER_SESSION` (40), `MAX_SESSIONS_PER_IP` (2 at once) and `MAX_SESSIONS_PER_IP_PER_HOUR` (12) add per-visitor caps (0 turns any of them off); `TRUST_PROXY_HEADERS` makes the right-most `X-Forwarded-For` address (the one your proxy added) the client, only behind one proxy you trust. The counters are in memory, for one process.
- Production voice and the optional `otto-mascot/gemini` bridge use Otto's own `/live` WebSocket and server-owned Gemini adapter. The package bridge is proxy-only: it has no browser-to-Gemini transport, ephemeral-token path or provider message parser (D-40).
- Every action is checked twice: by the tool on the server, and by `toAssistantAction` in the browser. Most can be undone from the panel.
- One context update is at most 16 KB (UTF-8, compact JSON; `MAX_CONTEXT_BYTES` in `server/app/voice/session/limits.py` and `contextBudget.ts`, kept equal by a test). The server refuses a bigger one and clears that key, so the model never keeps reading an old value (D-23).
- Only tool calls make anything happen. Nothing Otto says is turned into an action. Some things only the visitor can do, and no tool does them: answering the mic consent, turning on "Hey Otto", starting a camera or screen share, and pressing a card's follow-up. The visitor's Stop, Not now and undo win over the model (D-22).
- The robot is only a picture. It is hidden from screen readers; the panel shows everything Otto says as text.
- Otto's mouth follows its real voice: five bars from five speech bands (`web/src/otto/mouth.ts`): the centre bar is vowel pitch (85-300 Hz), the inner pair the formants (300 Hz-2 kHz), the outer pair consonants and sibilants (2-4 kHz). A noise gate shuts the mouth in pauses, and bars rise in ~25 ms and fall in ~140 ms. The live voice, an audio file in the lab and the lab's fake voice all go through the same `MouthAnalyzer`. With reduced motion the mouth still moves; only body motion stops. The speech bubble shows the transcript as far as the audio has actually played, read from the speech player's own clock. It is held to at most 24 characters a second, so a transcript that arrives ahead of its audio does not run ahead. Without a clock, as in the lab's fake voice, it types at `SPEAK_CPS`.
- Barge-in: cut Otto off and he stops at once. Queued audio is stopped and disconnected, and the rest of his turn still arriving from the server is dropped. The mouth closes, whatever gesture was playing stops, and he nods (`GESTURE_SETTINGS.onInterrupt`, with its chirp) as he goes back to listening. Four things can cut him off:
  - the server hearing the visitor;
  - the panel's Stop talking;
  - typing a message (an interruption like speaking over him: what he was saying is void at once, not when the server answers);
  - pressing Talk;
  - with an open mic, a voice clearly louder than his echo and than the room.

  While Otto is audible the microphone sends nothing, because browsers do not cancel his echo reliably. So the page itself listens for that louder voice (`BARGE_IN` in `otto.config.ts`), then sends what it held back, so the first words are not lost. The voice must stay above both the fixed `level` and `floorRatio` times the room's noise floor (learned while Otto is silent, never from his echo) for `holdMs`; a fan therefore never cuts him off, and a noise shorter than `holdMs` is rejected and reported. Until `calibrationMs` of his silence has taught the page the room (right after the microphone opens), a voice cannot cut him off by volume, so a loud room cannot do it either; Stop talking and Talk always work. `BARGE_IN.level` needs tuning on real speakers and microphones.
- Listening and speaking are separate paths on the server (`server/app/voice/`). The input service reads the browser (audio, text, context) and feeds the model; it never waits on Otto's speech. `events.py` turns each model event into a typed one (transcript, speech, interrupted, turn complete, action), and `output.py` delivers them through one queue and one writer, in the order the model made them. An interruption is an event: it drops the speech still queued (the page already stopped what it was playing) and keeps every message, so an action the model took still arrives. A browser that stops reading cannot stall the model or the visitor's input: its queued speech is capped (`MAX_QUEUED_AUDIO_BYTES`, oldest first), messages are not dropped.
- **Check the microphone first (#145).** The recorder asks for mono audio with echo cancellation, noise suppression and auto gain (`MIC_REQUEST` in `micDiagnostic.ts`, core), but a browser may ignore one of them without an error. The lab's "Microphone check" asks the same way and reports, per constraint, whether the track says it was applied (`on, as asked`, `NOT applied`, `not reported`, `not supported`), plus the channel count, sample rate and the input level over three seconds (average, peak, quietest frame; "No signal" for a muted or wrong device). Settings and levels only: no audio is kept or sent. Run it in a real browser before changing any `VAD` or `BARGE_IN` number.
- The open microphone is gated (`speechGate.ts`, core). The page follows the room's noise floor (it falls fast, rises slowly, and is capped), starts a turn when the level stays above `enterRatio` times the floor for `speechOnsetMs`, holds it down to `exitRatio` times the floor (hysteresis), and ends it after `silenceTimeoutMs` below that. Only a validated turn is sent to the server (with the last 600 ms before it, so the first word is whole), and `mic_off` follows its end; between turns a fan is dropped on the page, not streamed and billed. Text and the microphone are separate inputs of one conversation: typing neither stops the microphone nor starts a new session, and a refused or stopped microphone leaves text working. Push-to-talk is not gated: pressing Talk is the visitor's own gate. The page's `micFramePolicy.ts` (core) makes the rule explicit: Talk must be held, and while Otto is audible frames stay in the barge-in buffer until `BARGE_IN` confirms sustained speech; they are never forwarded over his audio. Tune with `VAD` in `otto.config.ts`.
- Autoplay: the speech player is made inside the Start click. Made any other way ("Hey Otto"), it may start suspended. Its chunks are then queued, not dropped, and play once the visitor's next click, tap or key (Alt+O too) resumes it.
- "Hey Otto" uses the browser's speech recognition. In Chrome and Edge that sends microphone sound to the browser maker while it listens. It is off until the visitor turns it on, and a banner shows whenever it is listening.

## Observability

Every conversation gets a random `session` id and every visitor turn a `turn` id. Each event the server records carries both (D-38): `session.open`, `turn.start`, `tool.proposed`, `policy.decided`, `tool.finished`, `action.sent`, `turn.first_audio`, `turn.end`, `session.close`, and the browser's own reports for the same turn (`client.action_verified` or `client.action_rejected`, `client.playback_started`, `client.playback_finished`). With `LOG_FORMAT=json` one conversation looks like this:

```json
{"event":"session.open","session":"8f21c3a90b4e7d12","language":"en","detail":"short"}
{"event":"turn.start","session":"8f21c3a90b4e7d12","turn":"5c0e…","input":"voice"}
{"event":"tool.proposed","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to"}
{"event":"policy.decided","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to","decision":"allow","risk":"low","request":"…"}
{"event":"tool.finished","session":"8f21c3a90b4e7d12","turn":"5c0e…","tool":"navigate_to","decision":"allow","status":"returned","duration_ms":3.1}
{"event":"action.sent","session":"8f21c3a90b4e7d12","turn":"5c0e…","action":"navigate"}
{"event":"client.action_verified","session":"8f21c3a90b4e7d12","turn":"5c0e…","action":"navigate"}
{"event":"turn.first_audio","session":"8f21c3a90b4e7d12","turn":"5c0e…","latency_ms":840.2}
{"event":"turn.end","session":"8f21c3a90b4e7d12","turn":"5c0e…","outcome":"complete","duration_ms":2310.5}
{"event":"client.playback_finished","session":"8f21c3a90b4e7d12","turn":"5c0e…"}
```

**What is never recorded.** Transcripts, tool arguments, page context, memory, cards, URLs and exception messages. This is enforced, not a convention: `server/app/telemetry.py` holds an allow-list of event names and of fields, each with a closed set, a fixed pattern or a bounded number, and drops anything else. A tool name the model invents is recorded as `unregistered`.

**Traces and metrics.** One OpenTelemetry span per turn (not per conversation), and `otto.*` metrics: open sessions, refusals by reason, billed session time, turn duration, time to first audio, tool calls and duration, and browser reports. Metric labels are closed enums only, never a session or turn id, so the number of series stays bounded. Export is off by default. To send them to a collector:

```bash
.venv/bin/pip install opentelemetry-exporter-otlp-proto-http
OTEL_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 .venv/bin/uvicorn app.main:app
```

Otto exports only its own spans, through providers of its own. ADK's spans can hold prompts and tool arguments, so they are never exported, and ADK's content capture is switched off as well. Prometheus, Grafana or an error tracker sit behind the collector and are your choice. If you add an error tracker, send it exception types, not messages, and tell visitors it exists.
