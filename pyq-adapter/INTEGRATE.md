# Claude Code task  /  Use the existing two PYQ compilations

You are the developer working in my existing UPSC 2027 local React and Node project. Implement the changes and test them in this folder. Start by inspecting CLAUDE.md, BUILD_STATUS.md if present, package files, the existing server, quiz state, database and the Phase 2 and 3 prompts if available. Identify what is already built. Keep the original app and follow existing conventions. This instruction updates the old assumption that each paper and answer key is a separate file.

## Scope

Keep four navigation entries, the existing countdown, simple English, desktop and mobile styling and the 10/20/25/5 minute plan. Modify only local PYQ handling, Question Paper Notes and the necessary aggregate progress connection. If Phase 2 is missing, implement its necessary daily state and quiz flow first. When an equivalent feature exists, reuse it. Do not start another frontend, add a fifth tab, change the exam dates, erase existing progress or introduce a second database.

Books are absent. Keep Daily Book Notes in its existing waiting state. Later it must use only my five supplied basic books and actual PYQ topics. No model-generated questions or unverified subject facts. Do not fetch videos, set up Ollama, deploy to Cloudflare or alter current affairs in this task.

## Local input

Use Node 24, the project's current package manager and the server's existing ESM/TypeScript conventions. The adapter uses PDF.js and a native canvas. Install the two pinned dependencies inside this subfolder if needed. From the app root use the following checks with the originals in the default folder.

```sh
npm --prefix pyq-adapter install
npm --prefix pyq-adapter test
npm --prefix pyq-adapter run check
```

Default input is the private folder `~/UPSC-Materials/PYQs`. For a different folder use an absolute, server-only PYQ_DIR or the existing private materials setting. No client-supplied paths. Do not read the PDFs into an AI prompt. Run the local scripts against them and inspect only the counts and test results. Do not include the PDFs in Git, Vite, a cloud service, logs or a build artifact.

Check for both matches. Expect 78 graded items, 290 Geography reference clips, 363 distinct Topicwise reference pages. A missing or changed file must never activate fake questions. Handle missing folders gracefully so the app and all other tabs still work. Show a short setup instruction and a local retry. A single matching PDF can run with the reported coverage. Do not rely on filenames, infer years from page order, or use OCR to replace the scans.

## Connect the importer

Import `openPapers` from the server-only `pyq-adapter/source.mjs` by the relative path appropriate to your server. Keep the adapter and all four JSON indexes outside any static web root. If Vite serves the repo root, explicitly prevent direct requests to adapter files in development while preserving the existing deny rules. Confirm that quiz.json and source.mjs are inaccessible by URL. Never use a VITE_ environment variable for private material. Add small TypeScript declarations if required by the current build. Do not relax TS checks globally.

Open one bank at server startup or on first use. Reuse the handle and await bank.close() on shutdown. Recheck originals when the user retries or restarts. No per-request rehash or startup OCR. The preview HTTP server is a separate demonstration. Wire the library into the current app's endpoints and components. Do not embed the preview or run it alongside the production app.

```js
const bank = await openPapers()                 // Node only
const indices = bank.plan(0)                    // ten server-side indices
const meta = bank.describe(indices[0])          // safe metadata, no key
const png = await bank.render(indices[0])       // original question and options
const feedback = bank.grade(indices[0], 'B')    // call only after a valid submission
```

With both files and a new account the first scan is Q17, from the Geography file, page 24. The official answer is B. If only the Topicwise file is available, Q17 comes from its page 180. This example is a verification case and must not be hard-coded in the UI.

- bank.status gives only counts, coverage and a pool version. bank.plan(dayStartShown) selects ten unique indices in a stable order. Keep these indices and dayStartShown on the server. Do not advance the shown total when preparing the set.
- bank.describe(index) returns year, stage, paper, series, number, subject, source, page and originalPage. The page field is the 1-based compilation page. originalPage is the original exam PDF page. bank.render(index) returns a PNG buffer. Use the original question scan at a readable width, allow zoom and provide four keyboard-accessible choice buttons. Never retype question wording via a language model.
- bank.grade(index, letter) returns correct, answer, topic, focus, key, keyPage and number. Display the answer and one concise revision cue after submission. The cue points to what to revise and is not an official explanation. Label the source as UPSC 2025 Prelims GS I Series A with question number. Use the official link provided. Do not include the whole answer table in any API response.
- bank.references() returns reference metadata. Use bank.renderReference(index) only for a validated list entry in a collapsed “Browse source scans” panel inside the same tab. Filter by source, stage and year with an Unknown option for unmarked clips. Keep Mains for reading. Topicwise page hints are approximate. Never convert counts of pages to counts of questions or automatically quiz a full page. No progress events for reference browsing.

## Session and progress

Use the current backend storage and a single transaction for every quiz state transition. Optional pure functions are in day.mjs. Map them to the existing aggregate counters if equivalent logic already exists. The functions do not save state. Persist just the active day and aggregate totals locally. Do not persist images, question text, past sessions or an answer history. Static source indexes describe the originals only.

1. Call rollover(bank, savedQuizState) on startup, on requests and at midnight Asia/Kolkata. If the laptop was asleep, do it before showing anything on resume. Replace expired daily state including choices, item references, notes and temporary data. Keep aggregate shown, attempted, scored, correct and the existing cumulative study totals. Clear stale client data, timers and object URLs. Set Cache-Control to no-store for quiz content. Keep original PDFs unchanged.
2. Use current(bank, state) to resolve the active slot and index on the server. On deliberate Start or Next, render successfully, revalidate the date and slot, then openSlot(state, date, slot) exactly once. Save the returned state. An image GET, page refresh, render failure, retry, second tab or prefetch must never cause an extra advance. Avoid holding a SQLite transaction open while awaiting a render. Check state again at commit.
3. An example submission body is `{"date":"2026-12-28","slot":0,"choice":"B"}`. Validate a current date, active zero-based slot and uppercase A–D. Resolve the correct question from server state. Accept no index, answer key, subject or file path from the browser. Use submit(bank, state, date, slot, choice), then save its returned state and update totals exactly once. Reject stale and duplicate requests. Return only this item's feedback. Offer Next after feedback. Stop at ten. Do not auto-open the next item on a background refresh.
4. Example using a new account and unchanged files. Open three, answer two and get one right. At midnight the retained counters are shown 3, attempted 2, scored 2, correct 1. Accuracy is 50%. Next set starts at index 3. No old selection, answer or note is visible. The first 78 shown are unique before the cycle repeats. Never count an item the learner did not open. Keep an existing pool stable and report a pool change instead of silently remapping an in-progress day.
5. Preserve active-day and study-minute accounting. Only aggregate counters belong in My Progress. Avoid logging raw questions, session payloads, filenames and choices. Use loopback-only local access, existing origin checks and no broad CORS.

## Verify and finish

Run the project's build, existing tests and adapter tests. Verify no duplicate Q17, no printed answer before submission, both parts of Q24 and Q28, a complete ten-question run, reload, double submit, empty folder, wrong PDF, IST rollover and resume after sleep. Check the reference viewer, the four tabs and the waiting state for books. Confirm no private files in static output. Preserve unrelated changes.

Update the existing build status if present. Report actual files changed, commands and outcomes, the local run command and any remaining limitation. Do not say that all years can be graded. Only the 78 selected 2025 questions are currently verified with both files. Do not deploy anything.
