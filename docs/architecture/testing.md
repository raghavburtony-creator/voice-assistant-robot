> **Section:** A9 · **Scope:** Test layers, architecture guards, documentation checks, map validation and CI.
> **Responsibilities and boundaries:** Architecture tests inspect source/dependency direction; unit/integration tests exercise runtime contracts; web tests enforce package/module rules; CI runs the map link checker.
> **Relationships and contracts:** Route and browser schemas, policy/tool chain, retention, task lifecycle and package exports have dedicated tests.
> **Status:** Test files and CI workflows are present. This document does not claim they ran during this migration.
> **Decisions:** D-02, D-13, D-19, D-22; Q-05.
> **Implementation:** server/tests/; web/src/**/*.test.ts; web/e2e/; map/_tools/; .github/workflows/server.yml and web.yml.
> **Tests:** Commands below; record exact output before labelling Tested.
> **Related:** A2–A8 and A10; architecture-boundaries decision topic; UML 02–07; map/AGENTS.md.
# A9 Testing and quality gates

## Server

From `server/`:

```bash
python -m pytest -q
```

Key guards include `tests/test_architecture.py` (D-22 dependency/authority chain), `tests/test_integration_chain.py` (registered tool through policy and sink), `tests/test_docs.py` (decision IDs/status/index, labels, milestones and issue templates), and focused suites for voice, tasks, extensions, memory, privacy, continuity and research.

## Web

From `web/`:

```bash
npm ci
npm test
npm run typecheck
npm run build
npm run build:lib
npm run test:e2e
```

The web suite includes the core/shell import rule in `src/otto/layers.test.ts`. The library build checks its public entry points and generated distribution.

## Documentation and map

From the repository root:

```bash
python -I map/_tools/links.py
```

`map/_tools/index.py` regenerates map indexes when map cards are added or changed; it is not an architecture-document generator. The existing map schema, templates and validator remain unchanged.

## CI

- `.github/workflows/server.yml` runs the Python suite and map link checker on pull requests; do not remove or narrow it.
- `.github/workflows/web.yml` runs Vitest, build, library/dist check and browser tests for web changes; do not remove or narrow it.
- Other workflows, including sign-language ML and label sync, are retained.

A test file is not proof that a capability passed tests. Record the exact command, environment and result before labelling a feature **Tested**.
