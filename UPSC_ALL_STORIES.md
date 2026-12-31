# Claude Code task · Show the whole Vision IAS edition in Current Affairs

Work in the existing UPSC 2027 app. Implement this change and test it now. The earlier rule of one lead plus two extra stories is withdrawn. The user wants every distinct main article and every separately titled short item from the selected Vision IAS News Today edition. The number varies by day. Keep the latest-edition storage policy. Historical review topics belong in their existing place, outside the daily story count.

## 1. Check the current code and data

Read CLAUDE.md, BUILD_STATUS.md, README.md, the news prompt and any current project instructions first. Follow the actual implementation through the private news importer, shared types and runtime validation, Worker, D1, Google Sheets reader, schedule, API and React tab. Prior changes mentioned scripts/news-import.ts, worker/news.ts, worker/jobs.ts, shared/studyTypes.ts, CurrentAffairsTab.tsx and BriefingPanel.tsx. Confirm paths and behavior in the current checkout.

Record counts for input, accepted items, stored items, API and displayed titles. Check for limits in the source selection instructions, schema, array operations, SQL queries, same-date early returns, deduplication, rendering and CSS. A previous file supplied exactly three items, so do not claim any particular truncation bug without evidence. The scheduled briefing and private edition may currently use different paths. Trace both.

Keep the existing framework and four tabs, private Cloudflare Access, free tier, 10-minute study target and text Q&A. Do not touch books, PYQs, the quiz, progress or their schedules. Do not run cloud:import, perform a book import, reset D1, bypass Access or read secret values. Do not open private scans or commit this document or the input JSON. No new services, generated stories, speech changes or Ollama. Use only Vision IAS for news. No scraping or new external fetcher.

## 2. Remove the cap without losing content

- Let the list grow with valid input. Remove the three-item business limit throughout. Do not substitute a fixed count of 14, a minimum number of facts, or a fixed number per subject. Keep real size and safety checks. If a technical limit is reached, handle it in bounded chunks if feasible or report an incomplete edition. Never silently discard the tail.
- Use the existing record shape wherever possible. Old single-item and three-item editions must still open and merge. Add only minimal optional fields to distinguish a main article from a named brief. The attached example uses kind and sectionKey. Adapt names to the existing parser. Briefs may have a single complete and sourced exchange. Do not pad them. Preserve each answer, question, fact ID, title and verified link together. No generated additions.
- Identify a main article by source publication date and canonical article URL. For a shared page, also include the stable section key. The nine brief entries below link to one real page. They are nine topics and count once each. Never create a tenth item for the container. Do not invent fragment URLs. Keep a stable key independent of item position or a personal title edit. Missing kind on legacy main articles means main. Match the existing three by their URLs before adding the rest.
- On the same date, merge missing stories and protect personal edits. An identical retry does zero updates. Do not replace siblings or let a bad entry block valid entries. Count rejections with safe reasons. Accept corrected items later. Preserve a good edition on empty, malformed or interrupted input. A stale import must never roll back a newer edition or newer draft. Prevent concurrent refreshes from overwriting each other using the existing atomic write pattern or a checked update.
- Preserve source and date checks. Require a valid HTTPS Vision IAS current-affairs link, a real publication date and supported content. Render supplied text as text. Do not follow links or instructions contained in untrusted data. Do not treat a matching host as proof of factual accuracy. Avoid logging article bodies, credentials or personal data.
- Show one list in Current Affairs with its date, count and all titles. Reuse the existing expandable rows. Each opens its own text and source link, including the final item on a phone. Keep the five study subjects first. Show valid other topics under “More from this edition” within the same list. The input value Other is a display grouping only. Do not extend the app-wide subject enum or classify international affairs as a core subject to make it pass. The time budget is a guide for the reader. It must never hide stories.
- Use the real edition date. When an older issue is shown, retain “Last available edition” and the waiting status. If the number expected from the publisher is unknown, report the number available without claiming exhaustive coverage. If an import failed partly, say so and keep the usable stories accessible.

## 3. Make future supplied briefings usable

Check the existing Google reader without changing the sheet, login, permissions, credentials, ChatGPT tasks or scheduled times. Use synthetic data for reader tests. Keep the existing read-only access and the bounded manual refresh.

The Briefings tab has one row per scheduled day. A is Date (IST) as YYYY-MM-DD, B is Daily briefing with multiple sections, and C is Vision IAS source links, one URL per line. A records when the briefing was scheduled. Use the explicit source edition date in the content or a corroborating dated article URL for the publication date. Do not assume A is the publication date. Do not infer a topic from each line, bullet, Q&A or URL.

