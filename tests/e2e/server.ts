// Test-only server: the built UI plus the API with a fixed clock (28 Dec 2026, noon IST),
// a disposable database and either no questions (E2E_MODE=empty) or ten TEST doubles.
// Production (server/index.ts) always uses the system clock and the private data folder.
import fs from "node:fs";
import path from "node:path";
import { examCalendar } from "../../config/exam-calendar.ts";
import { createApp } from "../../server/app.ts";
import { openDatabase } from "../../server/db.ts";
import { createPaperLibrary } from "../../server/papers/library.ts";
import { textLayer, type Ocr } from "../../server/intake/words.ts";
import { cover, testKey, testPaper } from "../helpers/makePdf.ts";
import { fakeBank } from "../helpers/fakeBank.ts";
import { testImage } from "../helpers/testImage.ts";
import { memorySource, tempDir, testItem } from "../helpers/fixtures.ts";

const port = Number(process.env.E2E_PORT ?? 4399);
const mode = process.env.E2E_MODE ?? "empty";
const dir = tempDir(`e2e-${mode}-${port}`);

// Slots 1–8 have a verified test key (B); 9–10 have no key yet.
const records = Array.from({ length: 10 }, (_, i) =>
  testItem(i + 1, i < 8 ? { state: "verified", choice: "B" } : { state: "pending" }, i === 0 ? {
    stem: "TEST_ONLY_STEM_01\n1. TEST statement one\n2. TEST statement two",
    table: [["TEST_COL_1", "TEST_COL_2"], ["TEST_CELL_1", "TEST_CELL_2"]],
    source: { year: 0, paper: "PRE_GS1", series: "A", number: 1, pdfPage: 3, file: "test-paper.pdf" },
  } : {}),
);
fs.mkdirSync(path.join(dir, "papers"));
fs.writeFileSync(path.join(dir, "papers", "test-paper.pdf"), "%PDF-1.4\n% TEST ONLY\n");

// "scan": a synthetic PYQ bank with labelled test images. "empty": the real importer on a missing folder.
// "setup": the real reader over synthetic PDFs that hold text, so no OCR engine is needed here.
function setupLibrary() {
  const pdfs = path.join(dir, "pyqs");
  const dataDir = path.join(dir, "data");
  fs.mkdirSync(pdfs);
  fs.mkdirSync(dataDir);
  const broken = (n: number) => (n === 9 ? { options: ["a", "b", "c"] } : {});
  fs.writeFileSync(path.join(pdfs, "test-2018-a.pdf"), testPaper(100, cover(), broken));
  fs.writeFileSync(path.join(pdfs, "test-2018-key.pdf"), testKey());
  fs.writeFileSync(path.join(pdfs, "test-2019-b.pdf"), testPaper(20, cover({ year: 2019, series: "B" })));
  const ocr = () => ({ read: (async (doc, page, box) => textLayer(doc, page, box)) as Ocr["read"], close: async () => {} });
  return createPaperLibrary({ folder: pdfs, dataDir, ocr, open: async () => fakeBank({ image: testImage }).bank });
}
const papers = mode === "setup" ? setupLibrary() : mode === "scan"
  ? createPaperLibrary({ folder: dir, open: async () => fakeBank({ image: testImage }).bank })
  : mode === "empty" ? createPaperLibrary({ folder: path.join(dir, "no-pyqs") }) : undefined;

createApp({
  papers,
  clock: () => new Date("2026-12-28T12:00:00+05:30"),
  calendar: examCalendar,
  staticDir: path.resolve("dist"),
  db: openDatabase(path.join(dir, "test.sqlite")),
  source: memorySource(mode === "fixture" ? records : [], path.join(dir, "papers")),
}).listen(port, "127.0.0.1");

const cleanup = () => { fs.rmSync(dir, { recursive: true, force: true }); process.exit(0); };
process.on("SIGTERM", cleanup);
process.on("SIGINT", cleanup);
