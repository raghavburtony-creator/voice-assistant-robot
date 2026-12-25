# Gap analysis: what a website visitor needs from Otto

Written 2026-12-25. A point-in-time review, not an authority: decisions live in the [decision register](decisions/README.md), and behaviour in the [root README](../README.md). The draft decisions at the end need the maintainer's sign-off before they get a number (D-19).

The question asked: a visitor lands on a site with Otto on it. What do they want that he can't do, or claims to do and doesn't?

## Built

| Gap | What a visitor gets now | On by default? |
|---|---|---|
| Otto could open pages but not answer from what they say | `search_site` answers from reviewed passages, the FAQ and described sections, and offers to go there | Yes, once the site has a `site.content.json` |
| No way to a person when he can't help | `support` in `site.json`: he names who can help and offers to open that page | When `support` is set |
| Starter questions were the demo's, on every site | `suggestions` in `site.json`, for the site or one page; none set, none shown | When set |
| Nothing Otto wrote could be kept | Copy buttons for a card, its code and the conversation | Yes |
| On a page without React, cards were dropped while Otto said "I've put it in the panel" | `createOttoCards` shows them; without it, he is told and says the answer aloud | Yes (the honesty part) |
| Otto could only point at what a developer had tagged ([issue 274](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/274)) | He can point at the page's own links, buttons and landmarks | No: `discoverControls` |
| "What do I still need to fill in?" had no answer | He names required fields that are still empty; never a value | No: `pageContext.includeFields` |
| "Read this to me" had no answer | He reads passages the site marked `data-otto-readable` | Only what is marked |

Two bugs were fixed on the way: the demo's About pages did not say what the site map claimed they said, and on a plain page Talk did nothing after a conversation had ended.

## Not verified

- **No real voice session was run** (it needs a Gemini key). The tests prove the tools and the page work. They do not prove the model picks the right tool, stays inside the excerpts, or reads a passage out faithfully. The system prompt grew by 22% (2,548 to 3,106 words for the demo site), which can itself change behaviour. Run the navigation eval and hold a few real conversations before release.
- The three new eval cases check that nothing is opened. They can't check that `search_site` was called.
- Only Chromium was tested, with no screen reader. Forced colours were not checked by eye.

## Known limits of what was built

- `search_site` matches words, not meaning, with a small English-only list of synonyms. It suits a small site. A large or multilingual one needs a real search index.
- Site content is a file a person reviews. It goes stale when the site changes and nobody runs the draft script again.
- A site that replaces `site.json` but keeps ids like `home` and `about` would still serve the demo's passages until it replaces `site.content.json` too.
- A link or button whose own text repeats what the visitor typed (`Search for "..."`) is reported by that text when `discoverControls` is on. Mark such places `data-otto-private`.
- Discovery sees nothing inside shadow roots or iframes, and custom form widgets can't be told empty from filled.
- A page without React sends no page snapshot unless it adds `watchPageContext` (see the README).
- `otto-mascot/navigation` grew from 7.2 to 12.6 kB gzipped, whether or not discovery is used.

## Left out, most useful first

Findings, not a plan: the roadmap stays in [architecture/plan.md](architecture/plan.md).

1. **A real-model check of all of the above.** Everything else is guesswork without it.
2. **One-command hosting** ([issue 271](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/271)). The strongest features don't matter if a site owner can't put the server up. Not attempted: no Docker daemon was available here to test an image.
3. **Languages.** The panel is English only, and so are the search synonyms and card buttons.
4. **Embed weight** ([issue 276](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/276)). The mascot is about 104 kB gzipped before its 3D chunks.
5. **Same-origin destinations**, the rest of issue 274: Otto points at an untagged link but can't open it. That changes D-46, so it needs a decision.
6. **Filling in form fields by voice** (Q-17). Deliberately not built: it changes the visitor's data on the word of a model that can mishear, and sends what they say to a third party.
7. **One server for several sites** (Q-16, [issue 272](https://github.com/raghavburtony-creator/voice-assistant-robot/issues/272)).

[Pull request 265](https://github.com/raghavburtony-creator/voice-assistant-robot/pull/265) reserves D-48. Merging it with this work conflicts in two files: `docs/decisions/README.md` and `server/tests/test_voice.py`.

## Draft decisions awaiting sign-off

**A. Otto answers from reviewed site text, and names who can help.** `site.content.json` holds bounded passages, each tied to a page or section of the site map. No file means no passages; an invalid one stops the server. `search_site` is read-only and returns at most three excerpts with a `lead_to` id, never a path, selector or web address. Results are untrusted data. The draft script only proposes; a person reviews. `support` is the only contact Otto may name, and he never claims to have contacted anyone. *Why:* he could move around a site but not answer what it says. *Where:* `server/app/voice/site_content.py`, `tools.py`, `app_config.py`, `web/scripts/draft-site-content.mjs`.

**B. Cards on a page without React, and never promising a card that can't be shown (amends D-46).** `createOttoNavigator` takes an optional `onCard`, called only with a checked, capped, plain-text card. Without it the adapter reports `channels: { "cards": false }`, and `show_card` tells the model to say it aloud. The report can only turn cards off, so a page gains no power from it. *Why:* cards were dropped while Otto said they were in the panel. *Where:* `web/src/otto/navigation/card.ts`, `cards.ts`, `navigator.ts`, `server/app/voice/tools.py`. D-46's "Anything else, including cards ... is dropped" and its size figures are out of date until this is accepted.

**C. The page may offer its own controls as guide targets (extends D-14, D-17, D-23).** With `discoverControls` on, visible, named links, buttons and landmarks follow every registered and tagged target, capped. They carry an opaque id, the accessible name and the kind, never an address or typed value. An id belongs to one element while it stays the same control. Otto only points; he never activates one. *Why:* on most sites nothing is tagged, and pointing is show-only. *Where:* `web/src/otto/guidance/discover.ts`.

**D. The snapshot may say which required fields are empty, and carry marked passages (extends D-17).** `includeFields` adds each visible native field's label, kind and whether it is required, and `missing` only for a required one that is empty. Never a value, a chosen option, or whether an optional field was filled; password, payment, one-time-code and private fields are left out whole. `data-otto-readable` marks text he may read aloud, minus everything D-17 excludes. *Why:* "what's left?" and "read this" are what someone who can't easily see the page asks first, and both need more than D-17 allowed. *Where:* `web/src/otto/awareness/fields.ts`, `passages.ts`, `readable.ts`, `page.ts`.
