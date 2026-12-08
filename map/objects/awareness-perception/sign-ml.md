---
type: object
cluster: awareness-perception
universe: leftover
status: verified
verified: 2026-12-08
commit: 8a30570
verified: 2026-12-08
commit: 8a30570
entity: ml/sign/README.md
description: Retired training pipeline kept under ml/sign
---

# Sign ML pipeline (retired)

`ml/sign/`: the archived offline BSL training workspace (record, features, model, train). Historical only.

## Why this shape

Archived on 2026-11-27: E4 was retired and Q-09 dropped, so the workspace is kept as personal-prototype history. Nothing here is a supported recogniser.

## Shape

- Archive notice and what not to assume: [`ml/sign/README.md:3`](../../../ml/sign/README.md).
- Package: [`ml/sign/pyproject.toml`](../../../ml/sign/pyproject.toml); modules [`ml/sign/src/otto_sign/record.py`](../../../ml/sign/src/otto_sign/record.py), [`ml/sign/src/otto_sign/features.py`](../../../ml/sign/src/otto_sign/features.py), [`ml/sign/src/otto_sign/model.py`](../../../ml/sign/src/otto_sign/model.py), [`ml/sign/src/otto_sign/train.py`](../../../ml/sign/src/otto_sign/train.py).
- CI still runs it: [`.github/workflows/sign-ml.yml`](../../../.github/workflows/sign-ml.yml).

## Connected to

- **owns:** nothing
- **owned-by:** nothing
- **joins:** [Sign input (retired pilot)](../awareness-perception/sign-input.md)
- **looks-like-but-is-not:** [Sign input (retired pilot)](../awareness-perception/sign-input.md) is the browser slice; this is the offline Python training.

## If you change this

- **Hits:** [`.github/workflows/sign-ml.yml`](../../../.github/workflows/sign-ml.yml); [.github CI](../repo-governance/ci-workflows.md)
- **Does not hit:** [Sign input (retired pilot)](../awareness-perception/sign-input.md); [ADK bridge](../session-wire/adk-bridge.md)

## Surfaces

| Surface | Role |
|---|---|
| None | no runtime path reaches it |

## See

- Source: [`ml/sign/README.md`](../../../ml/sign/README.md)
- [`docs/README.md`](../../../docs/README.md)
