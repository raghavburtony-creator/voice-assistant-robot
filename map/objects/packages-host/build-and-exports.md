---
type: object
cluster: packages-host
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: web/package.json
description: package exports, vite configs, check-dist (D-12, D-15)
---

# Build and exports

`web/package.json` exports, the two library Vite configs and `scripts/check-dist.mjs`: how the three entry points ship and stay separate (D-12, D-15).

## Why this shape

Three subpaths (`otto-mascot`, `/react`, `/gemini`) must stay independent: adapters never reach the root bundle, React is never bundled into `react.js`, and `gemini.js` never imports React or the element. `build:lib` ends with a script that proves it on the built files.

## Shape

- `exports` for `.`, `./react`, `./gemini`; `files`; `peerDependencies` (React optional): [`web/package.json:35`](../../../web/package.json), [`web/package.json:40`](../../../web/package.json), [`web/package.json:44`](../../../web/package.json), [`web/package.json:51`](../../../web/package.json), [`web/package.json:59`](../../../web/package.json).
- `build:lib` chain: [`web/package.json:13`](../../../web/package.json).
- Root build, element and WebGL chunk, React bundled inside: [`web/vite.lib.config.ts`](../../../web/vite.lib.config.ts).
- Adapter build, React external, element stays a sibling dynamic import: [`web/vite.adapters.config.ts`](../../../web/vite.adapters.config.ts).
- Checks on the built files: [`web/scripts/check-dist.mjs:32`](../../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:36`](../../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:45`](../../../web/scripts/check-dist.mjs).

## Connected to

- **owns:** [Element package](../packages-host/element-package.md); [React package](../packages-host/react-package.md); [Gemini package](../packages-host/gemini-package.md) (their outputs)
- **owned-by:** nothing
- **joins:** nothing
- **looks-like-but-is-not:** [Layer rule](../packages-host/layer-rule.md) is the source rule; this is the build output rule.

## If you change this

- **Hits:** [Element package](../packages-host/element-package.md); [React package](../packages-host/react-package.md); [Gemini package](../packages-host/gemini-package.md); [.github CI](../repo-governance/ci-workflows.md)
- **Does not hit:** [Demo host app](../packages-host/demo-app.md); [Lab](../packages-host/lab.md)

## Surfaces

| Surface | Role |
|---|---|
| Package consumers | import the subpaths |
| CI `web` workflow | runs build and check |

## See

- Source: [`web/package.json`](../../../web/package.json)
- [`web/CLAUDE.md`](../../../web/CLAUDE.md)
