// TEST DOUBLES ONLY. These records use TEST_/SLOT_ tokens and year 0 so they can never pass
// the real-source validator. They enter below it, through `memorySource`.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { candidateSchema, type Candidate } from "../../server/quiz/schema.ts";
import { resolveInside, type CandidateSource } from "../../server/quiz/source.ts";

type Key = Candidate["key"];

export function testItem(n: number, key: Key = { state: "verified", choice: "B" }, extra: Partial<Candidate> = {}): Candidate {
  const nn = String(n).padStart(2, "0");
  return candidateSchema.parse({
    source: { year: 0, paper: "PRE_GS1", series: "A", number: n, pdfPage: 3 },
    subjects: ["Polity"],
    stem: `TEST_ONLY_STEM_${nn}`,
    options: { A: `SLOT_A_${nn}`, B: `SLOT_B_${nn}`, C: `SLOT_C_${nn}`, D: `SLOT_D_${nn}` },
    key,
    sourcePageAvailable: true,
    ...extra,
  });
}

export const testItems = (count: number, key?: Key) => Array.from({ length: count }, (_, i) => testItem(i + 1, key));

/** In-memory source for tests. `records` can be replaced to simulate a changed source. */
export function memorySource(records: Candidate[], papersDir?: string): CandidateSource & { records: Candidate[] } {
  return {
    records,
    inputFolder: "(test source)",
    load() {
      return { candidates: this.records.map((r) => candidateSchema.parse(r)), skipped: 0 };
    },
    resolvePaper: (file) => (papersDir ? resolveInside(papersDir, file) : null),
  };
}

/** Fresh disposable folder outside the project, for a test database or files. */
export const tempDir = (label: string) => fs.mkdtempSync(path.join(os.tmpdir(), `upsc-test-${label}-`));
