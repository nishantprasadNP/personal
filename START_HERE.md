# UPSC 2027 • Build with Claude Code

This is a set of implementation instructions and wireframes. It contains no running app, book, answer key or imported question bank. Use one prompt per session. The seven phases are the build order. The finished site has exactly four main tabs.

## First run

1. Extract the whole ZIP. Open the **UPSC-2027** folder in your editor. You should see `CLAUDE.md`, `design` and `prompts` together. This is your project root. No starter repository is required.
2. With Claude Code installed and signed in, open a terminal in this folder and run `claude`. If you already have code, merge the instructions into that repository without overwriting its existing project rules.
3. Paste the first instruction below. Claude should read the named files, implement that phase locally, run checks, and stop. If a file mention does not resolve, use its literal path or paste the Markdown contents.
4. Inspect the result against the numbered wireframe, run the manual check, and fix failures before moving on. Start another Claude Code session in this same folder for the next phase. It can inspect the actual code and the short handoff in `BUILD_STATUS.md`.
5. Keep personal papers, books, news imports and the database outside the repository. The local app reads them. Do not attach your private library to a coding chat or include it in commits. The ₹0 goal applies to the running study app. Claude Code access is separate.

## Copy one instruction at a time

### 01 • Foundation
```text
Read @CLAUDE.md and @prompts/01-foundation.md. Inspect design/01.png. Implement Phase 1 here, run its checks, record the handoff and stop. Start from this folder even if it contains only the brief.
```

### 02 • Daily quiz
```text
Read @CLAUDE.md and @prompts/02-quiz.md. Inspect design/02.png and the existing Phase 1 code. Implement Phase 2, run its checks, update BUILD_STATUS.md and stop.
```

### 03 • Paper intake
```text
Read @CLAUDE.md and @prompts/03-papers.md. Inspect design/03.png and the existing quiz contracts. Implement Phase 3, run its checks, update BUILD_STATUS.md and stop.
```

### 04 • Book notes
```text
Read @CLAUDE.md and @prompts/04-notes.md. Inspect design/04.png and the existing paper reader. Implement Phase 4, test grounded and missing evidence, update BUILD_STATUS.md and stop.
```

### 05 • Progress and midnight
```text
Read @CLAUDE.md and @prompts/05-progress.md. Inspect design/05.png and the current database. Implement Phase 5, test rollover with a fake clock, update BUILD_STATUS.md and stop.
```

### 06 • Daily news
```text
Read @CLAUDE.md and @prompts/06-news.md. Inspect design/06.png and the Current Affairs tab. Implement Phase 6, validate locally without publishing or spending money, update BUILD_STATUS.md and stop.
```

### 07 • Integration and handover
```text
Read @CLAUDE.md and @prompts/07-release.md. Inspect design/07.png, the code and BUILD_STATUS.md. Complete Phase 7, fix regressions, run the release checks and report what still needs real-world validation. Do not simulate a successful live pilot.
```

## What you will need and when

| Phase | Needed for a real run | What can still be built without it |
|---|---|---|
| 1 | Local Node.js LTS and npm | No study material needed |
| 2 | An eligible set of ten MCQs and corresponding keys where available | Entire quiz flow with test-only tokens |
| 3 | Original 2017–2026 papers, one Prelims series per year, GS I–III Mains, official keys when published | Parsing, review and missing-file handling |
| 4 | The basic books you choose, editions and local PDF files | Page search and tests using harmless placeholders |
| 5 | An unchanged pool for predictable rotation | All tests with a temporary database and fake clock |
| 6 | A permitted Vision IAS input, a Cloudflare account for live scheduling, installed voices if available | Manual import, local preview and voice fallback |
| 7 | Your real device and study materials for private checks | Automatic regression tests and a seven-day checklist |

The wireframes use a dated snapshot, paraphrased paper examples and clearly marked test values. They describe expected behaviour without supplying study content. For a later YouTube integration, wait for your chosen channel. It never supplies facts for Daily Book Notes.

## If Claude gets stuck

```text
Stay in the current phase. Reproduce the failure with the smallest test-only example. Report the expected and actual result, fix the smallest cause and rerun that check plus earlier tests. Do not change a product rule, fabricate evidence, regenerate the project, expose local data or add a service to make the test pass. If access is genuinely missing, finish the independent work and identify the exact remaining dependency.
```

Official Claude Code references cover [project instructions](https://code.claude.com/docs/en/memory) and [file mentions](https://code.claude.com/docs/en/common-workflows). The project instructions also work when pasted manually.
