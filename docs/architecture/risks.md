> **Section:** A12 · **Scope:** Unresolved implementation evidence and cross-document gaps; no question is resolved here.
> **Responsibilities and boundaries:** Records known uncertainty and points to the decision topic that owns resolution; it does not change question status or supersede decisions.
> **Relationships and contracts:** The decision log owns Q-IDs and status. This is a task-facing summary only.
> **Status:** Q-01 and Q-05 are Dropped. This migration creates no new Q status.
> **Decisions:** Q-01 (dropped); Q-05 (dropped).
> **Implementation:** server/app/voice/bridge.py; model.py; web/src/otto/gemini/transports.ts; server/tests/test_voice.py.
> **Tests:** No credential-backed Live smoke test is planned (Q-01 dropped); mocked tests do not establish live provider connectivity.
> **Related:** A4, A9, A10; voice-and-sessions topic; UML 04; map/objects/session-wire/.
# A12 Risks and evidence gaps

| Risk / gap | Current evidence | Disposition |
|---|---|---|
| The optional direct browser Gemini Live transport's endpoint/auth handshake, token acceptance and frame encoding are unverified | Q-01 is dropped, not answered: no live test was run and no compatibility is claimed; mocked voice tests do not establish live provider connectivity | Keep the direct transport Experimental and unsupported; reconsider only through a new product-scoped issue |
| Raw ADK event objects still cross the adapter seam into Bridge for translation | Existing architecture records this as a current limitation under D-33 | Keep the seam visible; do not claim provider-neutral events until implementation and tests change |
| Optional direct-to-Gemini package transport does not implement the production checked tool-response path | Existing architecture records this limitation; D-33 selects the server-owned production path | Do not promote it or bypass server policy |
| Server core/shell split was investigated but not adopted | Q-05 is Dropped | Do not add a layer test or claim a pure split without a new decision |
| Future durable background tasks and approval/re-delivery are specified separately from current in-session TaskEngine | D-35 and the roadmap identify this as a separately consented persistence contract | Mark Planned/Not implemented until implementation is present and tested |

## How to handle a conflict

Do not resolve a material conflict by silently choosing one document or a source-code comment. Add an open question in the relevant decision topic file and index it. An accepted resolution gets a new D-ID; update the affected architecture fragment, diagrams and routing table in the same change. Never change old identifiers or historical question statuses.
