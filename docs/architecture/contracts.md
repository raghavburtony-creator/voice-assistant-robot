> **Section:** A5 · **Scope:** Messages crossing browser/server boundaries, tool outcomes and evidence-bearing result semantics.
> **Responsibilities and boundaries:** Contracts are shared by the route docstring, browser message schema, registry metadata and tests. Neither model output nor a diagram defines the wire contract.
> **Relationships and contracts:** JSON control messages and binary audio frames have explicit shapes; tool results distinguish validated output, permission outcomes and failure/verification state.
> **Status:** Protocol definitions and test files are present; current verification is not claimed.
> **Decisions:** D-02, D-03, D-18, D-22, D-23; Q-08.
> **Implementation:** server/app/voice/route.py; tool_registry.py; research.py; web/src/otto/messages.ts; web/src/otto/gemini/channels.ts.
> **Tests:** server/tests/test_voice.py; test_integration_chain.py; test_research.py; web message-schema tests.
> **Related:** A4, A6, A7; contracts-and-protocol and tools-and-permissions decisions; UML 04–05; map/objects/voice-client/message-schema.md and session-wire/wire-protocol.md.
# A5 Protocol and result contracts

### Structured tool results (OBS-01)

Every registered tool returns the same envelope. The envelope separates what the tool returned from what the system knows about its execution and any resulting effect:

| Field | Meaning |
|---|---|
| `status` | Tool invocation outcome: `success`, `error`, or `pending` (a high-risk call waiting for the visitor; the tool has not run). It does not claim that an external side effect was verified. |
| `data` | The tool's original structured result. |
| `evidence` | Explicit evidence supplied by the tool, such as an observed state or returned artifact. Empty when none was produced; never inferred from a model statement. |
| `provenance` | Source attribution. Defaults to the registered tool name and execution source; a tool may provide more specific provenance. |
| `verification` | Whether verification is required and its state: `not_required`, `pending`, `passed`, `failed` or `not_run`. |
| `error` | A safe, structured error code/message, or null. Internal exception details and untrusted arguments are not echoed. |
| `timestamps` | UTC start and completion timestamps for the tool invocation. |
| `side_effects` | Declared categories of effects the tool may request or produce. These are metadata, not proof that an effect occurred. |

**Interpretation rules:** execution success and verification success are independent. A tool can return `status: success` with `verification.status: pending` when it has only queued an action or requested visitor approval. A failed verification remains visible as `verification.status: failed`; it must not be rewritten as an execution error or announced as a verified success. If execution fails before verification, the verification state is `not_run`. Evidence and provenance are included only when supplied by the tool; an empty evidence list means no evidence was returned, not that an action was verified.

The gateway validates model arguments before calling the existing tool function, catches unexpected execution failures without exposing exception details, and wraps the result. It does not grant permissions, execute browser actions itself, or replace the browser checks in D-02, D-22 and D-25.

### Cross-cutting result and failure contract

Service boundaries should return structured outcomes rather than ambiguous strings or exceptions used as control flow. At minimum, callers need to distinguish:
- successful data from a rejected/failed operation;
- validation failure from permission denial;
- visitor confirmation required from authorization granted;
- execution completion from independently verified completion;
- retrieved evidence and its provenance from generated explanation;
- cancellation, timeout and retryable failure from terminal failure.

The richer evidence/provenance contract in #57 may extend the basic registry result envelope, but must not erase the original tool result or imply verification that did not occur. Failure to verify a side effect is not success.

## Wire contract locations

- Server-side message and audio contract: `server/app/voice/route.py` docstring.
- Browser validation and host action conversion: `web/src/otto/messages.ts` and `toAssistantAction`.
- Tool input/output schemas and validation: `server/app/voice/tool_registry.py`.
- Shared protocol fakes and conformance tests: `web/src/lab/fakeServer.ts`, `server/tests/test_voice.py` and related browser tests.

## Traceability rule

When a message type or field changes, update the server contract, browser schema, bridge handler, fake server and tests as one contract change. Route to implementation impact through [map/effects/CONTEXT.md](../../map/effects/CONTEXT.md#wire-schema-messages-between-browser-and-server).
