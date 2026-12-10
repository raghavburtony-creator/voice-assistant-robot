---
type: process
status: verified
verified: 2026-12-10
commit: eb39f98
description: Snapshot, budget and send page context while talking (D-17, D-23)
consumes: [../objects/awareness-perception/page-snapshot.md, ../objects/voice-client/page-context.md, ../objects/tools-policy/runtime-page-context.md]
produces: [../objects/tools-policy/runtime-page-context.md]
---

# Page context publish

While a conversation is open, what the page shows is read without private fields, kept inside a budget, sent to the server, and kept there as the only page facts the model may use.

## Input → Movement → Output

Input: the page's DOM, its registered targets and tasks, and its destinations. Movement: the kit builds a privacy-filtered snapshot and publishes named context keys; the hook forwards each key to the server, debounced; the server size-checks and keeps it in session state. Output: `screens` state that `get_screen_context` and the tools read, with page lists cleared when the visitor navigates.

## Why this shape

The page is untrusted input to the model and the visitor's private fields must never leave the browser, so the snapshot has fixed exclusions and a budget, and the server refuses oversize data and clears the previous page's lists, so a stale list cannot be used (D-17, D-23).

## Steps

1. Only while a conversation is open and page context is enabled, `watchPageContext` reads the page and publishes the `page` key: [`web/src/otto/Otto.tsx:256`](../../web/src/otto/Otto.tsx), [`web/src/otto/Otto.tsx:257`](../../web/src/otto/Otto.tsx).
2. The snapshot leaves out `[data-otto-private]`, Otto's own panel, password, hidden and payment fields, and every typed value; the budget keeps what matters first and says when it cut: [`web/src/otto/awareness/collectPage.ts:40`](../../web/src/otto/awareness/collectPage.ts), [`web/src/otto/awareness/collectPage.ts:179`](../../web/src/otto/awareness/collectPage.ts), [`web/src/otto/awareness/page.ts:86`](../../web/src/otto/awareness/page.ts).
3. `publishContext` stores the latest data per key, cleans destination labels, and tells listeners: [`web/src/otto/context.ts:38`](../../web/src/otto/context.ts), [`web/src/otto/context.ts:24`](../../web/src/otto/context.ts).
4. Other keys come from Otto: `guide_targets`, `guide_tasks`, `guide_task_running`, `app_tasks`, each capped to the 16 KB budget: [`web/src/otto/Otto.tsx:203`](../../web/src/otto/Otto.tsx), [`web/src/otto/contextBudget.ts:32`](../../web/src/otto/contextBudget.ts).
5. On `ready` the hook sends everything current, then each later update debounced by 400 ms, and flushes before a navigation: [`web/src/otto/useVoiceAssistant.ts:205`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:78`](../../web/src/otto/useVoiceAssistant.ts), [`web/src/otto/useVoiceAssistant.ts:515`](../../web/src/otto/useVoiceAssistant.ts).
6. `update_context` takes a key of limited length and an object under 16 KB, keeps at most 8 keys, and on a refusal clears the old value of that key: [`server/app/voice/session/page_context.py:28`](../../server/app/voice/session/page_context.py), [`server/app/voice/session/limits.py:11`](../../server/app/voice/session/limits.py), [`server/app/voice/session/limits.py:12`](../../server/app/voice/session/limits.py), [`server/app/voice/session/page_context.py:39`](../../server/app/voice/session/page_context.py).
7. A context update may carry an `announce` line; the server turns a known one into a prompt for the model at most every 4 seconds: [`server/app/voice/session/page_context.py:55`](../../server/app/voice/session/page_context.py), [`server/app/voice/session/limits.py:16`](../../server/app/voice/session/limits.py).
8. The model reads it through `get_screen_context`, which re-checks target, task and destination ids against the id rule: [`server/app/voice/tools.py:109`](../../server/app/voice/tools.py), [`server/app/voice/tools.py:48`](../../server/app/voice/tools.py), [`server/app/voice/runtime.py:12`](../../server/app/voice/runtime.py).
9. When the visitor navigates, the page's `guide_targets`, `guide_tasks` and `destinations` are cleared before the new page publishes: [`server/app/voice/tools.py:77`](../../server/app/voice/tools.py), [`server/app/voice/context.py:7`](../../server/app/voice/context.py), [`web/src/otto/context.ts:48`](../../web/src/otto/context.ts).
10. When the conversation closes the `page` key is cleared: [`web/src/otto/Otto.tsx:261`](../../web/src/otto/Otto.tsx).

## Stops

- No conversation or `pageContext.enabled` false: nothing is read or sent: [`web/src/otto/Otto.tsx:254`](../../web/src/otto/Otto.tsx).
- Selected text is off unless `includeSelection` is set: [`web/src/otto/awareness/collectPage.ts:192`](../../web/src/otto/awareness/collectPage.ts).

## If you change this

- **Hits:** [Page snapshot](../objects/awareness-perception/page-snapshot.md); [Page context and budget](../objects/voice-client/page-context.md); [Runtime page context](../objects/tools-policy/runtime-page-context.md); [Guide targets](../objects/guidance/guide-targets.md); [ADK bridge](../objects/session-wire/adk-bridge.md)
- **Does not hit:** [Perception gateway](../objects/awareness-perception/perception-gateway.md) (the gateway also logs a browser context summary but frames and consent are its job)

## Surfaces

| Surface | Role |
|---|---|
| `Otto.tsx` | chooses and publishes the keys |
| `collectPage.ts`, `page.ts` | read and budget the page |
| `context.ts`, `useVoiceAssistant.ts` | store and forward |
| `bridge.py`, `tools.py`, `context.py` | keep and serve it |

## See

- Objects: [Page snapshot](../objects/awareness-perception/page-snapshot.md), [Page context and budget](../objects/voice-client/page-context.md), [Runtime page context](../objects/tools-policy/runtime-page-context.md)
- Source: [`web/src/otto/Otto.tsx`](../../web/src/otto/Otto.tsx), [`web/src/otto/context.ts`](../../web/src/otto/context.ts), [`server/app/voice/bridge.py`](../../server/app/voice/bridge.py)
