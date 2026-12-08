# UML-08 — frontend package dependencies

**Question:** How are Otto's web package entry points separated from the internal core/shell layers and the host application? This is a source-level package/dependency view, not a runtime sequence.

**Authority:** [A2 frontend architecture](../architecture/frontend.md), [A9 testing](../architecture/testing.md). Decisions: D-12, D-13, D-15. The public package exports are defined in `web/package.json`; the layer boundary is enforced in `web/src/otto/layers.test.ts`. Diagrams illustrate those sources and never define additional exports.

```mermaid
flowchart TB
  subgraph Public[Published package entry points]
    Element["otto-mascot"]
    React["otto-mascot/react"]
    Gemini["otto-mascot/gemini"]
  end
  subgraph Kit[web/src/otto]
    Core["Core: pure rules and data"]
    Shell["Shell: React and browser adapters"]
    ElementImpl["element/"]
    ReactImpl["react/"]
    GeminiImpl["gemini/"]
    Shell --> Core
    ElementImpl --> Shell
    ReactImpl --> Shell
    GeminiImpl --> Shell
  end
  Host["Host application / App.tsx"]
  Config["Host configuration / otto.config.ts"]
  Element --> ElementImpl
  React --> ReactImpl
  Gemini --> GeminiImpl
  Host --> Element
  Host --> React
  Host --> Config
  Config -.->|allowed shell configuration seam| Shell
```

The three public entry points are intentionally optional subpaths. The host imports the kit; the kit must not depend on host application composition. The core/shell rule applies to the web kit and must not be copied as an assumed server layering rule (D-27).
