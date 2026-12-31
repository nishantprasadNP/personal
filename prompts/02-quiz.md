# Phase 2 of 7 · Ten Prelims MCQs

> **Current architecture (28 December 2026).** This note replaces conflicting hosting, storage and AI instructions below. Live quiz state and totals are in D1 (`worker/quiz.ts`), changed only by conditional atomic batches. The rules, counts and wording below are unchanged. Product behaviour, wording, scoring and privacy rules below still apply. Full instruction: `UPSC_CLOUDFLARE_MIGRATION.md`.

## Your role and starting point
Act as the developer responsible for question display, attempts and scoring. Inspect CLAUDE.md, design/02.png, the existing clock, the Question Paper Notes tab and tests. The shell already works. Create one complete daily quiz with a small input interface that Phase 3 can populate. Keep the same 25-minute allocation. No essay editor and no generative answers.

## Prerequisites and stack
Continue React, Express and TypeScript. Add better-sqlite3 on the server and Zod at the input boundary. Use a disposable SQLite file in tests. Define one function to request eligible candidates from a local source. Until the paper reader exists, accept supplied structured records in a private local folder. If absent, show a real empty state. Do not require manual entry of all ten years.

## Input shape
The following record is a **test double**. Strings beginning with TEST or SLOT, example keys and year 0 are never allowed in production data. Test doubles enter below the real-source validator. Actual Prelims records must have a source year in range, the correct paper and booklet, original question number and visible source page.

```json
{
  "source":{"year":0,"paper":"PRE_GS1","series":"A","number":1,"pdfPage":3},
  "subjects":["Polity"],
  "stem":"TEST_ONLY_STEM_01",
  "options":{"A":"SLOT_A","B":"SLOT_B","C":"SLOT_C","D":"SLOT_D"},
  "key":{"state":"verified","choice":"B"},
  "sourcePageAvailable":true
}
```

The server establishes key status from an official key match. Never accept the learner’s claimed key or their score. If a key is missing, represent it as `{"state":"pending"}`. Use `{"state":"withdrawn"}` for a dropped item. A known dropped item may be omitted from new selection. If it was already served, never score it.

## Implementation and screen
1. Ask for exactly ten distinct eligible Prelims items. Reject duplicates inside a set. A nine-item pool gives “9 of 10 questions available. Add another eligible paper.” Do not start a partial set without a change to the product rule. A full set stays fixed for the IST day.
2. Render “Start today’s 10” before first reveal. Loading the tab or generating book notes must not consume a question. On explicit start, show a single item with position, paper/year, booklet and source number. Preserve original statement order, tables and maps. A missing essential diagram blocks this item at intake. Treat the example on design/02.png as a paraphrase for layout only.
3. Use a keyboard-operable radio group labeled A–D, a disabled submit until selection, and a source-page control. Before submit, keep the key, verdict, future stems, hidden explanations and next answers out of the HTML, the accessibility tree and the API reply.
4. Saving an answer once should lock the choice. Example: select A, switch to B, then submit. It records B once. With the test key above return “Correct”. A second identical POST returns the original verdict without increasing the totals. A conflicting later choice returns the saved attempt or a conflict and never changes it.
5. For a verified item, reveal the official answer after submit. Show a brief book-backed explanation where available. Until Phase 4 or if no book supports it, say “Book explanation unavailable” and offer the original paper. Hide direct answer and option-specific note details before the attempt. Missing keys show “Official key pending” and have no effect on scored accuracy.
6. Next explicitly reveals the next item. Reopening a previously revealed item must not increase shown count. On question 10 replace Next with “View summary”. Show attempted, scored, correct and pending separately. No eleventh question and no auto-generated extras. Reloading resumes the same item and state.
7. Store only the current day’s slots and cumulative totals. Give all mutations the current IST day and slot, check the server day and reject stale submissions before writing. Use one transaction for an answer and its aggregate updates. Return Cache-Control: no-store. Remove stale daily rows on startup and before use from this phase onward. Phase 5 adds the full rollover scheduler.

## Expected output and example local API contract
Keep names consistent with the actual repo. The sequence below shows the test double after it enters a valid set.

```text
GET  /api/quiz                -> {day, status:"ready", size:10, shown:0}
POST /api/quiz/reveal         <- {day, slot:1}
                              -> {day, slot:1, size:10, source, stem, options}
POST /api/quiz/answer         <- {day, slot:1, choice:"B"}
                              -> {slot:1, verdict:"correct", correctChoice:"B", explanation:null}
GET  /api/quiz                -> {day, status:"answered", slot:1, selected:"B", verdict:"correct"}
```

## Prove the result
Run unit tests for missing/withdrawn keys, invalid option E, repeated reveals, double submits, wrong booklet, restart, stale dates and zero scored answers. In Playwright, finish a synthetic 10 with six right, two wrong and two pending. Expect attempted = 10, scored = 8, correct = 6 and accuracy = 75%. Confirm zero answer leaks in the pre-submit payload. Reload midway. Confirm no prior-day review archive exists. Follow CLAUDE.md and stop. Identify the candidate interface Phase 3 must implement.
