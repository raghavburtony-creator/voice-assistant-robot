# Otto Perception Gateway

Issue #51 introduced a provider-independent perception boundary for Otto's live sessions. Since D-45 it covers page context only: camera and screen sharing moved out of Otto, so the gateway no longer takes frames.

## Flow

```
page context (DOM snapshot from the host page)
            |
            v
    PerceptionGateway
    - validation
    - normalization
    - transient in-memory latest observation
            |
            +----> get_screen_context / page_context (metadata)
```

The gateway is not an agent and does not make decisions. The ADK orchestrator remains the only decision authority.

## Privacy boundary

Observations are kept in memory only and are never written to disk by this gateway. Otto takes no screenshots or camera frames (D-45).

## Supported sources

- `browser` — page context published by the host application
- `document` / `image` — reserved provider-independent observation types for later document/image adapters

`camera` and `screen` are rejected.

Adding a provider must not add another router or agent. Providers produce observations; Otto decides what to do with them.
