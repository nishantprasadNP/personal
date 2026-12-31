# UPSC 2027 — personal study app

The private online version runs on Cloudflare Free and does not need this laptop. The laptop version below is the recovery copy. See `BUILD_STATUS.md` for the current state.

## Laptop version

```sh
npm install
npm --prefix pyq-adapter install
npm run dev        # open http://127.0.0.1:5173
```

Keep your two original PYQ PDFs in `~/UPSC-Materials/PYQs`. The originals always stay on this laptop. If a file is added later, open Question Paper Notes and choose **Check again**.

## Past papers and answer keys

1. Open **Question Paper Notes → Past papers and answer keys** and choose **Read papers**. The scans are read on this laptop with local OCR. All years together took about 25 minutes in testing. It runs once, and can be stopped and continued.
2. To score a year other than 2025, download the official Prelims GS I answer key from UPSC, put the PDF in `~/UPSC-Materials/PYQs`, then choose **Add local PDF**. Pick the same year and booklet series as your paper, then **Read papers** again.
3. If a year shows **Choose booklet**, look at the scan and pick its letter only if you can see it. Without the right letter the answers stay "key pending".

Unclear questions are left out and listed under **Check**. Nothing is guessed.

The same reading can be started without a browser: `npm run papers:read`.

### Browse all past questions

In the online version, open Question Paper Notes and choose Browse all past questions. It has every Prelims GS I and Mains GS I–III question from 2016 to 2026. Practice there does not change My Progress. The explanations were written by ChatGPT, so check them against your books.

## Private online version

First set the address once in each Terminal window (yours is shown under **Workers & Pages → upsc-2027** in the Cloudflare dashboard):

```sh
export UPSC_SITE=https://upsc-2027.<your-name>.workers.dev
```

1. Turn on Cloudflare Access for the Worker (**Access → Protect this Worker behind Access → All traffic**), allowing only your own email.
2. `npm run cloud:owner` connects your sign-in. Then open the site and sign in.
3. `npm run cloud:import` sends your papers and progress. If it pauses at the free daily limit, run it again after 5:30 am the next day. The site changes only when everything has arrived and matches.

| Command | What it does | Touches live data |
|---|---|---|
| `npm run cloud:preview` | Preview on this laptop with made-up questions, http://127.0.0.1:8787 | No |
| `npm run cloud:dry-run -- --real --originals` | Counts and sizes of your papers | No |
| `npm run cloud:google -- "/path/key.json"` | Stores the Google key as Worker secrets | Settings only |
| `npm run news:import -- --file "/path/edition.json"` | Checks one reviewed news edition. `--preview` adds it on this laptop, `--live` to the site (needs `UPSC_SITE`) | Only with `--live` |
| `npm run cloud:check` | Builds the site without publishing | No |
| `npm run cloud:pilot` | Tiny live test with invented facts | Yes, invented only |
| `npx vite build && npx wrangler deploy` | Publishes the code | Code only |

### Daily briefing from Google Sheets

The site reads one Google Sheet, read only, at 08:00, 08:05, 08:15, 09:05, 09:15 and 18:00 India time, and stops for the day once today's row is saved. **Refresh Current Affairs** checks again (once a minute, 20 times a day).

1. In Google Cloud, make the project `upsc-2027-current-affairs`, switch on the **Google Sheets API** only, and make the service account `upsc-sheets-reader` with no roles.
2. Share the sheet with that account's email as **Viewer**. Keep general access **Restricted**.
3. Create one JSON key, then run `npm run cloud:google -- "/full/path/key.json"`. Delete the file afterwards.

For every story to appear in the list, the text in column B must look like this (column C lists every link, one per line):

```text
Source edition date: 2026-12-30
## Main articles
### Headline of the story
Short summary.
Source: https://visionias.in/current-affairs/news-today/...
## Also in News
Source: https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news
### GDP back series
Short summary.
```

To stop it: remove the account from the sheet's Share list, or delete the key in Google Cloud. Saved briefings stay.

### Add a book

```sh
npm run book:import -- --file "/full/path/book.pdf" --title "Title" --edition "Edition" --subject Polity
```

This only measures. Add `--live` to send it. `--printed-from 15` means that printed page 1 is PDF page 15. New papers or answer keys also need `papers:read` and then `cloud:import` on this laptop.

### Go back

- Broken site: `npx wrangler rollback`. Progress is not touched.
- Broken database: D1 keeps 7 days of history (`npx wrangler d1 time-travel info DB`). Ask before restoring, because it also removes newer answers.
- Laptop version: `npm run dev`. It keeps the totals from before the move and does not know newer online answers.

Exam dates live in `config/exam-calendar.ts`. If UPSC publishes a revised notice, update the dates there after checking the official link, then run `npm test`.

## Code backup on GitHub

GitHub holds the code only and must stay **private**. The site still runs on Cloudflare. Papers, books, answers (`UPSC_Bank/`, `pyq-adapter/quiz.json`, `UPSC_PYQ_Adapter.zip`), the study folder and all keys are left out, so keep your own backup of those. A fresh copy from GitHub needs them put back before the laptop version and all tests work.
