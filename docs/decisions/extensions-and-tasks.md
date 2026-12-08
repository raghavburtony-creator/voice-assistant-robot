# Extensions and tasks
> This topic file is the authoritative home for the decision/question records listed here. The index at [../README.md](README.md) owns global lookup; record contents and statuses remain unchanged from the previous flat decision log.
> **Architecture:** [extensions-and-tasks.md](../architecture/extensions-and-tasks.md)
## Accepted decisions
## D-20 A running task survives a reload in the same tab, as ids only

**Decision:**
- **Where.** The running guided task is kept in the tab's `sessionStorage`. It survives a reload or a page change in that tab, and goes when the tab closes. It is never kept in `localStorage`, and never sent to the server to keep: the server learns it again from the context channel (`guide_task_running`, D-19) when the next conversation opens, as it learns everything else.
- **What.** Only `{ task, step, savedAt }`: the task id, the current step's id (not its index), and when it was saved. Never the title, the step's words, a target's text or anything the visitor typed. The spec comes back from the page's own `registerGuideTask`.
- **How long.** It is written on every step and removed when the task is done or cancelled, whether by the visitor, the voice (`move_guided_task`) or the app. A saved task older than a fixed expiry (30 minutes, set in code, not a config key) is dropped instead of resumed.
- **How the visitor clears it.** Ending the task (its Stop, or telling Otto to stop) or closing the tab. No setting is added.
- **When the page changed.** On load, a saved task resumes only if the page registers a task with that id and that task still has that step id. Otherwise the saved entry is removed and nothing resumes: no guess at the nearest step, no restart from step 1.
- **Layers (D-13).** What to save, and whether a saved entry may resume (expiry, missing task, missing step), are a core rule beside `guidance/task.ts`, with a test. Reading and writing are shell, through `storage.ts`'s guarded access, which gains a session area beside the local one. A refused write keeps the value in memory for this visit, which is the same as not resuming.
- **`<otto-mascot>`.** It keeps tasks in memory only, since it never reads `otto.config.ts` (D-13), where the storage prefix is. A host that wants a mascot task to survive a reload starts it again itself with `guide.startTask` and `goTo`.

**Why:** A reload in the middle of a task is the common case (a link, a form post, a page that reloads itself), and ending the task there is the failure Q-02 names. The tab is the smallest place that covers it. `localStorage` would also resume a task days later, or for the next person on a shared computer. The server would need an identity the kit doesn't have (Q-03) and would keep visitor data after the session, which D-17 avoids. Ids alone are enough, because the page holds the spec, and they say nothing about the visitor beyond which help they were following. A step id still points at the right step when steps are added or reordered. A missing one means the task changed, and a wrong resume is worse than none.
**Where:** `savedTask`, `resumeFrom` and `SAVED_TASK_MAX_AGE_MS` in `web/src/otto/guidance/task.ts` (tested in `task.test.ts`); the `session` area in `web/src/otto/storage.ts`; the save on every task command and the resume one frame after mount in `web/src/otto/Otto.tsx` (key `<STORAGE_PREFIX>:guide-task`); e2e tests in `web/e2e/guidance.spec.ts` that reload in the middle of a task and drop a saved step the page no longer has.
## Open questions

| ID | Question | Blocks | Owner | Status |
|---|---|---|---|---|
| Q-02 | Where does task state live, and for how long? Today a guided task lives in the browser's memory (`createOttoGuide`): a reload ends it, and the server keeps nothing after a session (`InMemorySessionService`, deleted on close). Options: memory only; `sessionStorage` (survives a reload in this tab); `localStorage` (survives closing the tab); on the server. Each step out widens what is stored about the visitor (D-17). | Task continuity (reload, new session); investigated in #16 | unassigned | answered by D-20 |