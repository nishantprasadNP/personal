# Build status

| Phase | Name | Status |
|---|---|---|
| 1 | Website foundation | **Done** (28 Dec 2026) |
| 2 | Daily quiz | **Done** (28 Dec 2026) — now fed by the PYQ adapter |
| 3 | Paper intake | **Done** (28 Dec 2026) — 2016–2026 papers read locally; 2016–2025 are scored online through the question bank (31 Dec 2026); the laptop copy still scores only 2025 |
| 4 | Book notes | **Built and tested with made-up books** (28 Dec 2026). Waiting for the owner's first book |
| 5 | Progress and midnight | **Built** (28 Dec 2026): timer, active days, midnight job. The real overnight run is pending |
| 6 | Daily news | **All-stories list live** (31 Dec 2026, 02:53 IST). Edition of 30 Dec 2026: 14 stories (5 main, 9 short), 32 questions and answers. Daily automation is **not complete**: no real sheet row has been read yet. AI writing and voice playback are off by the owner's choice. Automatic retrieval from Vision IAS is off: its terms need written permission. One quiz browser test timed out once in three runs on 31 Dec; cause not found |
| 6b | Briefing from Google Sheets | **Deployed** (31 Dec 2026, 02:03 IST) and tested with made-up rows only. Migration 0003 is applied. The real sheet was reached on 31 Dec 2026, 14:10 IST: sign-in, tab and headers passed, result `PENDING` because there was no usable row for that day. No real briefing has been read yet |
| 7 | Integration and handover | In progress. Import and question audit done 29 Dec 2026; owner checks below remain |

| Cloudflare checkpoint (`UPSC_CLOUDFLARE_MIGRATION.md`) | Status |
|---|---|
| 1 Local proof | **Done** |
| 2 Lock the live site | **Done** (28 Dec 2026). Access sends every signed-out or forged request to the login page; the owner has signed in |
| 3 Transfer and cutover | **Papers and progress live** (29 Dec 2026). All 1,166 values stored and read back; both originals can be rebuilt byte for byte. The laptop totals were all zero, so zeros were moved |

**Still to do:** (1) owner: sign in, open and answer one question, and check CPU errors in the dashboard while using it; (2) owner: phone test with the laptop off; (3) owner: Google setup in README, then check one real briefing. The midnight job ran with papers active on 31 Dec 2026 at 00:00 IST (`quiz ready, notes 0`, ten questions prepared). All three scheduled jobs have now fired live at least once; the 18:00 IST one first ran on 29 Dec (result `unchanged`).

## Question audit (29 Dec 2026)

- Private ledger, one row for each of 1,760 question numbers (11 Prelims GS I papers x 100, 33 Mains GS I-III papers x 20): `~/UPSC-2027-data/audit/question-ledger-2026-12-29.csv`. Numbers, pages and reasons only.
- Stored: 892 (569 Prelims, 323 Mains). 754 came from the Topicwise reader and the 78 verified questions: a second OCR confirmed 732 and 22 need a look by eye. 138 came from Geography clips. Not stored: 868.
- **Key error found and corrected:** 2025 Series A Q56 was C in the adapter; the UPSC key says D. The other 77 answers match the UPSC key.
- Geography clips: `pyq-adapter/geography-links.json` lists 138 clips tied to one exact paper by printed number, wording and page order. `intake.ts` `questionsOf` uses them only where the reader has a gap, never for a registered booklet. 18 more clips were not proven and stay held.
- `cloud:import` prints "Still to write: 0" on a repeated run even when values are waiting: it counts listed values as stored. The upload itself is right.

## Question bank (31 Dec 2026)

