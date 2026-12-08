# UML-07 — memory proposal and consent lifecycle

**Question:** When is a memory item merely a proposal, when does it become a stored record, and how does the visitor withdraw or forget it? This view focuses on the visitor-confirmed memory lifecycle.

**Authority:** [A7 memory and privacy](../architecture/memory-and-privacy.md), [A5 message contracts](../architecture/contracts.md). Decisions: D-17, D-22, D-26, D-34. Diagrams are explanatory views of the accepted Otto design. The decisions and architecture fragments named below are authoritative; diagrams never define new runtime behaviour. Dashed arrows are reserved for proposed or planned relationships. Update a diagram in the same change as the source fragment it illustrates, and keep Mermaid syntax valid.

```mermaid
stateDiagram-v2
  [*] --> unavailable
  unavailable --> disabled: owner/store unavailable
  disabled --> enabled: visitor opts in
  enabled --> proposal_staged: Otto stages bounded proposal
  proposal_staged --> stored: visitor accepts; request consumed once
  proposal_staged --> discarded: visitor rejects
  proposal_staged --> expired: proposal TTL ends
  proposal_staged --> failed: validation or storage failure
  stored --> enabled: continue using memory
  enabled --> forgotten_one: visitor forgets one item
  forgotten_one --> enabled
  enabled --> forgetting_all: visitor confirms Forget all
  forgetting_all --> disabled: delete owner records and disable
  enabled --> disabled: visitor switches memory off
  discarded --> enabled
  expired --> enabled
  failed --> enabled
  disabled --> [*]
```

The diagram is conceptual: the precise message shapes and result statuses are in `server/app/voice/route.py` and `web/src/otto/messages.ts`; the one-use proposal functions are in `server/app/voice/memory_consent.py`. Memory opt-in and continuity consent are separate decisions and controls.