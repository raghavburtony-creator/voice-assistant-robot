# System map schema

Closed set of node types. Anything else is not a card.

| type | Folder | Template |
|---|---|---|
| `object` | `objects/<cluster>/<slug>.md` | `_templates/object.md` |
| `process` | `processes/<slug>.md` | `_templates/process.md` |

## Frontmatter

- `type`: `object` or `process`.
- `status`: `stub` (frontmatter and one line only), `verified` (needs a date, a commit or branch, and citations), or `stale`.
- `verified`, `commit` (verified cards): the date checked and the commit the citations hold at.
- `universe` (objects): `live` or `leftover`. Ghosts have no card.
- `cluster` (objects): the folder name.
- `entity` (objects): the repo path of the owning file.
- `description`: one line, shown in the cluster `_index.md`.
- `consumes`, `produces` (processes): relative links to object cards.

## Rules

- Cite `path:line`; the code wins over a comment or a card.
- `Hits` / `Does not hit` are first-order only; `Does not hit` names the obvious wrong neighbour.
- Never edit `_index.md` by hand: run `python3 -I map/_tools/index.py objects/<cluster>` from the repo root.
- Check links: `python3 -I map/_tools/links.py` from the repo root.
