---
type: object
cluster: repo-governance
universe: live
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: .github/workflows/web.yml
description: server, web, sign-ml and label-sync workflows
---

# .github CI

The `.github/workflows/` files: `server.yml`, `web.yml`, `sign-ml.yml` and `sync-labels.yml`.

## Why this shape

CI is split by what a change can break. The server suite runs on every PR because it also checks docs numbering, labels and milestones, and the architecture tests; web jobs run only for `web/**`; the sign pipeline only for `ml/sign/**`.

## Shape

- `Server` workflow runs `pytest -q` on every PR and on main: [`.github/workflows/server.yml:1`](../../../.github/workflows/server.yml), [`.github/workflows/server.yml:4`](../../../.github/workflows/server.yml).
- `Web` jobs: tests and build, library build with the dist check, and Playwright e2e: [`.github/workflows/web.yml:14`](../../../.github/workflows/web.yml), [`.github/workflows/web.yml:26`](../../../.github/workflows/web.yml), [`.github/workflows/web.yml:39`](../../../.github/workflows/web.yml).
- Path filters for web: [`.github/workflows/web.yml:5`](../../../.github/workflows/web.yml).
- `Sign ML` workflow runs only for `ml/sign/**`: [`.github/workflows/sign-ml.yml`](../../../.github/workflows/sign-ml.yml).
- `sync-labels` adds or updates labels and milestones from the JSON files and deletes nothing: [`.github/workflows/sync-labels.yml:1`](../../../.github/workflows/sync-labels.yml).
- Merge gate depends on CI being green: [`CLAUDE.md:17`](../../../CLAUDE.md).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Build and exports](../packages-host/build-and-exports.md) (`build:lib`); [Contributing workflow](../repo-governance/contributing-workflow.md)
- **looks-like-but-is-not:** [Contributing workflow](../repo-governance/contributing-workflow.md) says how work flows; these files run the checks.

## If you change this

- **Hits:** [Build and exports](../packages-host/build-and-exports.md); [Sign ML pipeline (retired)](../awareness-perception/sign-ml.md); [Contributing workflow](../repo-governance/contributing-workflow.md)
- **Does not hit:** [Agents and skills](../repo-governance/agent-setup.md)

## Surfaces

| Surface | Role |
|---|---|
| GitHub Actions | run |
| PR authors and the merge gate | read results |

## See

- Source: [`.github/workflows/web.yml`](../../../.github/workflows/web.yml)
- [`CONTRIBUTING.md`](../../../CONTRIBUTING.md)
