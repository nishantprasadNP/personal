import fs from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { examCalendar } from "../config/exam-calendar.ts";
import { createApp } from "../server/app.ts";
import { openDatabase, type Db } from "../server/db.ts";
import { buildPool, pickSet } from "../server/quiz/pool.ts";
import { candidateSchema, realCandidateSchema, type Candidate } from "../server/quiz/schema.ts";
import { createQuizService, QuizError } from "../server/quiz/service.ts";
import { folderSource } from "../server/quiz/source.ts";
import { memorySource, tempDir, testItem, testItems } from "./helpers/fixtures.ts";

const DAY1 = "2026-12-28";
const DAY2 = "2026-12-29";
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function setup(records: Candidate[], db: Db = openDatabase(":memory:")) {
  let now = new Date(`${DAY1}T12:00:00+05:30`);
  const source = memorySource(records);
  const quiz = createQuizService({ db, source, clock: () => now, zone: "Asia/Kolkata" });
  const totals = () => db.prepare("SELECT shown, attempted, scored, correct, pool_cursor FROM totals").get() as Record<string, number>;
  return { quiz, db, source, totals, setNow: (iso: string) => (now = new Date(iso)) };
}

const expectQuizError = (fn: () => unknown, code: string) => {
  try { fn(); } catch (e) { expect(e).toBeInstanceOf(QuizError); expect((e as QuizError).code).toBe(code); return e as QuizError; }
  throw new Error(`expected ${code}`);
};

describe("daily set", () => {
  it("shows an honest empty state with no records and creates nothing", () => {
    const { quiz, db } = setup([]);
    expect(quiz.getState()).toMatchObject({ status: "empty", available: 0, size: 10 });
    expect(db.prepare("SELECT COUNT(*) n FROM quiz_slot").get()).toEqual({ n: 0 });
  });

  it("reports a shortfall for a nine-item pool instead of padding", () => {
    const { quiz, db } = setup(testItems(9));
    expect(quiz.getState()).toMatchObject({ status: "shortfall", available: 9, size: 10 });
    expect(db.prepare("SELECT COUNT(*) n FROM quiz_slot").get()).toEqual({ n: 0 });
  });

  it("creates exactly ten distinct slots and loading the tab never counts as shown", () => {
    const { quiz, db, totals } = setup(testItems(25));
    expect(quiz.getState()).toEqual(expect.objectContaining({ day: DAY1, status: "ready", size: 10, shown: 0 }));
    quiz.getState();
    const rows = db.prepare("SELECT item_id FROM quiz_slot").all() as { item_id: string }[];
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((r) => r.item_id)).size).toBe(10);
    expect(totals().shown).toBe(0);
  });

  it("keeps the set fixed for the day even if the source changes", () => {
    const { quiz, db, source } = setup(testItems(12));
    quiz.getState();
    const before = db.prepare("SELECT item_id FROM quiz_slot ORDER BY slot").all();
    source.records = testItems(30).reverse();
    quiz.getState();
    expect(db.prepare("SELECT item_id FROM quiz_slot ORDER BY slot").all()).toEqual(before);
  });
});

describe("reveal", () => {
  it("counts the first reveal only, and leaks no key or later stems", () => {
    const { quiz, totals } = setup(testItems(10));
    quiz.getState();
    const item = quiz.reveal(DAY1, 1);
    quiz.reveal(DAY1, 1);
    expect(totals().shown).toBe(1);
    const json = JSON.stringify(item);
    expect(json).not.toMatch(/"key"|correctChoice|verdict|explanation/);
    expect(json).not.toContain("TEST_ONLY_STEM_02");
    expect(item.attempt).toBeNull();
    expect(Object.keys(item.options!)).toEqual(["A", "B", "C", "D"]);
  });

  it("opens items strictly in order", () => {
    const { quiz } = setup(testItems(10));
    quiz.getState();
    quiz.reveal(DAY1, 1);
    expectQuizError(() => quiz.reveal(DAY1, 2), "previous-unanswered");
  });

  it("GET reports the current item and its state without content", () => {
    const { quiz } = setup(testItems(10));
    quiz.getState();
    quiz.reveal(DAY1, 1);
    expect(quiz.getState()).toMatchObject({ status: "revealed", slot: 1, shown: 1 });
    quiz.answer(DAY1, 1, "B");
    expect(quiz.getState()).toMatchObject({ day: DAY1, status: "answered", slot: 1, selected: "B", verdict: "correct" });
    expect(JSON.stringify(quiz.getState())).not.toContain("TEST_ONLY_STEM");
  });
});

