---
type: process
status: verified
verified: 2026-12-08
commit: 8bb3488
description: Build the three packages and prove their entry points stay separate
consumes: [../objects/packages-host/build-and-exports.md, ../objects/packages-host/element-package.md, ../objects/packages-host/react-package.md, ../objects/packages-host/gemini-package.md]
produces: [../objects/packages-host/build-and-exports.md]
---

# Library build check

`npm run build:lib` builds the element, then the React and Gemini entries, then the types, and ends by checking the built files so a change that blurs the three entry points fails.

## Input → Movement → Output

Input: the source under `web/src/otto/`. Movement: two Vite builds and `tsc` write `dist-lib/`, then `check-dist.mjs` follows each entry's imports and looks for code that must not be there. Output: `dist-lib/otto-mascot.js`, `react.js`, `gemini.js` and types, or a failure that lists every problem.

## Why this shape

A host should pay only for what it imports (D-12, D-15): the element bundles React privately, while the React and Gemini entries must not. Minification hides names, so the check looks for string literals and import shapes in the built files, not in the source.

## Steps

1. The script runs four steps in order and stops at the first failure: [`web/package.json:13`](../../web/package.json).
2. The element build writes `dist-lib/otto-mascot.js` with React bundled and a lazy chunk for the robot scene: [`web/vite.lib.config.ts:16`](../../web/vite.lib.config.ts), [`web/vite.lib.config.ts:14`](../../web/vite.lib.config.ts).
3. The adapter build adds `react.js` and `gemini.js` without emptying the folder; React is external, and the import of the element becomes a sibling dynamic import: [`web/vite.adapters.config.ts:15`](../../web/vite.adapters.config.ts), [`web/vite.adapters.config.ts:12`](../../web/vite.adapters.config.ts), [`web/vite.adapters.config.ts:26`](../../web/vite.adapters.config.ts).
4. `tsc -p tsconfig.lib.json` writes the types the `exports` map points at: [`web/package.json:41`](../../web/package.json).
5. `check-dist.mjs` follows each entry through its chunks: [`web/scripts/check-dist.mjs:13`](../../web/scripts/check-dist.mjs).
6. It requires that: the root bundle holds no adapter code; `react.js` starts with `use client`, keeps its adapter code, defines no custom element, does not bundle React, and reaches the element only by a dynamic import; `gemini.js` imports no React and no custom element; the lab-only fake sign reader is in no file; the three type files exist: [`web/scripts/check-dist.mjs:32`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:36`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:45`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:49`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:55`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:59`](../../web/scripts/check-dist.mjs).
7. Any problem exits with 1 and lists all of them; a pass prints the three bundle sizes: [`web/scripts/check-dist.mjs:63`](../../web/scripts/check-dist.mjs), [`web/scripts/check-dist.mjs:66`](../../web/scripts/check-dist.mjs).
8. CI runs the same command on the web folder: [`.github/workflows/web.yml:37`](../../.github/workflows/web.yml).

## Stops

- It does not check types, tests or the demo app build: those are `npm run typecheck`, `npm test` and `npm run build`.

## If you change this

- **Hits:** [Build and exports](../objects/packages-host/build-and-exports.md); [Element package](../objects/packages-host/element-package.md); [React package](../objects/packages-host/react-package.md); [Gemini package](../objects/packages-host/gemini-package.md); [.github CI](../objects/repo-governance/ci-workflows.md)
- **Does not hit:** [Layer rule](../objects/packages-host/layer-rule.md) (core versus shell is a source test, `layers.test.ts`, not a build check)

## Surfaces

| Surface | Role |
|---|---|
| `vite.lib.config.ts`, `vite.adapters.config.ts` | the two builds |
| `package.json` | the script and `exports` |
| `scripts/check-dist.mjs` | the checks |
| `.github/workflows/web.yml` | runs it in CI |

## See

- Objects: [Build and exports](../objects/packages-host/build-and-exports.md), [Element package](../objects/packages-host/element-package.md), [React package](../objects/packages-host/react-package.md), [Gemini package](../objects/packages-host/gemini-package.md)
- Source: [`web/scripts/check-dist.mjs`](../../web/scripts/check-dist.mjs), [`web/package.json`](../../web/package.json)
