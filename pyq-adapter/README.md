# UPSC 2027  /  Local PYQ adapter

Use this folder alongside your existing website. It contains the importer, a ten-question practice preview, and integration instructions for Claude Code. Both original PDFs stay on your computer.

## Set up on your Mac

1. Put the unzipped `pyq-adapter` folder in your project root, alongside `CLAUDE.md`. Keep it out of `public` and `src`.
2. Open Terminal and run the following commands.

```sh
mkdir -p "$HOME/UPSC-Materials/PYQs"
open "$HOME/UPSC-Materials/PYQs"
```

3. Put the two unchanged PDFs directly in the Finder folder that opens. The names can include suffixes like (1) or (2). If they are already in another private folder, point PYQ_DIR there instead of copying them. Keep the originals outside your repository and any cloud-synced directory.
4. In the project root, use Node 24 and npm. To try the preview separately, run these commands.

```sh
npm --prefix pyq-adapter install
npm --prefix pyq-adapter test
npm --prefix pyq-adapter run check
npm --prefix pyq-adapter run preview
```

Open the local address printed by the last command. It uses a separate port. Click **Start practice** for ten MCQs or **Browse source scans** for individual clips and full pages. Stop with Control+C. This preview is a test. Its results are held in memory, reset on restart and never sent to My Progress. It does not require Ollama, a Cloudflare account or any AI key.

To set an alternative folder for this Terminal session, run the following before the check or preview, replacing the path with your actual one.

```sh
export PYQ_DIR="$HOME/Documents/UPSC-Materials/PYQs"
```

## Connect your website

From the existing project root, give Claude Code this instruction.

> Read @pyq-adapter/INTEGRATE.md and the current project status. Integrate these two local PDFs into Question Paper Notes and My Progress. Reuse working code and preserve my existing four tabs. Run the checks, then show me exactly how to open the result. Stop before book processing or cloud deployment.

## Coverage

| Input | Indexed for review | Scored |
| --- | --- | --- |
| Geography, 49 pages | 160 Prelims clips and 130 Mains clips | 17 matched 2025 questions |
| Topicwise, 1,097 pages | 249 distinct Prelims and 114 Mains GS I–III source pages | 78 selected 2025 questions |
| Both | 290 clips and 363 page references, with overlap | 78 unique MCQs |

The same 17 Geography items appear in the Topicwise source. The app prefers the Geography clip where available. The 78 selected questions cover Geography (16), Polity (15), Economics (18), History (15) and Environment (14). Subject labels and revision prompts are study aids. The question scans and official answers are separate.

The Geography clips have no reliable printed year on most pages. Their year stays unknown unless matched. The topic compilation contains 2016–2026 source pages. Page headers are navigation hints. A single scan may include rough work, unrelated subjects or the continuation of another question. Some scans are unclassified. Only the reviewed question regions enter the graded quiz. The reference counts measure clips and pages, not unique questions.

The answer table in the Topicwise PDF is on page 1085. See [UPSC 2025 Prelims GS I, Series A, page 1](https://www.upsc.gov.in/uploads/2026/05/AnsKeyCivilServicesP-Exam-2025-GeneralStudies-I-130526-1.pdf). No answers were inferred from nearby text, language models or coaching sites. Additional years need verified question boundaries, the correct booklet series and the matching official UPSC answer key before they can be scored.

At ten per day the first repeat is the ninth question on day eight if all earlier questions were opened. If you stop after three questions, the next day starts at the fourth. This works with a stable pool and one cumulative shown count.

## If a file is missing

- The adapter recognizes the two specific files by size and checksum. Renamed copies work. Resaved, recompressed or modified files are not silently accepted. Use your original downloads.
- The expected byte sizes are 24,196,230 for Geography and 217,854,502 for Topicwise. Check your folder with `ls -l "$HOME/UPSC-Materials/PYQs"`.
- A Geography-only run gives 17 items. A Topicwise-only run gives 78. Other PDFs are ignored. The first scan can take a few seconds on a laptop.
- To exercise every graded crop, use `npm --prefix pyq-adapter run check -- "$HOME/UPSC-Materials/PYQs" --all`. The check does not record attempts.
- The preview contains no user accounts and only listens on 127.0.0.1. Keep this private. Never upload this folder, the papers, or your progress database to a public server.
