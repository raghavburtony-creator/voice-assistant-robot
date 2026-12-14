> **Section:** A12 · **Scope:** Unresolved implementation evidence and cross-document gaps; no question is resolved here.
> **Responsibilities and boundaries:** Records known uncertainty and points to the decision topic that owns resolution; it does not change question status or supersede decisions.
> **Relationships and contracts:** The decision log owns Q-IDs and status. This is a task-facing summary only.
> **Status:** Q-01 and Q-05 are Dropped. D-40 retires the direct browser transport without claiming it was verified. This migration creates no new Q status.
> **Decisions:** Q-01 (dropped); Q-05 (dropped).
> **Implementation:** server/app/voice/bridge.py; model.py; web/src/otto/gemini/transports.ts; server/tests/test_voice.py.
> **Tests:** No credential-backed Live smoke test was run for the former browser transport; it was removed under D-40 rather than promoted. Mocked tests do not establish live provider connectivity.
> **Related:** A4, A9, A10; voice-and-sessions topic; UML 04.
# A12 Risks and evidence gaps

| Risk / gap | Current evidence | Disposition |
|---|---|---|
| The former direct browser Gemini Live transport's endpoint/auth handshake, token acceptance and frame encoding were never verified | D-40 removes the browser transport and SDK-message parser rather than claiming compatibility; Q-01 remains dropped, not answered by a test | No direct browser transport is shipped. Reconsider only through a new product-scoped issue and credential-backed validation |
| Raw ADK event objects still cross the adapter seam into Bridge for translation | Existing architecture records this as a current limitation under D-33 | Keep the seam visible; do not claim provider-neutral events until implementation and tests change |
| The former direct-to-Gemini package transport did not implement the production checked tool-response path | D-40 removes it; the current package bridge uses the server-owned proxy boundary | Keep provider traffic and tool execution behind the server's checked policy path |
| Server core/shell split was investigated but not adopted | Q-05 is Dropped | Do not add a layer test or claim a pure split without a new decision |
| Future durable background tasks and approval/re-delivery are specified separately from current in-session TaskEngine | D-35 and the roadmap identify this as a separately consented persistence contract | Mark Planned/Not implemented until implementation is present and tested |

## How to handle a conflict

Do not resolve a material conflict by silently choosing one document or a source-code comment. Add an open question in the relevant decision topic file and index it. An accepted resolution gets a new D-ID; update the affected architecture fragment, diagrams and routing table in the same change. Never change old identifiers or historical question statuses.
