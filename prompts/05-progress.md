# Phase 5 of 7 · Progress and midnight cleanup

> **Current architecture (28 December 2026).** This note replaces conflicting hosting, storage and AI instructions below. The timer, active days and totals are in D1 (`worker/study.ts`). Midnight work runs from a Cron schedule and again on the first request of a day (`worker/jobs.ts`). No laptop process is needed. Product behaviour, wording, scoring and privacy rules below still apply. Full instruction: `UPSC_CLOUDFLARE_MIGRATION.md`.

## Your role and starting point
Act as the developer responsible for local state. Read CLAUDE.md, design/05.png, the date helper, quiz handlers and note storage. A user who studies for part of a day must be able to resume. The following day must have a fresh working set without preserving yesterday’s individual records. Reuse the current server and SQLite.

## Prerequisites and stack
The server clock and transaction-safe answer path from Phases 1 and 2 must be available. Confirm the Phase 3 reader can regenerate a stable order and Phase 4 notes are scoped to a date. Use the existing TypeScript server, better-sqlite3, Vitest and Playwright. Do not add a job service.

## Inputs and storage contract
Use the server’s IST date. Keep the small cumulative counters below, separate from current-day data. Test values are illustrative. Use integers for seconds. An equivalent existing schema is fine.

```json
{
  "totals":{"activeDays":4,"studySeconds":9300,"shown":7,"attempted":6,"scored":5,"correct":4},
  "today":{"day":"2026-12-28","countedActive":true,"sessionSeconds":2100,"slots":10,"revealed":7,"attempted":6}
}
```

Totals include today exactly once. Derive accuracy as correct / scored, never correct / attempted. An unscored attempt still counts as an attempt. For the sample, show four active days, 155 cumulative minutes, six attempted, 80% accuracy and 35/60 minutes today. If scored is zero show an em dash and “No verified results yet”.

## Implement in order
1. In My Progress show the study timer with Start, Pause and Resume, both countdowns, active day count, overall minutes, attempts and accuracy. Track only deliberately timed study. Pause on hidden tab or sleep, reconcile on return and avoid counting idle nights. Count an active day once when actual timed study or a submitted attempt occurs. A background refresh alone never counts.
2. Fix the eligible order from Phase 3. Build the next ten from the cumulative number of questions shown. For an unchanged pool of N unique eligible questions with N at least 10, use zero-based index (shown + offset) modulo N for offset 0 through 9. Calculate this only when creating the set. Do not reconstruct today from a changing shown total on every request.
3. Advance shown once when the learner explicitly opens the next sequential item. An item revealed but unanswered counts as seen. Unopened slots remain eligible. A refreshed item, opening a book note, restarting the server or a duplicate request never advances the count. Preserve only the active day’s position until the date changes.
4. Create one shared rollover routine. Run it at 00:00 IST while awake, on startup, before reading or changing daily data, and on resume. Reject an old-day answer. Do not let two tabs run cleanup or allocate the same set twice. Use a local date check and short SQLite transactions. No extra scheduler service.
5. When the date changes, clear the previous day’s slot records, source references, answer choices, answer keys copied into the set, explanations, attempts, temporary notes, raw question text and per-item IDs. Reset live UI state. Do not write a past-day archive. Do not delete the original books, papers, keys, registry, book-only index or cumulative counters.
6. Fill the one new set promptly on the laptop. Only one date can be active. Keep heavy parsing outside a long database lock. Never restore stale data as a fallback. If inputs are missing after cleanup, show “Add your papers to prepare today’s 10” and retry when available. Discard a late note-generation result from the previous day. Do not produce a week of content or a backlog for missed days.
7. Leave only totals as lasting learner history. No last-seen IDs, per-question hashes, topic-attempt history, lists of past answers, hidden caches, old-note exports or dated activity log. Logical deletion of app records is the goal. Do not claim forensic data erasure. Inspect the application’s storage, not the learner’s unrelated folders.

## Worked rotation examples
Use a disposable pool with tokens 1–12, ordered as written. These numbers illustrate positions, not UPSC question numbers.

| Scenario | Expected outcome |
|---|---|
| Start day A, total shown 0 | Prepare slots 1–10. Total shown stays 0. |
| Reveal 1–7, answer 1–6 and refresh 7 | Shown = 7, attempted = 6, same seventh slot |
| Midnight with that incomplete day | New set 8,9,10,11,12,1,2,3,4,5. Slots 1–5 are revision after all unseen items. |
| App closed for three days before opening any new item | Prepare the same next ten once. No skipped questions or extra active days. |
| Pool contains only nine | Show shortage. Never repeat a question within the same set. |
| Source order changes | Explain that unseen-first is guaranteed only within an unchanged pool. Do not add a history table to compensate. |

## Expected output and verification
Return an aggregate GET /api/progress payload such as `{"todaySeconds":2100,"allMinutes":155,"activeDays":4,"attempted":6,"scored":5,"correct":4,"accuracyPct":80}`. Include no question content. Older tabs should refresh safely on a stale-day response.

Test 23:59:59 to 00:00:00 IST with an injected clock, two simultaneous tabs, a restart during cleanup, an absent paper, a late writer and a stale POST. Check yesterday’s unique test marker is absent from live database rows and client storage. Confirm unchanged PDFs and totals. A repeated source question during revision is freshly read, never a recovered attempt. Give the shared handoff and stop.
