# Claude Code • Fix Current Affairs in the existing UPSC 2027 app

Implement and test this focused repair in the existing project. Read CLAUDE.md, BUILD_STATUS.md, prompts/06-news.md and the current Worker, validators, database queries, saved edition format, React card and player. Preserve the other tabs, latest working data, private Cloudflare Access, source rules, free tier and design. Work only on Current Affairs. Do not recreate the site, reset D1, reimport papers, add a new service or require Ollama.

## What I can see

The card shows “Last available edition” for 28 December 2026. “Pumped Hydro Storage in India” appears twice. Five facts are visible, the discussion was rejected as too short, and only one story appears. An earlier audit found no permitted automatic news fetch and an unsuccessful draft that later checks treated as unchanged. Inspect the current implementation before diagnosing what still applies.

## 1. Locate where the stories disappear

- Follow the flow from the authorised input through normalisation, storage, scheduled selection, the API response, the React state and player. Report how many distinct stories are present at each step for the selected edition. Log counts, dates and safe status codes only.
- Check whether the source supplies just one story, the importer overwrites a prior story, storage keeps a single item, a query returns only one row, a validator drops siblings, or the UI selects only the first result. Do not assume any one of these is the cause.
- Read the current D1 state with bounded indexed queries. If it is unavailable, retain the last usable edition and show the real error. Do not overwrite data with an empty result.

## 2. Show the full daily edition

- Reuse the existing data model wherever possible. Support the original plan of one main story and up to two related or short stories within the ten-minute slot. Choose distinct, relevant, sourced items from Geography, Polity, Economics, History and Environment. Never pad an edition or turn different bullets about one project into multiple stories.
- Support the original single-story record as an edition containing one story. Accept a batch in the existing private import flow, or accept one story at a time for the same edition without erasing the others. Deduplicate by actual article identity and date. Updating one story must not replace its siblings. Do not mix editions to hit three.
- Show each title only once, the actual publication date, subject, summary and its own article link. Make the second and third headlines visible and individually selectable. Reuse one player. Switching stories must stop the previous voice and load the new transcript. No redesign or new navigation tab.
- Use “Last available edition” with the real date when older than today in Asia/Kolkata. If just one story is available show that fact honestly. Do not label a date as current just because a scheduled check ran.

## 3. Make short, supported material playable

- Distinguish valid facts from a failed generated script. Inspect the actual rejection reason. Avoid imposing a minimum runtime that rejects a short, complete discussion. Never bypass evidence validation or add filler to reach a target length.
- For a supplied, reviewed script such as the edition below, validate the source, date and unique fact references. Map each Kabir reply to its corresponding fact. Play the provided lines directly without an AI call. These are original study summaries, not quotations from Vision IAS. Mark their origin accurately.
- For future authorised summaries, retain Workers AI for supported dialogue. If usable facts exist but a generated script fails, provide a separate “Listen to summary” mode. Use a neutral Asha prompt such as “What is the next point?” and let Kabir read only the accepted fact text. Label this as a read-aloud. When there is no reliable evidence, show the reason and ask for a correction. Keep unsupported content out of speech and captions.
- Use browser voices, speaker labels, captions and the existing animation. Play must start from a click. Support pause, resume, replay, one voice, no voice and leaving the tab. Provide readable text when audio is unavailable. Prevent duplicate speech on refresh.
- Keep a prior valid edition while a replacement is checked. An invalid story must not hide other accepted stories. Distinguish missing input, rejected evidence, voice errors, quota failures and successful publication. A rejected draft must not permanently block corrected input. Deduplicate successful unchanged items. Permit a bounded manual retry after a fix. Avoid AI calls on refresh or endless scheduled retries.

## 4. Prove the fix with the edition below

- This JSON is a one-time private input for the existing owner-only import flow. Adapt its field names to the real schema. Each exchange has one evidence ID, a neutral question and an original answer based on the linked article. Use the answer as the short summary fact. Keep the exchange and its source attached to that story. Do not feed answers from one story into another.
- Use the data for a private local preview. Never hard-code these headlines into production, commit the input, bundle this document in public assets, or treat the edition as a live feed. Preserve any newer edition. Use the genuine publication date 30 December 2026. Do not overwrite later stories, even if they are drafts.
- Test one, two and three stories, adding a third to two without replacing them, repeated import, a failed middle story, retry after correction, an older edition, the original five-fact record, voice fallback, reload and phone layout. For the supplied edition expect three distinct links and 15 supported exchanges across three stories. Verify each story has its own captioned playback. A synthetic playback test is separate from an actual audible device check.
- Run relevant unit, Worker and browser tests, typecheck and build. Run browser suites sequentially. Keep any earlier D1 quota protection in place. If the owner authorises a live release in the launch message, deploy only the tested repair to the existing private Worker and import this edition once if safe, authorised and newer than the active edition. If already present, merge only missing stories without losing later edits. Otherwise provide the exact local preview and private import steps. Do not publish the input outside the protected app.
- Preserve the 08:00 and 18:00 IST checks. Report what actually feeds them. Only use permitted Vision IAS material. If no authorised source is connected, retain the manual import and say “Waiting for a new briefing”. Do not build an unapproved scraper, change sharing, modify any ChatGPT automation, or connect to a private spreadsheet. This one-off import does not establish future automatic delivery.
- Return the verified cause, counts before and after, exact fixes, test results, actual deployed status, the date of the edition served, the status of automatic input and one phone check. If you cannot verify a result, mark it untested.

