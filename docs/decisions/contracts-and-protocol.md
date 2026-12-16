# Contracts and protocol
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [contracts.md](../architecture/contracts.md)
## Accepted decisions
## D-03 Pages and commands are listed in both configs

**Superseded by D-45 (2026-12-16).** Pages and commands now live in one file, `web/src/site.json`, that both ends read. D-23's runtime rules carry over unchanged. This record stays as the history.

**Decision:** `web/src/otto.config.ts` and `server/app/voice/app_config.py` each list the pages and commands, and the `PageId` and `Command` literals in `tools.py` repeat them. A test fails if they differ.
**Why:** ADK needs static `Literal`s for the model's enums, and the browser needs its own list to check actions (D-02).
**Where:** `test_tool_enums_match_the_config`, `test_web_config_has_the_same_pages_and_commands` in `server/tests/test_voice.py`.

## D-18 Two channels: the voice speaks plainly, cards carry what must be read

**Decision:**
- The model is told never to say URLs, code or markdown aloud. What must be read goes on a card through the `show_card` tool.
- A card is plain text in the panel: a title, a body, optional code, up to three follow-up questions. Both ends check and cap it (`tools.py`, `toAssistantCard` in `messages.ts`). It is rendered as text, never as HTML, and has no links. A follow-up is sent only when the visitor presses it.
- The bubble shows the spoken channel only (`toSpoken`). `otto-mascot/gemini` splits a streamed reply the same way (`createChannelSplitter`), and hands code and links to the host's `onVisual`, which must check a link before making it clickable.
- No model tool to celebrate or to scroll: Otto celebrates what he saw finished (D-16), and `show_target` already scrolls.

**Why:** A native-audio model's speech can't be filtered after it is generated; it has to be asked not to say these things, and given somewhere else to put them. A link or HTML from the model would be untrusted output used as a URL or markup (D-02). A model that can't see the screen can't know a step is done.
**Where:** `show_card` in `server/app/voice/tools.py`, `system_instruction` in `app_config.py`, tests `test_show_card_checks_and_caps_what_the_model_sends` and `test_instruction_keeps_urls_and_code_out_of_speech`; `web/src/otto/messages.ts`, `VoiceAssistant.tsx` (`VoiceCard`), `web/src/otto/gemini/channels.ts`, `prompt.ts`, `bridge.ts`; README, "Embodied assistance".

## D-23 What the page may report at runtime, and what the deployment must register

This amends D-03. Commands stay as D-03 says. Pages may also be reported at runtime.

**Decision:**
- **The line is who authorises the act.** Some acts only show the visitor something or move them, and the visitor does any real step themselves. For these, the page's own report is enough authority. That covers pointing (`show_target`), guided tasks (`start_guided_task`) and moving to a page or view the page offers. Every other act changes the app's data or state, or can't be undone from the panel: a `run_command`, or any later tool that sends, buys, saves or deletes. For these, the deployment must register the act itself, because the page is not trusted to grant it.
- **What may be reported at runtime.** Targets, guided tasks and destinations (pages or views to move to). The page reports each under a context key through `publishContext` (D-19), as ids with page-data labels, inside the context budget. A destination is an id. The host maps it to a route in its own `onAction`. A URL or a route is never reported to the model or accepted from it (D-02). The app's own static pages (`PAGES`, D-03) stay as they are, and `explain_page` stays limited to them: its text is the deployment's, and a reported destination's label is page data.
- **What must be registered.** Commands. They stay static `Literal`s, listed in `app_config.py`, in `otto.config.ts` and in `tools.py`, and the parity test checks them (D-03). A deployment that serves several apps registers each app's commands on its server. No list from the page, from another app or from the model adds a command.
- **How a runtime list is checked.**
  - The server accepts an id only if it is in the list this session's page reported, and only if it fits the id rule below. The browser accepts it only if its own live registry still has it (`findGuideTarget`, `findGuideTask`). It does not trust the list it sent.
  - A list is valid only for the session and the page that reported it. It is never kept on the server after the session. An id from one app is never valid in another. A saved id is checked against the registry again before use (D-20).
  - The model can't add to a list. Labels, titles and descriptions are page data, not instructions (D-14, D-17).
- **The id rule.** A runtime id is 1 to 64 characters from `A-Z a-z 0-9 _ . : -`, starting with a letter or a digit. It has no spaces, so an id can't carry a sentence to the model. The page leaves out an entry whose id breaks the rule, and the server refuses it.
- **A list always fits its budget.** The browser caps how many entries it reports, so the whole list fits `MAX_CONTEXT_BYTES`. When the server refuses a context update, it clears that key instead of keeping the previous value. A stale list must never stay usable.
- **What replaces the parity test for runtime lists.** No build-time list exists to compare, so the tests check the contract instead:
  - each tool refuses an id outside the reported list (as the D-14 and D-16 tests do today);
  - the id rule is the same on both ends, checked the way `test_task_moves_match_the_web_kit` checks the moves;
  - the context keys and fields the server reads are the ones the browser publishes;
  - an over-budget list is capped in the browser and cleared on the server.

**Why:** A runtime list moves the authority to the page. The server can then only prove that the model didn't invent an id. It can't prove the host allows the act, since the browser isn't trusted either (D-21). That is enough when the worst case is Otto pointing at the wrong thing or opening a page the visitor can leave with one click. It is not enough for an act with consequences. So those stay where the deployment's owner, not the page, has listed them, and D-03's test keeps both ends equal.