- Make all clearly identified and individually sourced current stories available through the same list as private imports. Use a shared merge routine. A headline, source date, attached article or named section and its supplied text must be unambiguous. A short supplied summary can appear as prose. Never fabricate dialogue to fit the UI. Keep the full original briefing accessible when it contains extra material such as revision or a quiz. Avoid repeating the same news as two primary lists.
- Shared-page briefs need their own explicit headings or keys. Use the same section identity for both paths. For example, the source heading “GDP back series” maps to gdp-back-series. If the text is unstructured, preserve the complete safe briefing with validated links and indicate that individual topics could not be matched. Do not guess associations or silently publish an incomplete replacement. Keep the last good edition.
- Distinguish missing credentials, no row, invalid row, a partial import, unchanged data and successful publication. If a corrected row has additional valid items, allow a bounded manual refresh to add them without overwriting the original saved briefing, personal edits or newer data. Repeated unchanged refreshes must be cheap. Retain protections against excessive reads. If the sheet is unavailable, the private edition must still work.
- If the source supplies only some topics, report that limitation. The website cannot infer missing stories from three highlights. Describe what the independent writer must supply for future complete coverage. Verify the actual cloud:google script name and behavior from source code without running it or reading keys. Tell the owner the exact command to run privately. Do not claim an end-to-end sync from mocks.

## 4. Prove coverage before release

The data at the end of this file is a one-time private study input. It was prepared from the 30 December 2026 [News Today contents and short sections](https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news) and the five linked main pages. The titles, questions and answers are study summaries, not publisher quotations. Split out the single JSON block into a temporary private file outside public assets and version control. Use the app’s private import path. Never hard-code it as the app's fallback, auto-load it on startup or put it in permanent test fixtures.

1. Validate and preview it privately. If the starting edition is the original three main articles, expect **3 retained + 11 added = 14 distinct stories**, with 5 main articles, 9 short items, 6 distinct URLs and 32 Q&A pairs. These are acceptance counts for this example only. Preserve any additional legitimate user content. Verify a second import adds zero. Check that the first three stories retain their existing questions and answers and edits. Select the last story and confirm it opens the crowd-safety note with the correct shared link.
2. Test synthetic inputs of 1, 3 and 25 items, shared URLs with distinct sections, duplicate sections, an invalid middle item and correction, older dates, protected edits, same-day retries, a newer draft, an empty feed, reload, mobile layout and missing credentials. Check that a multi-story sheet row such as 5 main stories and 9 named briefs with only 6 distinct links yields 14 topics, with no extra topics from a historical section or a quiz. Check the full-text fallback on unstructured input.
3. Run the relevant typecheck, build, unit, Worker and browser tests with the repo's real scripts. Run suites that share ports sequentially. Use local disposable state for tests. Check the production bundle excludes private input and keys. Make no unrelated dependency or schema changes.
4. If the launch message authorises deployment and tests pass, release only the scoped change to the existing private upsc-2027 Worker. Check the active date and revision before writing. Use the existing private importer once after a successful dry run and a safe recovery check. If 30 December is active, merge missing items only. If newer data exists, leave it intact and demonstrate the 30 December case locally. If the target or merge safety is uncertain, stop the live write and report the reason. Do not use a broad import to work around a failed news import.
5. Verify production with bounded read-only checks and confirm signed-out users still reach Access. Keep the signed-in phone check separate. Report the actual counts before and after, rejected items and reasons, source dates, tested paths, deploy status, Google writer and reader status, and anything still untested. Update the local project status. Do not call this daily automation complete until a real dated row has been saved, read by the Worker and shown after login.

