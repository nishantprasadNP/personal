// TEST DOUBLE ONLY. A synthetic PYQ bank: every key is B, scans are blank test images.
import type { PaperBank } from "../../pyq-adapter/source.mjs";

const SUBJECTS = ["Geography", "Polity", "Economics", "History", "Environment"];
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export function fakeBank({ size = 78, version = "TEST_POOL", image = (async () => PIXEL) as (label: string) => Promise<Buffer> } = {}) {
  const calls = { render: 0, closed: 0 };
  const inRange = (i: number, n: number) => { if (!Number.isSafeInteger(i) || i < 0 || i >= n) throw new RangeError("Invalid source index"); };
  const bank: PaperBank = {
    status: { geography: true, topicwise: true, ignored: 0, graded: size, referenceClips: 2, referencePages: 1, coverage: {}, poolVersion: version },
    plan: (shown) => Array.from({ length: 10 }, (_, i) => (shown + i) % size),
    describe(i) {
      inRange(i, size);
      return { year: 2025, stage: "Prelims", paper: "GS I", series: "A", number: i + 1, subject: SUBJECTS[i % 5], source: "geo", page: 24, originalPage: 9 };
    },
    async render(i) { inRange(i, size); calls.render += 1; return image(`TEST SCAN ${i + 1}`); },
    grade: (i, choice) => ({ correct: choice === "B", answer: "B", topic: `TEST_TOPIC_${i + 1}`, focus: "TEST_FOCUS", key: "https://www.upsc.gov.in/", keyPage: 1, number: i + 1 }),
    references: () => [
      { index: 0, source: "geo", page: 1, stage: "Prelims", year: null, number: null, hints: [["Geography", null]] },
      { index: 1, source: "geo", page: 40, stage: "Mains", year: null, number: null, hints: [["Geography", null]] },
      { index: 2, source: "pages", page: 8, stage: "Mains", year: 2016, paper: "GS II", originalPage: 2, hints: [["Polity", "TEST_HINT"]] },
    ],
    async renderReference(i) { inRange(i, 3); return image(`TEST REFERENCE ${i}`); },
    document: () => null,
    renderParts: async () => PIXEL,
    async close() { calls.closed += 1; },
  };
  return { bank, calls };
}
