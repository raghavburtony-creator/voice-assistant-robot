# Effects: what to open before a change

"If you are changing X, open these cards." One hop out from each card's own Hits; it never copies a waterfall. If this page and a card disagree, fix the card. Code and `docs/` win over both.

Each entry: **Open** (what moves), **Read** (the process that runs it), **Not** (the wrong neighbour people open by habit).

## Wire schema (messages between browser and server)

**Change:** add, rename or reshape a message type or a field, in either direction.

- **Open:** [Wire protocol](../objects/session-wire/wire-protocol.md) (docstring in `route.py` is the contract), [Message schema](../objects/voice-client/message-schema.md) (the browser's check of every server message, D-02), [ADK bridge](../objects/session-wire/adk-bridge.md) (reads client messages in `browser_to_model`), [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md) (sends and parses), [Voice route](../objects/session-wire/voice-route.md) if it is the `start` handshake, [Lab](../objects/packages-host/lab.md) (`web/src/lab/fakeServer.ts` speaks the same protocol).
- **Parity rule:** `route.py` docstring, `messages.ts` and the server handler move in the same change; the fake server and its test follow.
- **Read:** [Voice turn](../processes/voice-turn.md), [Session start](../processes/session-start.md).
- **Not:** [Tool registry](../objects/tools-policy/tool-registry.md) (a new tool changes an `action` payload, not the type list, unless it adds a type); [Policy gate](../objects/tools-policy/policy-gate.md).

## Tool registry and policy

**Change:** add, remove or edit a tool; change its risk, permissions or what its error shows the model.

- **Open:** [Tool implementations](../objects/tools-policy/tool-implementations.md) (the function and `TOOL_FUNCTIONS`), [Tool registry](../objects/tools-policy/tool-registry.md) (metadata, schema, validation, envelope), [Policy gate](../objects/tools-policy/policy-gate.md) (risk and permission decision), [Extension packages](../objects/tools-policy/extension-packages.md) for an extension tool, [Action sink](../objects/tools-policy/action-sink.md) if the tool queues a page action, [App config and parity](../objects/tools-policy/app-config-parity.md) if it names a page or command.
- **Read:** [Tool call chain](../processes/tool-call-chain.md); for a page action also [Action to page](../processes/action-to-page.md).
- **Also:** `server/tests/test_voice.py`; a tool that reaches the page needs the browser side in [Message schema](../objects/voice-client/message-schema.md).
- **Not:** [Voice route](../objects/session-wire/voice-route.md) (tool permissions are not decided there); [Message schema](../objects/voice-client/message-schema.md) for a tool with no action.

## Pages and commands (config parity)

**Change:** add a page or command, or edit `system_instruction`.

- **Open:** [App config and parity](../objects/tools-policy/app-config-parity.md) (server list must match `web/src/otto.config.ts`, D-03), [Tool implementations](../objects/tools-policy/tool-implementations.md) (`PageId`, `Command`), [Message schema](../objects/voice-client/message-schema.md) (command names are checked there), [Runtime page context](../objects/tools-policy/runtime-page-context.md) (static pages versus runtime ids), [Demo host app](../objects/packages-host/demo-app.md).
- **Not:** [Server app and settings](../objects/session-wire/server-app.md).

## Memory (kinds, retention, recall, consent)

**Change:** a memory kind, a retention number, recall or search, or what the model may propose.

- **Open:** [Memory service](../objects/memory-privacy/memory-service.md) (store, FTS5, never-relearn hashes), [Memory consent](../objects/memory-privacy/memory-consent.md) (proposals staged in session state), [Memory runtime instance](../objects/memory-privacy/memory-runtime.md) (the one shared instance), [Privacy policy](../objects/memory-privacy/privacy-policy.md) (its table states the numbers; a test pins it), [Tool implementations](../objects/tools-policy/tool-implementations.md) (the memory tools), [ADK bridge](../objects/session-wire/adk-bridge.md) (consent and panel handlers).
- **Read:** [Memory proposal](../processes/memory-proposal.md).
- **Not:** [Continuity store](../objects/memory-privacy/continuity-store.md) (a separate database), [Forget identity](../objects/memory-privacy/forget-identity.md) (panel Forget is a visitor action, not a proposal).

## Memory freeze: prompt fixed at connect, session ends on switch-off or Forget all

**Change:** when memory enters the prompt, the Use-memory switch, or what happens to a live session when memory is withdrawn.

- **Rule to keep:** the prompt is built once when the live connection opens, so removing memory means ending the session. The Bridge ends the session on switch-off and on Forget all; a stored context shows in the next session; recall tools read the store directly.
- **Open:** [ADK bridge](../objects/session-wire/adk-bridge.md) (`memory_settings` and `memory_forget` handlers; consent re-checks at confirm time), [Memory panel](../objects/memory-privacy/memory-panel.md) (the switch and the Forget buttons), [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md), [Message schema](../objects/voice-client/message-schema.md) (`memory_state`, `memory_items`, `memory_manage_result`), [Continuity and owner cookie](../objects/memory-privacy/continuity.md) (the opt-in flags read at connect), [Lab](../objects/packages-host/lab.md) (`fakeServer.ts`).
- **Read:** [Forget visitor](../processes/forget-visitor.md), [Memory proposal](../processes/memory-proposal.md), [Session start](../processes/session-start.md).
- **Not:** [Memory consent](../objects/memory-privacy/memory-consent.md) for the panel's own Forget (no proposal); [Tool registry](../objects/tools-policy/tool-registry.md).

## What Forget all deletes

**Change:** what Forget all removes, or who may trigger it.

- **Open:** [Forget identity](../objects/memory-privacy/forget-identity.md) (memory records and never-relearn hashes go; metadata audit rows stay; continuity is disabled, not only deleted), [Memory service](../objects/memory-privacy/memory-service.md), [Continuity store](../objects/memory-privacy/continuity-store.md), [Privacy policy](../objects/memory-privacy/privacy-policy.md) (states what survives), [Memory panel](../objects/memory-privacy/memory-panel.md), [ADK bridge](../objects/session-wire/adk-bridge.md) (`forget_panel_memory` is the only caller; it ends the session).
- **Read:** [Forget visitor](../processes/forget-visitor.md).
- **Not:** [Tool registry](../objects/tools-policy/tool-registry.md) (no tool can call it); [Memory consent](../objects/memory-privacy/memory-consent.md).

## Owner cookie and continuity

**Change:** the identity headers, the signed anonymous owner cookie, the opt-in flags, or the saved guided-task record.

- **Open:** [Continuity and owner cookie](../objects/memory-privacy/continuity.md) (identity, signing, flags), [Voice route](../objects/session-wire/voice-route.md) (`POST`/`DELETE /owner` and the proxy-header trust), [Continuity store](../objects/memory-privacy/continuity-store.md) (one guided-task record per owner), [Forget identity](../objects/memory-privacy/forget-identity.md), [ADK bridge](../objects/session-wire/adk-bridge.md) (flags read at connect; saves and resumes the task), [Memory panel](../objects/memory-privacy/memory-panel.md) (the hook claims the cookie), [Server app and settings](../objects/session-wire/server-app.md) (settings).
- **Read:** [Guided task run](../processes/guided-task-run.md), [Session start](../processes/session-start.md).
- **Not:** [Memory service](../objects/memory-privacy/memory-service.md) (continuity is identity plus the task record, not memory); [Privacy policy](../objects/memory-privacy/privacy-policy.md) unless a retention number changes.

## Page context

**Change:** what the page tells the model: snapshot content, the 16 KB budget, page-scoped keys, runtime page ids.

- **Open:** [Page context and budget](../objects/voice-client/page-context.md) (budget, `capList`, runtime id), [Page snapshot](../objects/awareness-perception/page-snapshot.md) (privacy-filtered DOM reader), [Guide targets](../objects/guidance/guide-targets.md) (targets and tasks published as context), [Runtime page context](../objects/tools-policy/runtime-page-context.md) (server id rule and page-scoped keys cleared on navigation), [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md) (debounce, flush before navigation), [ADK bridge](../objects/session-wire/adk-bridge.md) (`update_context`), [Message schema](../objects/voice-client/message-schema.md).
- **Read:** [Page context publish](../processes/page-context-publish.md).
- **Not:** [Environmental awareness](../objects/awareness-perception/environmental-awareness.md); [Screen capture](../objects/awareness-perception/screen-capture.md) and [Perception gateway](../objects/awareness-perception/perception-gateway.md) (pixels, not page text).

## Guided task (save, resume, steps)

**Change:** a task's steps or signals, the saved record, or resume.

- **Open:** [Guided task](../objects/guidance/guided-task.md) (state machine, signals, 30-minute record), [Guide targets](../objects/guidance/guide-targets.md) (registry), [Task runner](../objects/guidance/task-runner.md), [Continuity store](../objects/memory-privacy/continuity-store.md), [ADK bridge](../objects/session-wire/adk-bridge.md) (persist and resume), [Message schema](../objects/voice-client/message-schema.md) (`task`, `task_move`, `task_resume`).
- **Read:** [Guided task run](../processes/guided-task-run.md).
- **Not:** [Task engine and workers](../objects/tools-policy/task-engine.md) (server background work, a different "task").

## Camera and perception

**Change:** frame rate or size limits, the environmental proposal rules, or what the browser does with one.

- **Open:** [Perception gateway](../objects/awareness-perception/perception-gateway.md), [Environmental awareness](../objects/awareness-perception/environmental-awareness.md), [Screen capture](../objects/awareness-perception/screen-capture.md), [Awareness event bus and reactions](../objects/awareness-perception/awareness-events.md), [ADK bridge](../objects/session-wire/adk-bridge.md) (`send_frame`).
- **Read:** [Camera awareness](../processes/camera-awareness.md).
- **Not:** [Page snapshot](../objects/awareness-perception/page-snapshot.md); [Privacy policy](../objects/memory-privacy/privacy-policy.md) (frames are dropped by the gateway, not by its table).

## Voice session start (route, caps, origin)

**Change:** origin check, session cap, start timeout, time limit, error codes.

- **Open:** [Voice route](../objects/session-wire/voice-route.md), [Wire protocol](../objects/session-wire/wire-protocol.md) (`ended`, `error` codes), [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md) (which codes it retries), [Server app and settings](../objects/session-wire/server-app.md), [Continuity and owner cookie](../objects/memory-privacy/continuity.md).
- **Read:** [Session start](../processes/session-start.md).
- **Not:** [Policy gate](../objects/tools-policy/policy-gate.md).

## Library build and exports

**Change:** package exports, Vite library configs, or what a bundle may import.

- **Open:** [Build and exports](../objects/packages-host/build-and-exports.md) (exports map, configs, `check-dist.mjs`), [React package](../objects/packages-host/react-package.md), [Element package](../objects/packages-host/element-package.md), [Gemini package](../objects/packages-host/gemini-package.md) (must not import React or the element), [Layer rule](../objects/packages-host/layer-rule.md) (core, shell, app layers), [.github CI](../objects/repo-governance/ci-workflows.md) (the web job runs the build and the dist check).
- **Read:** [Library build check](../processes/lib-build-check.md).
- **Not:** [Demo host app](../objects/packages-host/demo-app.md) and [Lab](../objects/packages-host/lab.md) (they build from source, not the packages); [useVoiceAssistant](../objects/voice-client/use-voice-assistant.md).

## Outside the tree (not yet recorded)

What points into this repo from outside (configs, issue trackers, agents, scheduled jobs) has not been asked of the owner, so no card lists it. In-tree consumers are in each card's Hits; the CI, test and preview files they name are the known ones. Ask the owner, then record each on the card it lands on.