The code at the time showed why the last two rules are needed (fixed in #61). `listGuideTargets` had no cap. A page with about 50 targets carrying full descriptions went over the 16 KB context limit. The server then dropped the update and kept the old list (`Bridge.update_context`), so `show_target` checked against a stale list. The browser's own registry check stopped a wrong pointer. But the model was told about targets that no longer existed, and was never told about the new ones.

**Where:** Today, the reported lists are `listGuideTargets` and `listGuideTasks` in `web/src/otto/guidance/targets.ts`, published in `web/src/otto/Otto.tsx`. The server checks are `show_target` and `start_guided_task` in `server/app/voice/tools.py`, and the context budget is `Bridge.update_context` in `bridge.py`. The browser checks are `toAssistantAction` in `web/src/otto/messages.ts`. The static lists are D-03's. The tests are `test_show_target_only_allows_reported_targets`, `test_start_guided_task_only_allows_reported_tasks` and the D-03 parity tests in `server/tests/test_voice.py`. The caps and the clearing of a refused key are `capList` and `MAX_CONTEXT_BYTES` in `web/src/otto/contextBudget.ts` and `context_bytes` and `update_context` in `bridge.py`, tested in `contextBudget.test.ts`, `test_a_refused_context_update_clears_the_key_and_never_keeps_a_stale_list` and `test_context_budget_and_measure_match_the_web_kit` (#61). The id rule is `RUNTIME_ID` in `web/src/otto/runtimeId.ts` and in `tools.py`, applied in `listGuideTargets`, `listGuideTasks`, `toAssistantAction`, `get_screen_context`, `show_target` and `start_guided_task`, and tested in `runtimeId.test.ts`, `test_runtime_id_rule_matches_the_web_kit` and `test_guide_tools_refuse_ids_that_break_the_rule_and_never_offer_them_back` (#62). Reported destinations (#63) are filed as a task citing this decision.
## D-45 One site map file for pages, sections, FAQ and commands, and `lead_to`

**Decision:**
- **One file.** `web/src/site.json` lists the site's pages (title, `path`, purpose, how-to), the **sections** inside each page Otto can lead a visitor to, the FAQ and the commands. The web kit imports it (`otto.config.ts`); the server loads it at start-up (`server/app/voice/site_map.py`, or the file `OTTO_SITE_FILE` names) and refuses to start on a bad one. The `PageId`, `Command` and new `DestinationId` literals in `tools.py` are built from it, so the model still gets enums (the reason for D-03).
- **Sections.** A section has a label, an optional description and keywords, and is found on the page by `anchor` (an element id), then `target` (a guide target id), then `selector` (a last resort the check script warns about). Page and section ids are runtime ids without dots, and a destination is `page` or `page.section`.
- **What the model sees.** Ids, titles, labels, descriptions and keywords. Never a `path`, `anchor`, `target` or `selector`: the browser keeps the mapping (D-23). Paths must be same-site (`/`, `#` or `?`); other origins and scripts are refused when the file loads.
- **`lead_to(destination)`.** One tool opens a site-map page and then points at the section on it. The server checks the id against the file and sends `{action: 'lead', page, section?}`; the browser checks it again against the same file (D-02). The browser keeps the lead in this tab's session storage, as ids and a time only, for at most 10 s (D-20), asks the host to `navigate` when the page has to change, and, once that page shows, looks for the section for up to 2 s. Found: Otto's guide shows it. Not found: the page reports `lead` with the announce `lead_section_missing`, so Otto says he opened the page but could not find that part; on the page but not drawn (a collapsed panel), it reports `lead_section_hidden`, so Otto says how to reveal it instead, as `show_target` does for a hidden target. Pointing and moving are show-and-move acts, so this needs no visitor approval (D-23). `lead_to` never clicks or submits.
- **Keeping it honest.** `npm run check:site-map -- --base <url>` opens every page and fails on a missing section. The server counts `lead.section_missing` and `lead.section_hidden` (counts only, never which section, D-38).

**Why:** The page and command lists were kept in two files by hand and checked by a regex test (D-03), and Otto had no way to take a visitor to a part of another page: that needed `navigate_to` and then `show_target`, and the second could only run after the new page had reported its targets, which the model can't wait for in one turn. One file removes the drift by construction, sections give the model words visitors actually use, and `lead_to` does the two steps in the browser, where the page is known to be ready.

**Where:** `web/src/site.json`; `server/app/voice/site_map.py`, `app_config.py` (`PAGES`, `DESTINATION_IDS`, the prompt's section list, `EVENTS['lead_section_missing']`), `tools.py` (`lead_to`), `tool_registry.py`, `session/page_context.py`, `app/telemetry.py`; `web/src/otto.config.ts` (`SITE_PAGES`, `siteSection`, `sitePath`), `web/src/otto/guidance/lead.ts`, `messages.ts`, `session/wording.ts`, `Otto.tsx`; `web/scripts/check-site-map.mjs`; tests `server/tests/test_site_map.py`, `web/src/otto/guidance/lead.test.ts`, `web/e2e/sitemap.spec.ts`.

## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-08 | How are pages, commands and targets allowed when they aren't known at build time? D-03 needs static `Literal`s; `show_target` already accepts a list the page reports at runtime (D-14). The answer separates what may be discovered at runtime, what must still be registered explicitly, and what the server and browser check before Otto acts on it, so D-02, D-03 and D-14 still hold. Runtime lists lose the build-time parity test, so the answer says what replaces it. | Cross-application | unassigned | answered by D-23 |
| Q-16 | Can one server host Otto for several sites? `site.json` is loaded once per process (D-45), so today each site needs its own server. The answer says how a session names its site, how the server proves that name (an origin check against the site entry, `CORS_ORIGINS` per site), where site maps live, and how memory and durable work are kept apart per site. Tracked in [#272](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/272). | Multi-site hosting | unassigned | open |
