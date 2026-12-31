# Phase 1 of 7 · Website foundation

> **Current architecture (28 December 2026).** This note replaces conflicting hosting, storage and AI instructions below. The built site is served by one private Cloudflare Worker. `npm run dev` still runs the older laptop version. Product behaviour, wording, scoring and privacy rules below still apply. Full instruction: `UPSC_CLOUDFLARE_MIGRATION.md`.

## Your role and starting point
Act as the frontend and local application developer. Read CLAUDE.md. Inspect design/01.png, the project root, package files and any existing tests. This folder may contain only the prompt kit. Make a usable four-tab shell with the real countdowns and an honest first-run state. Do not build a question engine, news retrieval or AI in this phase.

## Prerequisites and stack
Check Node.js LTS, npm and whether the project already uses a package manager. Use React, Vite, TypeScript, plain CSS, Express, Zod and Vitest. Use Playwright for one navigation check. If no app exists, initialise it here without removing the prompt kit. Keep a single package.json and lockfile. A simple layout is src/ for React, server/ for Express, shared/ for the date logic and tests/ for checks. Do not add an external design system.

## Inputs
Use one editable, typed local configuration. This is the official calendar snapshot checked on 28 December 2026, not a hard-coded value for today. Verify any later revision only on the official links in CLAUDE.md. A later official notice takes precedence. The 2026 syllabus is provisional. Do not invent a 2027 notice or assume the initial calendar is final.

```json
{
  "zone": "Asia/Kolkata",
  "cycle": 2027,
  "notice": "2027-01-13",
  "applyBy": "2027-02-02",
  "prelims": "2027-05-23",
  "mains": "2027-08-20",
  "syllabusEdition": 2026,
  "provisional": true,
  "subjects": ["Geography","Polity","Economics","History","Environment"]
}
```

Keep a source URL with each official date group and syllabus edition. Expose a tiny local GET /api/today. Inject time in tests only. Do not accept query parameters that change the production clock.

## Screen and implementation
1. Start the local server and browser UI through one documented command. Bind to loopback. Proxy /api during Vite development. Verify a reload of a tab URL still works. Prefer four hash routes if the project has no router.
2. Render the app name, Indian date and the four navigation labels from CLAUDE.md. Open My Progress when no tab is selected. Example: a fresh visit shows zero study time, zero attempts and an em dash for accuracy. A click on Question Paper Notes displays the source setup message. Compact mobile labels News, Books, PYQs and Progress may shorten the four names. Supply the full accessible name for each. The back button returns to progress.
3. Compute calendar days using IST date parts. Build a UTC day number from those year/month/day parts for subtraction. Never divide the difference between the live instant and exam midnight and round. Example: just before midnight on the 22nd of May show one day to Prelims, on 23 May show “Exam today”, then “Completed”. Refresh on date change, focus and wake.
4. Calculate revision starts by subtracting one calendar month from each exam date. Clamp an invalid day to that month’s last day. Use the current phase label and dates, not a hard-coded count. On a revised exam date, recompute the boundary. Use the two exam days as their own states.
5. Put the 60-minute plan on the main panel with a 10/20/25/5 minute split. A row opens its tab. Show both countdowns and source status next to it. Keep My Progress at zero until Phase 5. No fictional streaks or progress.
6. Show genuine empty states in the other tabs, such as “Add a Prelims paper to begin”, “Connect a basic book and a past question”, and “No Vision IAS edition loaded”. Explain the next action with text until it actually works. No dead buttons.
7. In subject-aware views, support the five subjects and a clear-filter action. Filters affect which notes or news are visible. They never reseed the quiz. At 390px keep every tab reachable, no horizontal page scroll and visible focus. At 1280px use the desktop composition in the drawing.

## Expected output
Example GET /api/today result with the clock fixed to 2026-12-28 in India. Keep these fields or document an equivalent existing shape.

```json
{"day":"2026-12-28","zone":"Asia/Kolkata","mode":"combined","prelimsDays":146,"mainsDays":235,"revisionStarts":["2027-04-23","2027-07-20"],"minutes":[10,20,25,5]}
```

## Prove the result
Test the following with the sample configuration, independent of the date on the computer.

| Input instant or IST day | Expected |
|---|---|
| 2026-12-28 23:59 IST | 146 and 235 days |
| 2027-04-22T18:29:59Z | Combined study |
| 2027-04-22T18:30:00Z | Prelims revision begins |
| 2027-05-23 / 2027-05-24 | Exam today / Mains focus |
| 2027-07-20 / 2027-08-20 | Mains revision / exam today |
| 2027-08-21 | Both completed, no negative numbers |

Run build, typecheck, unit tests and the mobile/desktop navigation smoke test. Manually switch tabs with a keyboard and reopen the browser. Follow the shared report template and stop. A good handoff identifies the clock function, route names and local launch command.
