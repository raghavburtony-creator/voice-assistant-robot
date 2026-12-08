# How to walk the system map

Product: Otto voice kit. Server: FastAPI + Gemini Live in `server/app/voice/`. Web kit: React 19 + Vite in `web/src/otto/`. Archived: `ml/sign/` and the sign pilot.

## Universes

| Universe | Meaning | Card field |
|---|---|---|
| live | In force. Implement and cite against these. | `universe: live` |
| leftover | Still present, not the main path (retired sign-language pilot: `web/src/otto/sign/`, `signRecognition.ts`, `ml/sign/`). Touch only if in scope. | `universe: leftover` |
| ghost | Named in docs or decisions, not in the tree. Never implement against these. No cards; listed below. | none |

## Ghosts (no cards)

- Desktop assistant (Tauri host `web/src-tauri/`, `web/src/otto/desktop.ts`, tools `get_desktop_context`, `desktop_action`, `move_desktop`, the `desktop_result` message, the GNOME Shell extension, epic E7): removed by D-32. D-24 and D-25 are superseded history.
- `server/skills/<id>/SKILL.md`: a convention the extension loader reads (`extensions.py`); no skill ships in the tree.

## Name collisions

- Otto the character, the kit, `<otto-mascot>` and `otto-mascot` (npm package) are one thing at four levels: character, kit folder `web/src/otto/`, custom element, package.
- "Memory" server side is `memory_*.py`; the web side is the memory proposal card in `VoiceAssistant.tsx`. "Continuity" is identity plus the guided-task record, not memory.
- "Task": a guided task is web-side page guidance (`guidance/task.ts`); the server task engine is `tasks.py` (long work beside the live session). Different things.

## Re-check marker

Cards touching memory (`memory-*`, `forget-identity`, `privacy-policy`, `continuity*`, and the processes `memory-proposal`, `forget-visitor`) are inventoried from `main` and must be re-checked after PRs #184 and #185 land.

## Walk

Entry file, then this file, then one cluster `_index.md`, then one card. Stop there unless a card sends you further.