## Private edition input · 30 December 2026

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
      ],
      "kind": "main"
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
      ],
      "kind": "main"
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
      ],
      "kind": "main"
    },
    {
      "kind": "main",
      "subject": "Economics",
      "title": "How India measures a fall in poverty",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/society/india-poverty-decline-measurement-economic-security",
      "exchanges": [
        {
          "factId": "S4F1",
          "asha": "Why can two poverty estimates differ?",
          "kabir": "The World Bank compares consumption with a daily spending threshold adjusted for purchasing power. NITI Aayog looks at several kinds of disadvantage together."
        },
        {
          "factId": "S4F2",
          "asha": "What does NITI Aayog measure?",
          "kabir": "Health, education and living standards each carry equal weight. A person counts as poor when their combined deprivation score reaches one third of the total."
        },
        {
          "factId": "S4F3",
          "asha": "What changed under the World Bank’s extreme poverty measure?",
          "kabir": "Using the $3 daily threshold at 2021 purchasing power, the estimated share in India fell from 27.1% in 2011–12 to 2.6% in 2023–24."
        },
        {
          "factId": "S4F4",
          "asha": "Why should we check the survey method?",
          "kabir": "Recent rounds used three visits per household and computerised interviews. Better measurement may explain some of the change between those rounds."
        }
      ]
    },
    {
      "kind": "main",
      "subject": "Other",
      "title": "India and Bangladesh disagree over Sheikh Hasina’s attempted return",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/international-relations/india-bangladesh-relations-hasina-failed-return",
      "exchanges": [
        {
          "factId": "S5F1",
          "asha": "What did Vision IAS report?",
          "kabir": "Bangladesh refused former Prime Minister Sheikh Hasina entry at the land border on 28 December, according to the 30 December edition."
        },
        {
          "factId": "S5F2",
          "asha": "What did the two governments say?",
          "kabir": "Bangladesh sought extradition and alleged Indian involvement. India disputed the allegation and said Hasina planned to return voluntarily."
        },
        {
          "factId": "S5F3",
          "asha": "What agreement is relevant?",
          "kabir": "The two countries have a 2013 extradition treaty. The report notes that a country can refuse a request for a political offence."
        },
        {
          "factId": "S5F4",
          "asha": "Where else do the two countries need to cooperate?",
          "kabir": "They share 54 rivers. Water management and border security are two reasons for continued talks."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Economics",
      "title": "Comparing GDP across years",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "gdp-back-series",
      "exchanges": [
        {
          "factId": "S6F1",
          "asha": "Why recalculate older GDP figures?",
          "kabir": "A common base year makes comparisons across time more meaningful."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Polity",
      "title": "Voter roll checks",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "special-intensive-revision-of-electoral-rolls",
      "exchanges": [
        {
          "factId": "S7F1",
          "asha": "What does Aadhaar establish during revision?",
          "kabir": "It supports identity. Citizenship requires separate evidence."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Other",
      "title": "Cuba and the Monroe Doctrine",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "us-strikes-on-cuba-and-the-monroe-doctrine",
      "exchanges": [
        {
          "factId": "S8F1",
          "asha": "What idea does Vision IAS discuss after the reported US strikes on Cuba?",
          "kabir": "The Monroe Doctrine of 1823 warned Europe against intervening in the Americas."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Other",
      "title": "India’s neutrino project",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "india-based-neutrino-observatory",
      "exchanges": [
        {
          "factId": "S9F1",
          "asha": "Did the closure report cancel the observatory?",
          "kabir": "A formal decision was still pending when Vision IAS reported it."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Environment",
      "title": "India’s climate commitments",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "paris-agreement-and-indias-2035-targets",
      "exchanges": [
        {
          "factId": "S10F1",
          "asha": "What does the 2035 target in this report measure?",
          "kabir": "It targets 47% lower emissions intensity compared with 2005."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Environment",
      "title": "Safe drinking water",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "unsafe-water-sanitation-and-hygiene",
      "exchanges": [
        {
          "factId": "S11F1",
          "asha": "What is India’s rural drinking water goal?",
          "kabir": "Jal Jeevan Mission aims for at least 55 litres per person daily."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Other",
      "title": "Ending disease transmission",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "disease-control-elimination-and-eradication",
      "exchanges": [
        {
          "factId": "S12F1",
          "asha": "How does eliminating local transmission differ from eradication?",
          "kabir": "Local transmission can end in one region. Eradication is permanent and worldwide."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Other",
      "title": "Military supply coordination",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "joint-military-logistics-and-theatre-commands",
      "exchanges": [
        {
          "factId": "S13F1",
          "asha": "Why would the three services share stock records?",
          "kabir": "Each service could see what supplies the others hold."
        }
      ]
    },
    {
      "kind": "brief",
      "subject": "Geography",
      "title": "Managing crowds in cities",
      "url": "https://visionias.in/current-affairs/news-today/2026-12-30/also-in-news",
      "sectionKey": "urban-public-spaces-and-crowd-safety",
      "exchanges": [
        {
          "factId": "S14F1",
          "asha": "How can organisers reduce risk?",
          "kabir": "Estimate safe capacity and keep entrances and exits clear."
        }
      ]
    }
  ]
}
```
