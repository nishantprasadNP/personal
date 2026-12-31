# Phase 7 of 7 · Check a complete study day

> **Current architecture (28 December 2026).** This note replaces conflicting hosting, storage and AI instructions below. Deployment to the owner's private Cloudflare Free account is authorised. "No required cloud connection" and the offline checks apply only to the laptop version. The real seven-day pilot is still done by the owner. Product behaviour, wording, scoring and privacy rules below still apply. Full instruction: `UPSC_CLOUDFLARE_MIGRATION.md`.

## Your role and starting point
Act as the developer responsible for integration, accessibility and final handover. Read CLAUDE.md, design/07.png, BUILD_STATUS.md and the actual code, scripts and tests. All four tabs should now exist. Finish the agreed behaviour and remove test content from production. Do not expand scope, redesign proven flows or deploy anything.

## Prerequisites and inputs
Use only the existing project and its Vitest and Playwright tools. Supply synthetic cases in a temporary test workspace with a separate database. Provide a short, owner-run local smoke test for private papers and books. Do not have the owner paste original papers, browser state or secret values into Claude. No clock override in production.

Example test harness inputs, never user defaults.

```json
{
  "clock":"2026-12-28T23:59:50+05:30",
  "eligiblePositions":12,
  "todayShown":7,
  "todayAttempted":6,
  "todayScored":5,
  "todayCorrect":4,
  "news":"previous-edition-offline",
  "voiceCount":0
}
```

## Walk through the experience
1. Launch a clean install from the documented commands. A blank library has zero progress, no seeded news and no demo MCQ. Confirm four main tabs, five subjects, correct IST calendar and no required cloud connection. Exercise keyboard navigation, 390px mobile and 1280px desktop layouts.
2. In a disposable profile load 12 eligible tokens, an unrelated page, a relevant evidence page and one matching Mains reference. Confirm the first set is 1–10. Viewing Daily Book Notes must not mark any MCQ as shown. Every supported bullet opens its page. Remove the book and confirm unsupported claims disappear. No Mains prompt appears in the quiz.
3. Complete a full simulated day with six correct, two incorrect and two pending. Expect 10 attempts, eight scored and 75% accuracy. Attempt an eleventh item. The app must keep the summary. Reload and confirm no extra counters. Check a second scenario with one item revealed and no response. It counts as shown only.
4. In a separate fresh profile run the sample seven-shown case. At 23:59:59 IST verify four out of five = 80%. Move forward one second. The next ten start with 8–12, then 1–5. Confirm totals survive, the previous response text is absent and the day timer is zero. A late answer from the old browser tab cannot mutate the new set.
5. Simulate the laptop being closed for three days. Reopen once. Expect one prepared set, no unattended active days and no stored backlog. Repeat a midnight call and open two tabs together. The set and aggregate counts must remain stable. For a pool of nine, show the missing-input message.
6. Simulate a late news source and no voices. The old publication date must remain visible with a readable transcript. Disconnect the network. Quiz, notes and progress must remain usable. The only external integration is the authorised news workflow. Opening a source link is an explicit user action.
7. Inspect outbound request destinations and the test database, logs, browser storage and distribution bundle for fixture markers, expired question data and credentials. Use a network block in tests to detect accidental external calls. Do not claim secure erasure of disk sectors. Run seven simulated day changes to confirm temporary data stays bounded. Never retain a real learner history to prove deletion.
8. Prioritise broken scoring, leaked data, lost progress or fabricated content over cosmetic changes. Reproduce a failure, fix the smallest cause and re-run affected tests and the full suite. Mark an unavailable dependency as skipped or blocked. Do not edit expected answers to match a bug.

## Required outputs
- A short README with local setup commands from a clean folder, source directory layout, book edition example, test commands, offline limits and optional cloud configuration. Show how to begin a study day and how to recover from missing sources without erasing totals.
- A local example environment file with names and blank secret values only, if configuration is needed. Verify private folders and data are excluded from version control. Do not copy a real .env file.
- An acceptance table in BUILD_STATUS.md, with case, expected, observed, status and any remaining dependency. A fixture run and a real-device test are separate rows.
- A simple seven-day pilot checklist for the owner. Day 1 check first launch. Day 2 compare a key and its series. Day 3 open a cited page. Day 4 check the midnight transition. Day 5 test offline mode. Day 6 check voices or captions. Day 7 verify totals, retained data and costs. Record pass/fail only, never the questions.

## Example honest report
```text
Example format only
Test                     Expected              Observed                  Status
Fixture accuracy         6 of 8 = 75%          <actual result>           <status>
Live scheduled news      New dated edition     <actual or missing access> <status>
Real seven-day pilot     Seven real sessions   <actual days completed>   <status>
```

Run all documented commands. Include actual results and the exact local start command in the final response. A simulated week validates the code path only. Do not report the real seven-day trial as complete unless it actually happened. Follow the CLAUDE.md handoff and stop.
