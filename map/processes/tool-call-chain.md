---
type: process
status: verified
verified: 2026-12-08
commit: 8bb3488
description: Model tool call to checked arguments, policy, tool and result envelope (D-22)
consumes: [../objects/tools-policy/tool-implementations.md, ../objects/tools-policy/tool-registry.md, ../objects/tools-policy/policy-gate.md, ../objects/tools-policy/action-sink.md]
produces: [../objects/tools-policy/action-sink.md]
---

# Tool call chain

A tool the model calls runs only through the registry gateway: arguments are checked, policy decides, the tool runs, and its browser action waits on the sink.

## Input → Movement → Output

Input: a model tool call. Movement: the gateway validates the arguments, the policy engine allows or denies from reviewed metadata and session state, the checked tool function runs and queues any browser action. Output: a structured result envelope for the model, an audit record in session state, and (when the tool sends one) an action on the sink.

## Why this shape

The model proposes and the server decides (D-22). A tool is never handed to ADK as a bare function: ADK only ever sees the wrapped gateway, so there is no path to a tool that skips argument checks or the policy gate. Tool functions still check their own inputs, because the gateway is not the only line.

## Steps

1. `connect_adk` builds the registry from `TOOL_FUNCTIONS` and gives ADK only `registry.adk_tools()`: [`server/app/voice/bridge.py:208`](../../server/app/voice/bridge.py), [`server/app/voice/bridge.py:221`](../../server/app/voice/bridge.py), [`server/app/voice/tools.py:483`](../../server/app/voice/tools.py). Each function is wrapped by `_gateway`: [`server/app/voice/tool_registry.py:457`](../../server/app/voice/tool_registry.py).
2. The registry refuses to build if a function has no metadata or the reverse: [`server/app/voice/tool_registry.py:100`](../../server/app/voice/tool_registry.py). Metadata (risk, required permission, timeout, side effects) is reviewed code, not model text: [`server/app/voice/tool_registry.py:52`](../../server/app/voice/tool_registry.py).
3. When the model calls a tool the gateway wrapper runs first. `prepare` binds the call and validates each argument against its type: [`server/app/voice/tool_registry.py:305`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:313`](../../server/app/voice/tool_registry.py). A mismatch is denied as `invalid_arguments` and audited: [`server/app/voice/tool_registry.py:320`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:324`](../../server/app/voice/tool_registry.py).
4. [Policy gate](../objects/tools-policy/policy-gate.md) evaluates the call: unknown risk is denied, the permission is resolved against session state, and a high-risk tool is denied unless it goes through host approval: [`server/app/voice/tool_registry.py:329`](../../server/app/voice/tool_registry.py), [`server/app/voice/policy.py:188`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:193`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:198`](../../server/app/voice/policy.py).
5. Permissions are checked from session state: `voice_session`, `memory_opt_in` (`memory_enabled`), `active_capture`, `active_camera_share`, `extension:<id>`; anything else is denied: [`server/app/voice/policy.py:103`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:107`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:112`](../../server/app/voice/policy.py), [`server/app/voice/policy.py:121`](../../server/app/voice/policy.py).
6. A `deny` becomes an error envelope `permission_denied` plus an audit record, and the tool never runs: [`server/app/voice/tool_registry.py:330`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:334`](../../server/app/voice/tool_registry.py). The audit keeps the last 50 records without arguments: [`server/app/voice/policy.py:15`](../../server/app/voice/policy.py).
7. An allowed call is recorded in state as the active decision, then the tool function runs (async tools under their metadata timeout): [`server/app/voice/tool_registry.py:340`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:411`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:439`](../../server/app/voice/tool_registry.py).
8. The tool re-checks what the page reported and then queues its action with `_send`. Example, `navigate_to`: the page id must be a known page or a destination the page reported, else an error comes back and nothing is queued: [`server/app/voice/tools.py:61`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:64`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:78`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:57`](../../server/app/voice/tools.py).
9. `ActionSink.put` queues for that session (at most 16) and returns False, never raising, if the session is closed or full: [`server/app/voice/sink.py:26`](../../server/app/voice/sink.py), [`server/app/voice/sink.py:12`](../../server/app/voice/sink.py), [`server/app/voice/sink.py:33`](../../server/app/voice/sink.py).
10. `finish` wraps the tool's dict in the stable envelope: `error` status when the result has `ok: False`, `accepted: False` or an `error` key, the policy decision, verification state and timestamps; a decision of `confirmation_required` is audited as `awaiting_confirmation`: [`server/app/voice/tool_registry.py:360`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:362`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:382`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:385`](../../server/app/voice/tool_registry.py).
11. The envelope is the function's return value, which ADK sends back to the model (ADK internals; not in this repo). The queued action leaves by the bridge draining the sink after each model event: [`server/app/voice/bridge.py:886`](../../server/app/voice/bridge.py); see [action-to-page](action-to-page.md).

## Stops

- Bad arguments, a denied permission, a tool exception or an async timeout each return an error envelope; the tool's own error text reaches the model only for tools marked `model_visible_errors`: [`server/app/voice/tool_registry.py:314`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:418`](../../server/app/voice/tool_registry.py), [`server/app/voice/tool_registry.py:390`](../../server/app/voice/tool_registry.py).
- A tool exception logs only the tool name and exception class: [`server/app/voice/tool_registry.py:352`](../../server/app/voice/tool_registry.py).
- A cancelled async call is audited `cancelled` and re-raised: [`server/app/voice/tool_registry.py:415`](../../server/app/voice/tool_registry.py).
- The model gets only the wrapped tool's result envelope. Nothing comes back from the browser: the sink holds only what goes out, and a tool that queued an action reports only that it was queued.

## If you change this

- **Hits:** [Tool registry](../objects/tools-policy/tool-registry.md); [Policy gate](../objects/tools-policy/policy-gate.md); [Tool implementations](../objects/tools-policy/tool-implementations.md); [Action sink](../objects/tools-policy/action-sink.md); [Extension packages](../objects/tools-policy/extension-packages.md) (their tools use the same gateway)
- **Does not hit:** [Message schema](../objects/voice-client/message-schema.md) (the browser's own second check comes after the sink, see action-to-page)

## Surfaces

| Surface | Role |
|---|---|
| `tool_registry.py` `_gateway` | validation, policy call, envelope |
| `policy.py` | decision and audit |
| `tools.py` | the checked tool functions |
| `sink.py` | where actions wait |

## See

- Objects: [Tool registry](../objects/tools-policy/tool-registry.md), [Policy gate](../objects/tools-policy/policy-gate.md), [Tool implementations](../objects/tools-policy/tool-implementations.md), [Action sink](../objects/tools-policy/action-sink.md); next: [action-to-page](action-to-page.md)
- Source: [`server/app/voice/tool_registry.py`](../../server/app/voice/tool_registry.py), [`server/app/voice/policy.py`](../../server/app/voice/policy.py), [`server/app/voice/tools.py`](../../server/app/voice/tools.py)