## Private study edition • 30 December 2026

One Environment lead and two shorter items from Economics and Polity. The date describes the source edition. Preserve reported proposals and historical findings as such.

```json
{
  "editionDate": "2026-12-30",
  "stories": [
    {
      "subject": "Environment",
      "title": "Why winter pollution can linger in North India",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/environment/el-nino-winter-air-pollution-north-india",
      "exchanges": [
        {
          "factId": "S1F1",
          "asha": "What does El Niño mean?",
          "kabir": "El Niño is the warm phase of a climate cycle in the tropical Pacific Ocean."
        },
        {
          "factId": "S1F2",
          "asha": "What did researchers compare?",
          "kabir": "The Council on Energy, Environment and Water compared January weather in northern India during past El Niño years with years when the Pacific cycle was neutral."
        },
        {
          "factId": "S1F3",
          "asha": "What pattern did they find?",
          "kabir": "The El Niño years in that comparison generally had colder, drier January weather and lighter winds."
        },
        {
          "factId": "S1F4",
          "asha": "Why would the wind matter for the air we breathe?",
          "kabir": "When winds slow down and the layer of air mixing near the ground becomes shallower, pollution can build up close to the ground."
        },
        {
          "factId": "S1F5",
          "asha": "What should we remember about the study?",
          "kabir": "The researchers looked at past winters. Predicting the weather for a specific day would require a separate forecast."
        }
      ]
    },
    {
      "subject": "Economics",
      "title": "What the GST amendment bills would change",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/economy/parliament-gst-amendment-bills-officer-powers-compliance",
      "exchanges": [
        {
          "factId": "S2F1",
          "asha": "What did Vision IAS report on 30 December?",
          "kabir": "Three bills proposed changes to the central, integrated and Union Territory Goods and Services Tax laws."
        },
        {
          "factId": "S2F2",
          "asha": "Were the proposals already law in that report?",
          "kabir": "The report said the bills still needed the President’s assent."
        },
        {
          "factId": "S2F3",
          "asha": "What would change for small tax demands?",
          "kabir": "The bills proposed a floor of ten thousand rupees for certain tax notices."
        },
        {
          "factId": "S2F4",
          "asha": "Who recommends changes to GST?",
          "kabir": "The GST Council, set up under Article 279A of the Constitution, recommended the changes covered in this report."
        },
        {
          "factId": "S2F5",
          "asha": "How is lawmaking power divided?",
          "kabir": "Article 246A gives GST lawmaking powers to Parliament and state legislatures. Parliament alone has that power for GST on interstate trade."
        }
      ]
    },
    {
      "subject": "Polity",
      "title": "Women’s representation and constituency boundaries",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/polity-and-governance/womens-reservation-50-percent-increase-legislature-seats",
      "exchanges": [
        {
          "factId": "S3F1",
          "asha": "Why are seat numbers in the news?",
          "kabir": "On 30 December, Vision IAS reported a legal challenge concerning the link between reserving seats for women and expanding the number of seats in legislatures."
        },
        {
          "factId": "S3F2",
          "asha": "What share of seats is involved?",
          "kabir": "The provision concerns one in three seats for women in the Lok Sabha and state legislative assemblies."
        },
        {
          "factId": "S3F3",
          "asha": "Does it cover seats already reserved for Scheduled Castes and Scheduled Tribes?",
          "kabir": "Yes. The provision sets aside one third of each community’s reserved seats for women from that community."
        },
        {
          "factId": "S3F4",
          "asha": "Which constitutional amendment should we remember?",
          "kabir": "The 106th Constitutional Amendment of 2023 added Articles 330A, 332A and 334A."
        },
        {
          "factId": "S3F5",
          "asha": "What does delimitation mean here?",
          "kabir": "Delimitation involves drawing the boundaries of electoral constituencies. The debate also concerns how seats are distributed among states."
        }
      ]
    }
  ]
}
```
