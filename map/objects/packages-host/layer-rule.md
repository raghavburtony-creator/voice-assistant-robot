---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/src/otto/layers.test.ts
description: Core vs shell dependency direction (D-13)
---

# Layer rule

The core versus shell dependency rule (D-13), enforced by `web/src/otto/layers.test.ts`.

## Why this shape

Pure rules stay testable and shippable alone: a core file imports only core, uses no React, package or browser global, and reads no app config. Everything else is shell and may read `otto.config.ts`. The kit never imports the host, and `<otto-mascot>` never reaches the app config.

## Shape

- The core list (`CORE`); a new pure module goes here with its test: [`web/src/otto/layers.test.ts:9`](../../../web/src/otto/layers.test.ts).
- Header: core, shell and app layers: [`web/src/otto/layers.test.ts:1-4`](../../../web/src/otto/layers.test.ts).
- Checks: files exist, core imports only core, no browser globals, kit never imports `App`, `main` or the lab, element graph never reaches `otto.config.ts`: [`web/src/otto/layers.test.ts:66`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:70`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:76`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:80`](../../../web/src/otto/layers.test.ts), [`web/src/otto/layers.test.ts:88`](../../../web/src/otto/layers.test.ts).
- Rule text for agents: [`web/CLAUDE.md`](../../../web/CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Element package](../packages-host/element-package.md); [Kit config](../packages-host/kit-config.md)
- **looks-like-but-is-not:** [Build and exports](../packages-host/build-and-exports.md) keeps the built bundles apart (D-12, D-15); this keeps the source layers apart (D-13).

## If you change this

- **Hits:** every card whose file is in `CORE` (speech-gate, page-snapshot, guide, idle-lifecycle, movement-stage and others); [Element package](../packages-host/element-package.md)
- **Does not hit:** [Build and exports](../packages-host/build-and-exports.md); [.github CI](../repo-governance/ci-workflows.md) (it runs the test but does not define the rule)

## Surfaces

| Surface | Role |
|---|---|
| `npm test` | runs it |
| Authors of new files | must register pure ones in `CORE` |

## See

- Source: [`web/src/otto/layers.test.ts`](../../../web/src/otto/layers.test.ts)
- [`docs/decisions.md`](../../../docs/decisions.md)