describe("answer", () => {
  it("records once; a repeat returns the saved verdict; a conflicting choice never changes it", () => {
    const { quiz, totals } = setup(testItems(10));
    quiz.getState();
    quiz.reveal(DAY1, 1);
    expect(quiz.answer(DAY1, 1, "B")).toEqual({ slot: 1, selected: "B", verdict: "correct", correctChoice: "B", explanation: null });
    expect(quiz.answer(DAY1, 1, "B").verdict).toBe("correct");
    const err = expectQuizError(() => quiz.answer(DAY1, 1, "A"), "already-answered");
    expect(err.extra).toMatchObject({ attempt: { selected: "B" } });
    expect(totals()).toMatchObject({ attempted: 1, scored: 1, correct: 1 });
  });

  it("cannot answer an unrevealed item", () => {
    const { quiz } = setup(testItems(10));
    quiz.getState();
    expectQuizError(() => quiz.answer(DAY1, 1, "B"), "not-revealed");
  });

  it("a missing key is attempted but never scored (zero scored answers)", () => {
    const { quiz, totals } = setup(testItems(10, { state: "pending" }));
    quiz.getState();
    quiz.reveal(DAY1, 1);
    expect(quiz.answer(DAY1, 1, "C")).toMatchObject({ verdict: "pending", correctChoice: null });
    expect(totals()).toMatchObject({ attempted: 1, scored: 0, correct: 0 });
    expect(quiz.getState()).toMatchObject({ summary: { attempted: 1, scored: 0, pending: 1 } });
  });

  it("withdrawn items are left out of new sets, and never scored if withdrawn after serving", () => {
    const records = [...testItems(10), testItem(11, { state: "withdrawn" })];
    const { quiz, db, source, totals } = setup(records);
    quiz.getState();
    expect(db.prepare("SELECT COUNT(*) n FROM quiz_slot WHERE item_id LIKE '%-11'").get()).toEqual({ n: 0 });
    quiz.reveal(DAY1, 1);
    source.records = records.map((r) => (r.source.number === 1 ? { ...r, key: { state: "withdrawn" } } : r));
    expect(quiz.answer(DAY1, 1, "B")).toMatchObject({ verdict: "withdrawn", correctChoice: null });
    expect(totals()).toMatchObject({ attempted: 1, scored: 0 });
  });

  it("rejects submissions for a stale day before writing", () => {
    const { quiz, setNow, totals } = setup(testItems(20));
    quiz.getState();
    quiz.reveal(DAY1, 1);
    setNow(`${DAY2}T00:00:00+05:30`);
    const err = expectQuizError(() => quiz.answer(DAY1, 1, "B"), "stale-day");
    expect(err.extra).toEqual({ day: DAY2 });
    expect(totals().attempted).toBe(0);
  });
});

describe("midnight and restart", () => {
  it("deletes the previous day's slots (no review archive) and keeps cumulative totals", () => {
    const { quiz, db, setNow, totals } = setup(testItems(30));
    quiz.getState();
    for (const slot of [1, 2, 3]) { quiz.reveal(DAY1, slot); quiz.answer(DAY1, slot, "B"); }
    setNow(`${DAY2}T00:00:01+05:30`);
    expect(quiz.getState()).toMatchObject({ day: DAY2, status: "ready", shown: 0 });
    expect(db.prepare("SELECT COUNT(*) n FROM quiz_slot WHERE day = ?").get(DAY1)).toEqual({ n: 0 });
    expect(totals()).toMatchObject({ shown: 3, attempted: 3, scored: 3, correct: 3, pool_cursor: 3 });
    // Unseen first: the three revealed items move to the back; unrevealed ones come next.
    const first = db.prepare("SELECT item_id FROM quiz_slot WHERE day = ? AND slot = 1").get(DAY2) as { item_id: string };
    expect(first.item_id).toBe("0-PRE_GS1-A-4");
  });

  it("resumes the same item and answer after a restart", () => {
    const dir = tempDir("restart");
    dirs.push(dir);
    const file = path.join(dir, "test.sqlite");
    const a = setup(testItems(10), openDatabase(file));
    a.quiz.getState();
    a.quiz.reveal(DAY1, 1);
    a.quiz.answer(DAY1, 1, "A");
    a.quiz.reveal(DAY1, 2);
    a.db.close();
    const b = setup(testItems(10), openDatabase(file));
    expect(b.quiz.getState()).toMatchObject({ status: "revealed", slot: 2, shown: 2 });
    expect(b.quiz.reveal(DAY1, 1).attempt).toMatchObject({ selected: "A", verdict: "incorrect", correctChoice: "B" });
    expect(b.totals().shown).toBe(2);
    b.db.close();
  });
});