- **Live:** 44 papers, 1,760 questions (992 scored, 8 dropped, 100 provisional, 660 Mains), 339 page scans. Migration 0004 applied. D1 3.83 MB; KV about 533 MB of 1 GB.
- **Daily pool:** the same 569 five-subject questions in the same order. 530 can be scored (was 78). Held: 6 dropped (2020 Q27, Q52; 2021 Q80; 2022 Q61; 2023 Q34; 2024 Q57) and 33 from 2026 (provisional key).
- **How:** `bank_*` tables sit beside `source_*`. `bank_link` ties a quiz question to its original; `effectiveKey` in `worker/bank.ts` uses the imported key first and the bank only for a gap. Earlier attempts are never graded again. 2018 Q93 and Q94 have complete replacement pictures.
- **Key sources:** 2025 was compared with the PDF on upsc.gov.in. 2016–2024 are scans on ProfEra or Prepp; every letter was read and matches, but no copy on a UPSC site was found.
- **Explanations** were written by ChatGPT and not reviewed. They show only after an answer, never for dropped or provisional questions.
- **API:** `GET /api/bank`, `/api/bank/:paper`, `/api/bank/:paper/:page`, `POST /api/bank/check` (saves nothing; refuses an unanswered question of today's ten).
- **Commands:** `npm run bank:import` (dry run), `npm run bank:import -- --live` with `UPSC_SITE` set. Evidence: `~/UPSC-2027-data/bank/`. Backup from before the import: `~/UPSC-2027-data/backups/live-d1-2026-12-31T09-40-11-356Z.json`.
- When the final 2026 key is out, a new pack and review are needed. The importer only adds rows, so it stops on changed answers and will need a small update step.

## Import warning (updated 31 Dec 2026)

- The unindexed update in `cloud/store.ts` is fixed: it now uses the primary key. The bank import ran with it. `cloud:import` and `book:import -- --live` have not been run since, so do a dry run first.

## Commands (from project root)

- `npm install` — once
- `npm run dev` — API on http://127.0.0.1:4317 + Vite UI on http://127.0.0.1:5173 (Vite proxies `/api`)
- `npm run build` then `npm start` — built app and API together on http://127.0.0.1:4317
- Local (laptop) version: `npm run typecheck`, `npm test` (Vitest), `npm run test:e2e` (build + Playwright, desktop 1280 and mobile 390)
- Private data folder: `UPSC_DATA_DIR` (default `~/UPSC-2027-data`, must be outside the project). Holds `app.sqlite`, `papers.json`, `source-index.json`, `questions/*.json`, `papers/*.pdf`.

## Stable interfaces

- **Clock:** `shared/clock.ts` → `type Clock`, `systemClock`. Production uses `systemClock` only; tests pass a clock to `createApp({ clock, calendar, staticDir })` in `server/app.ts`. No request parameter can change the date.
- **Calendar config (single source, editable):** `config/exam-calendar.ts`, validated by Zod in `shared/calendarSchema.ts` (`SUBJECTS`, `parseExamCalendar`). Snapshot checked 28 Dec 2026; syllabus 2026 edition, provisional. Source URLs kept under `sources.dates` and `sources.syllabus`.
- **Date logic:** `shared/calendar.ts` → `dayInZone`, `dayNumber`, `daysBetween`, `oneMonthBefore` (clamped), `studyMode`, `computeToday`, `PLAN_MINUTES`.
- **Study modes:** `combined` → `prelims-revision` → `prelims-exam` → `mains-focus` → `mains-revision` → `mains-exam` → `completed`.
- **API:** `GET /api/today` (`Cache-Control: no-store`) → `{ day, zone, mode, prelimsDays, mainsDays, revisionStarts, minutes, prelims{date,state}, mains{date,state}, calendar{…sources} }`. Day counts never go below 0; `state` is `upcoming | today | completed`.
- **Routes (hash):** `#/current-affairs`, `#/book-notes`, `#/question-papers`, `#/progress` (default when empty/unknown). Defined in `src/routes.ts`.
- **UI pieces:** `src/useToday.ts` (refreshes on focus, visibility, online, pageshow and every 60 s), `src/useRoute.ts`, `src/components/SubjectFilter.tsx` (view filter only; must never reseed the quiz).

## Phase 2 — daily quiz

- **Candidate interface for Phase 3:** `CandidateSource` in `server/quiz/source.ts` → `load(): { candidates, skipped }`, `resolvePaper(file)`, `inputFolder`. Records must match `candidateSchema` and pass `realCandidateSchema` (`server/quiz/schema.ts`: year 2017–2026, `PRE_GS1`, booklet A–D, Q1–100, `pdfPage`, `sourcePageAvailable: true`, no TEST/SLOT tokens, no `requiresFigure` yet). Key is `{state:"verified",choice}`, `{state:"pending"}` or `{state:"withdrawn"}`. Interim implementation: `folderSource(dataDir)`.
- **Pool rules:** `buildPool` / `pickSet` in `server/quiz/pool.ts`. Stable order (year, number); duplicates and years mixing booklets rejected; withdrawn excluded; ten distinct items from `totals.pool_cursor`, cycling.
- **API** (all `no-store`): `GET /api/quiz` → `QuizState` (`empty | shortfall | ready | revealed | answered`, never content); `POST /api/quiz/reveal {day, slot}` → `RevealedItem` (no key before submit); `POST /api/quiz/answer {day, slot, choice}` → `AnswerResult {slot, selected, verdict, correctChoice, explanation:null}`; `GET /api/quiz/paper/:slot` → original PDF inside the papers folder. Errors: 400 bad input, 409 `stale-day | already-answered | previous-unanswered | not-revealed | no-set`. Types in `shared/quizTypes.ts`.
- **Storage** (`server/db.ts`): `totals` (shown, attempted, scored, correct, pool_cursor) and `quiz_slot` (today only). Stale rows deleted at startup and before each use; revealed count advances the cursor so unrevealed items come first next day.
- **Service:** `createQuizService({ db, source, clock, zone })` in `server/quiz/service.ts`; answers and totals update in one transaction.
- **Test doubles:** `tests/helpers/fixtures.ts` (`testItem`, `memorySource`) enter below the real validator; e2e servers in `tests/e2e/server.ts` use a disposable temp folder.

## PYQ adapter (local PDFs)

- **Setup:** `npm --prefix pyq-adapter install` once. Originals in `~/UPSC-Materials/PYQs`, or an absolute `PYQ_DIR` outside the project. Matched by size and checksum, not name.
- **Checks:** `npm --prefix pyq-adapter test`; `npm --prefix pyq-adapter run check -- "$HOME/UPSC-Materials/PYQs" --all` (counts only, no progress saved).
- **Library:** `createPaperLibrary({ folder, open?, dataDir?, ocr? })` in `server/papers/library.ts` holds one open bank; passed to `createApp({ papers })`. Types in `shared/paperTypes.ts` and `pyq-adapter/source.d.mts`.
- **Quiz source:** `CandidateSource.scans?: ScanSource` (`server/quiz/source.ts`). When connected it supplies the set in the adapter's order; otherwise `folderSource` records are used. `quiz_slot.item_json` keeps only position, pool version and source reference: no text, image or cue. An answered slot keeps its result until midnight.
- **API:** `GET /api/papers`, `POST /api/papers/retry {}`, `GET /api/papers/references`, `GET /api/papers/references/:index` (PNG), `GET /api/quiz/scan/:day/:slot` (PNG, opened questions only), `GET /api/progress` → `{shown, attempted, scored, correct}`. New quiz status `source-changed`; new error `503 scan-failed`. Slots stay 1–10 in this API (the adapter's own example is zero-based).
- **Rollover:** the existing SQLite transactions are used, not the optional `day.mjs`. `app.locals.expireDay` runs every second in `server/index.ts` and touches the database only when the IST date changes; every request checks too.
- **Privacy:** loopback host names only; Vite refuses `pyq-adapter` and its zip.

## Phase 3 — paper intake

- **Reader:** `createIntake({ folder, dataDir, bank, ocr?, workers? })` in `server/intake/intake.ts`, owned by `createPaperLibrary({ folder, dataDir })` as `library.intake`. Without `dataDir` only the 78 verified questions are used.
- **Pieces:** `words.ts` (PDF text layer, else local Tesseract `eng`/`hin`; language files come from npm packages, no network), `parse.ts` (`parsePaper`, `improve`), `topics.ts` (`tagTopic`), `keys.ts` (`readCover`, `readKey`, `agreedKey`), `manifest.ts` (Zod schemas). PDF opening and cropping: `pyq-adapter/pdf.mjs`.
- **Acceptance:** a question is used only if its number, the next number, options A–D in order and a clear subject are all found. Everything else is listed for review by page. Extra readings can add a question only through the same rules.
- **Private files in `UPSC_DATA_DIR`:** `papers.json` (registered PDFs, keys, chosen booklets; names relative to the papers folder) and `source-index.json` (numbers, page regions, subjects, marks, issues; no question text). Delete `source-index.json` to read again; raise `RULES` in `intake.ts` when reading rules change.
- **Keys:** used only for the exact year, `PRE_GS1` and booklet. Letters from a scanned key need two agreeing readings, otherwise that question stays pending. Withdrawn questions leave the pool.
- **Order:** the 78 verified questions first and unchanged, then other Prelims questions by year and number. One booklet per year; a registered paper replaces the compilation's year; 2025 cannot be replaced.
- **Quiz source change:** `ScanSource` is now `load`, `has(ref)`, `render(ref)`, `grade(ref, choice) → { key, official? }`, where `ref` is `{ index, version }`.
- **For Phase 4:** `library.intake.mainsReferences()` → `{ unit, year, paper, number, subjects, topic, marks, parts }[]`.
- **API:** `GET /api/papers/sources`, `POST /api/papers/{read, read/stop, register, unregister, booklet}`, `GET /api/papers/page?id=&page=` (PNG). `GET /api/papers` also returns `scored`, `unscored`, `scoredYears`.
- **UI:** `src/papers/SourceSetup.tsx`, inside Question Paper Notes.
- **Tests:** `tests/intake.test.ts`, `tests/e2e/setup.spec.ts`; synthetic PDFs from `tests/helpers/makePdf.ts`.
- **PDF.js advisory resolved:** `pdfjs-dist` 6.5.438 with `@napi-rs/canvas` 1.2.1. `npm audit` shows 0 issues in both packages. `npm --prefix pyq-adapter run check` now also fails if a scan renders blank.

## Cloudflare Step A — local Worker

- **Commands:** `npm run cloud:preview` (http://127.0.0.1:8787, synthetic papers, state in `.wrangler/preview`), `npm run test:worker`, `npm run test:cloud-e2e`, `npm run cloud:check` (production bundle, no upload), `npm run cloud:dry-run [-- --real] [--originals]` (counts and sizes only).
- **Worker:** `worker/app.ts` (same API paths and answers as Express), `worker/quiz.ts` (D1 quiz), `worker/scans.ts` (KV scans, checksum checked on every read), `worker/access.ts` (Access token: signature, issuer, audience, expiry, owner email). Shared rules still come from `shared/`, `config/` and `server/quiz/schema.ts`.
- **Entries:** `worker/index.ts` + `wrangler.jsonc` for production, no local sign-in code; `worker/local.ts` + `wrangler.local.jsonc` for the preview, loopback names only. Production refuses everyone until `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `OWNER_EMAIL` are set (`npm run cloud:owner`). `workers_dev` is on, `preview_urls` is off.
- **D1:** `migrations/0001_init.sql` → `totals`, `app_state`, `quiz_slot`, `source_version`, `source_item`, `source_scan`, `source_asset`. Changes are conditional batches, so repeats, two tabs and late requests cannot count twice.
- **KV:** `scan/<sha256>` and `original/<name>/<seq>-<sha256>` (pieces of at most 8 MiB). Values never change; the active set is one pointer in D1.
- **Import:** `cloud/bundle.ts` `buildBundle({ library, workDir, originals? })`; `cloud/store.ts` `planImport`, `stageImport` (resumable, 900 KV writes a day), `activateImport` (reads everything back first; activating an older version is the rollback), `withoutOriginals`, `carryTotals` (once, into an unused app). Scans are stored as WebP, quality 90.
- **Changed in the browser app:** wording and buttons only, when the API says `hosted`. Papers, keys and booklets are changed on the laptop and imported again.
- **Not carried over:** typed JSON questions (`questions/*.json`) and the "original paper" link that belongs to them. The laptop version has no study timer, so there is no study time to move.
- **Go back to the laptop version:** run `npm run dev` as before. Its database, PDFs and code path are unchanged. To clear the preview, delete `.wrangler/`.
- **Versions:** Wrangler is pinned to 4.172.1, the newest that runs on this laptop's Node 22.16.

## Cloudflare — phases 4 to 6 and live tools

- **Tables:** `migrations/0002_study_notes_news.sql` → `study_day`, `source_mains`, `book`, `book_page`, `book_text` (FTS5), `note`, `news`, `ai_day`, `job_run`.
- **Timer:** `worker/study.ts`. `POST /api/study {action: start|beat|stop, session}`; the server measures time, one session at a time, gaps over 90 s are not counted. `GET /api/study`. Browser side: `src/useStudy.ts`.
- **Notes:** `worker/notes.ts`. `GET /api/notes`, `POST /api/notes/prepare` (one topic per call), `POST /api/books/search {q}`, `GET /api/books/:ref/:page`, `GET /api/quiz/note/:day/:slot`. `checkNote` keeps a claim only if its page token exists, its quote is on that page and its words and numbers come from it.
- **News:** `worker/news.ts`. `GET|POST /api/news`. One edition (the newest) with every supplied story; no fixed count, only a 1 MB limit whose overflow is counted. A story is its article address, plus `sectionKey` for a short item on a shared page (`shared/stories.ts`). `merge` serves both `importEdition` (private file) and `publish` (sheet): adds only missing stories, never replaces a newer edition or a later edit, and an identical repeat writes nothing. Results are in `job_run` as `stories-private` and `stories-sheet`. Import: `scripts/news-import.ts`; the replaced edition is first copied to `backups/news-*.json`.
- **Stories from a sheet row:** `worker/stories.ts` `storiesFrom`. Needs `Source edition date: YYYY-MM-DD` (or article links that agree on one date), one heading per story, and one link in that section which column C also lists. Short items need their own headings under `Also in News`. Quiz, revision and historical sections are skipped. Unclear text changes no list and stays readable as the full briefing.
- **AI and playback for current affairs (off since 31 Dec 2026):** no job or screen calls them. `prepare`, `discuss`, `checkBrief` and `src/news/Player.tsx` are kept unused, so they can be switched on again.
- **Briefing (Google Sheets):** `worker/google.ts` (fixed sheet, sign-in, three GETs), `worker/briefingCheck.ts` (`checkRow`, `findRows`, `scan`, `factsFrom`), `worker/briefing.ts` (`sync`, `discuss`), `shared/visionLink.ts`, `shared/markdown.ts`, `src/news/BriefingPanel.tsx`. `GET /api/briefing`, `GET /api/briefing/:date`, `POST /api/briefing/refresh {}`, `POST /api/briefing/discuss {}`. Tables in `migrations/0003_briefings.sql`: `briefing`, `sheet_sync`, `security_event`. Secrets: `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`.
- **Why not keyless Google sign-in:** Cloudflare's federated credentials are in beta, need the account to be enabled and Wrangler 4.173+ (newer Node than this laptop), and Google's guide lists billing as a prerequisite.
- **AI:** `worker/ai.ts`, model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. The app stops itself at 8,000 of the 10,000 free neurons or 60 calls a day.
- **Jobs:** `worker/jobs.ts`. `GET /api/status` shows the last result of each job and AI use, never content.
- **Import:** `cloud/store.ts` counts the day's KV writes in D1, so repeated runs cannot pass 900 a day. `cloud/remote.ts` refuses real data until every address leads to the Access login and the owner has signed in once. Progress comes from a checked backup in `~/UPSC-2027-data/backups` and moves over once.
- **Live checks with invented facts (28 Dec 2026):** KV, D1 and Workers AI work; nine AI calls used about 264 neurons.
- **Measured on the real papers (28 Dec 2026, nothing sent):** 501 questions (78 scored), 253 Mains references, 653 reference scans; 1,166 KV values, 356.7 MB of 1 GB, of which originals 242,050,732 bytes in 29 pieces; database about 2 MB. Needs two days of free KV writes. Finished scans wait in `~/UPSC-2027-data/import-cache` (112 MB) and are removed when the import completes.
- Only live use can show: the 10 ms CPU limit, Access sign-in, a real scheduled run, phone use with the laptop off.

## Not yet built / blockers

- No books are supplied yet. Notes for questions outside the verified 78 search by a broad topic name only, so they will match less well.
- **Needs the owner:** official UPSC Prelims GS I keys for years other than 2025. The two PDFs hold only the 2025 key, so other years can be practised but not scored.
- Full local read on 28 Dec 2026 (about 25 minutes, other checks running too, about 2 GB memory at peak): 423 more Prelims questions can be practised (2016: 18, 2017: 50, 2018: 50, 2019: 52, 2020: 45, 2021: 60, 2022: 33, 2023: 51, 2024: 40, 2026: 24) and 253 Mains questions are ready as references. The real reading was done the same day with `npm run papers:read`.
- The rest is held for review, mostly because the subject was unclear or the scan was hard to read. No year is complete.
- The booklet letter was found for 2019, 2021 and 2023 (all A). For 2016, 2017, 2018, 2020, 2022, 2024 and 2026 the owner must pick it before a key can be used.
- Subject tags for the added questions come from a word list, not a person. In a check against the verified 2025 questions, 2 of 48 tagged questions had a different subject.
- CSAT, Prelims Paper II and GS IV are refused.
- JSON records that need a diagram are held back. Scanned questions show their diagrams as printed.
- Unseen-first rotation holds only while the papers, keys and booklet choices stay the same.
- Playwright pinned to 1.65.0 to match the Chromium already on this machine.
