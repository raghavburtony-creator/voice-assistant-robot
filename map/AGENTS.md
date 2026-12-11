# Otto system map

A walkable catalog of what exists in this repo (objects), how it moves (processes) and what else moves when you change one thing (effects). The code and `docs/` stay the source of truth; the map points at them and never restates them. Status: 78 verified cards (objects and processes) and the effects index, checked against `main` on 2026-12-08.

## Where things live

| Folder | What it holds |
|---|---|
| [CONTEXT.md](CONTEXT.md) | How to walk the map, the three universes, name collisions, ghosts |
| [_meta/schema.md](_meta/schema.md) | The closed set of card types and frontmatter |
| [objects/](objects/CONTEXT.md) | One card per noun, in nine clusters |
| [processes/](processes/) | One card per movement that actually runs |
| [effects/](effects/CONTEXT.md) | "If you change X, open these cards" |
| `_templates/`, `_tools/` | Card templates; `links.py` (link check) and `index.py` (cluster indexes) |

## Route by task

| If you want | Go to |
|---|---|
| to understand one thing | the cluster's `_index.md` under `objects/<cluster>/`, then its card |
| to see how something runs, step by step | [processes/_index.md](processes/_index.md) |
| to know what a change hits | [effects/CONTEXT.md](effects/CONTEXT.md) |
| the rules, decisions or task routing | `CLAUDE.md`, `docs/decisions/README.md` and its topic files, `docs/architecture/README.md`, `docs/README.md` (the map never overrides them) |

## The one rule

A card cites its source (`path:line`) and links to it; if a card and the code disagree, the code wins and the card is fixed. `status: stub` means nothing is claimed yet.