describe("pool and validation", () => {
  it("rejects duplicates and years that mix booklets (wrong booklet)", () => {
    const wrongBooklet = testItem(50, undefined, { source: { year: 0, paper: "PRE_GS1", series: "B", number: 50, pdfPage: 9 } });
    const otherYear = testItem(60, undefined, { source: { year: 1, paper: "PRE_GS1", series: "C", number: 1, pdfPage: 2 } });
    const pool = buildPool([...testItems(5), testItem(1), wrongBooklet, otherYear]);
    expect(pool.items.map((c) => c.source.year)).toEqual([1]);
    expect(pool.rejected).toBe(1 + 6); // duplicate + all six distinct year-0 items
  });

  it("rejects duplicates by stem and keeps a stable order", () => {
    const sameStem = testItem(70, undefined, { stem: "TEST_ONLY_STEM_01" });
    const pool = buildPool([...testItems(12)].reverse().concat(sameStem));
    expect(pool.rejected).toBe(1);
    expect(pool.items.map((c) => c.source.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("cycles round the pool for revision with ten distinct items", () => {
    const set = pickSet(testItems(12), 7);
    expect(set.map((c) => c.source.number)).toEqual([8, 9, 10, 11, 12, 1, 2, 3, 4, 5]);
  });

  it("rejects an option E and malformed keys", () => {
    const bad = { ...testItem(1), options: { A: "x", B: "x", C: "x", D: "x", E: "x" } };
    expect(candidateSchema.safeParse(bad).success).toBe(false);
    expect(candidateSchema.safeParse({ ...testItem(1), key: { state: "verified", choice: "E" } }).success).toBe(false);
    expect(candidateSchema.safeParse({ ...testItem(1), key: { state: "verified" } }).success).toBe(false);
  });

  it("the real-source validator blocks test doubles, wrong papers, missing pages and diagrams", () => {
    const real = {
      source: { year: 2019, paper: "PRE_GS1", series: "A", number: 12, pdfPage: 4 },
      subjects: ["History"], stem: "Fixture stem for validator only", key: { state: "pending" },
      options: { A: "one", B: "two", C: "three", D: "four" }, sourcePageAvailable: true,
    };
    expect(realCandidateSchema.safeParse(real).success).toBe(true);
    expect(realCandidateSchema.safeParse(testItem(1)).success).toBe(false); // year 0 + TEST tokens
    expect(realCandidateSchema.safeParse({ ...real, stem: "TEST_ONLY_STEM" }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, source: { ...real.source, year: 2016 } }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, source: { ...real.source, paper: "PRE_GS2" } }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, sourcePageAvailable: false }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, requiresFigure: true }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, subjects: ["CSAT"] }).success).toBe(false);
    expect(realCandidateSchema.safeParse({ ...real, source: { ...real.source, file: "../secret.pdf" } }).success).toBe(false);
  });

  it("folder source skips invalid files and records and refuses paths outside the papers folder", () => {
    const dir = tempDir("folder");
    dirs.push(dir);
    fs.mkdirSync(path.join(dir, "questions"));
    fs.mkdirSync(path.join(dir, "papers"));
    fs.writeFileSync(path.join(dir, "questions", "a.json"), JSON.stringify([testItem(1), testItem(2)]));
    fs.writeFileSync(path.join(dir, "questions", "b.json"), "{ not json");
    fs.writeFileSync(path.join(dir, "outside.pdf"), "%PDF");
    fs.writeFileSync(path.join(dir, "papers", "inside.pdf"), "%PDF");
    const src = folderSource(dir);
    expect(src.load()).toEqual({ candidates: [], skipped: 3 });
    expect(src.resolvePaper("inside.pdf")).toMatch(/inside\.pdf$/);
    expect(src.resolvePaper("../outside.pdf")).toBeNull();
    expect(folderSource(path.join(dir, "missing")).load()).toEqual({ candidates: [], skipped: 0 });
  });
});

describe("HTTP contract", () => {
  it("follows the documented sequence, never caches, and validates input", async () => {
    const db = openDatabase(":memory:");
    const app = createApp({
      clock: () => new Date(`${DAY1}T12:00:00+05:30`), calendar: examCalendar, db, source: memorySource(testItems(10)),
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const post = (p: string, body: unknown) =>
      fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    try {
      const s0 = await fetch(`${base}/quiz`);
      expect(s0.headers.get("cache-control")).toBe("no-store");
      expect(await s0.json()).toMatchObject({ day: DAY1, status: "ready", size: 10, shown: 0 });

      const rev = await post("/quiz/reveal", { day: DAY1, slot: 1 });
      const item = await rev.json();
      expect(item).toMatchObject({ day: DAY1, slot: 1, size: 10, stem: "TEST_ONLY_STEM_01" });
      expect(Object.keys(item).sort()).toEqual(["attempt", "day", "options", "paperAvailable", "size", "slot", "source", "stem", "subjects", "table"]);

      expect((await post("/quiz/answer", { day: DAY1, slot: 1, choice: "E" })).status).toBe(400);
      expect((await post("/quiz/answer", { day: DAY1, slot: 1, choice: "B", key: "B" })).status).toBe(400);
      expect((await post("/quiz/answer", { day: "2026-12-27", slot: 1, choice: "B" })).status).toBe(409);
      const ans = await post("/quiz/answer", { day: DAY1, slot: 1, choice: "B" });
      expect(await ans.json()).toEqual({ slot: 1, selected: "B", verdict: "correct", correctChoice: "B", explanation: null });
      expect((await post("/quiz/answer", { day: DAY1, slot: 1, choice: "C" })).status).toBe(409);
      expect(await (await fetch(`${base}/quiz`)).json()).toMatchObject({ status: "answered", slot: 1, selected: "B", verdict: "correct" });
      expect((await fetch(`${base}/quiz/paper/1`)).status).toBe(404); // no paper file connected
    } finally {
      server.close();
    }
  });
});
