---
type: object
cluster: awareness-perception
universe: live
status: verified
verified: 2026-12-08
commit: 8bb3488
entity: web/src/otto/awareness/collectPage.ts
description: Privacy-filtered, budgeted page snapshot (D-17); page.ts, context.ts, contextBudget.ts
---

# Page snapshot

`collectPageContext` (`awareness/collectPage.ts`) with `page.ts`, `context.ts` and `contextBudget.ts`: the privacy-filtered, budgeted description of the page the voice model may see (D-17).

## Why this shape

The model must never see a visitor's typed values or private regions, and no option turns that off. The shape, text cleaning and budget are core (`page.ts`); only the DOM read is shell, and it runs only when called, so it is safe on the server.

## Shape

- Privacy list (private subtree, Otto's own panel, password, hidden and payment fields, no typed values, no query string): [`web/src/otto/awareness/collectPage.ts:40`](../../../web/src/otto/awareness/collectPage.ts), [`web/src/otto/awareness/collectPage.ts:90`](../../../web/src/otto/awareness/collectPage.ts).
- `collectPageContext` and `watchPageContext`: [`web/src/otto/awareness/collectPage.ts:179`](../../../web/src/otto/awareness/collectPage.ts), [`web/src/otto/awareness/collectPage.ts:203`](../../../web/src/otto/awareness/collectPage.ts); `isSensitiveField`: [`web/src/otto/awareness/collectPage.ts:40`](../../../web/src/otto/awareness/collectPage.ts).
- Selected text is off unless `includeSelection`: [`web/src/otto/awareness/collectPage.ts:22`](../../../web/src/otto/awareness/collectPage.ts).
- Priority budget (errors, open, targets, headings, landmarks, selection) and `truncated`: [`web/src/otto/awareness/page.ts:61`](../../../web/src/otto/awareness/page.ts), [`web/src/otto/awareness/page.ts:61`](../../../web/src/otto/awareness/page.ts).
- Published by `Otto.tsx`: [`web/src/otto/Otto.tsx`](../../../web/src/otto/Otto.tsx).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Page context and budget](../voice-client/page-context.md) (carries it); [Guide targets](../guidance/guide-targets.md) (targets are included)
- **looks-like-but-is-not:** [Page context and budget](../voice-client/page-context.md): pages publish their own keys; this is the kit's DOM snapshot.

## If you change this

- **Hits:** [Page context and budget](../voice-client/page-context.md); [Guide targets](../guidance/guide-targets.md); [Gemini package](../packages-host/gemini-package.md) (`prompt.ts` also uses the collector)
- **Does not hit:** [Perception gateway](../awareness-perception/perception-gateway.md); [Screen capture](../awareness-perception/screen-capture.md)

## Surfaces

| Surface | Role |
|---|---|
| Voice model | reads via `get_screen_context` |
| Lab | shows it |

## See

- Source: [`web/src/otto/awareness/collectPage.ts`](../../../web/src/otto/awareness/collectPage.ts)
- [`docs/decisions/README.md`](../../../docs/decisions/README.md)
