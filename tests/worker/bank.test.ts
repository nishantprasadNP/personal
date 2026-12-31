import { describe, expect, it } from "vitest";
import { importBank, planBank } from "../../cloud/bank.ts";
import { fakeBankPack } from "../helpers/fakeBankPack.ts";
import { DAY1 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, totals } = workerSuite();
const everything = async () => {
  const names = (await w.target.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '_cf%' AND name NOT LIKE 'book_text%' ORDER BY 1").all<{ name: string }>()).results;
  return Object.fromEntries(await Promise.all(names.map(async ({ name }) => [name, (await w.target.DB.prepare(`SELECT * FROM ${name}`).all()).results])));
};
/** Start the day at the pending question with this printed number. */
const startAt = async (number: number) => {
  const pos = sets.older.items.findIndex((i) => { const s = JSON.parse(i.itemJson).source; return s.year === 2018 && s.number === number; });
  await w.target.DB.prepare("UPDATE totals SET pool_cursor = ?").bind(pos).run();
};
const check = (number: number, choice: string, paper = "2018-P1") => w.post("/api/bank/check", { paper, number, choice });

describe("importing the bank", () => {
  it("adds only its own rows, and a second run changes nothing at all", async () => {
    await load(sets.older);
    await w.reveal(1); await w.answer(1, "B");
    const before = await everything(), bank = fakeBankPack(sets.older);
    expect((await importBank(w.target, bank)).added).toBeGreaterThan(40);
    const after = await everything();
    for (const name of Object.keys(before).filter((n) => !n.startsWith("bank_") && n !== "source_asset")) expect([name, after[name]]).toEqual([name, before[name]]);
    expect(after.source_asset.slice(0, before.source_asset.length).length).toBe(before.source_asset.length);
    expect(await importBank(w.target, bank)).toEqual({ remaining: 0, added: 0 });
    expect(await everything()).toEqual(after);
    expect(await planBank(w.target, bank)).toMatchObject({ newValues: 0, newBytes: 0 });
  });

  it("stops when a stored answer differs from the checked pack", async () => {
    const bank = fakeBankPack(sets.older);
    await importBank(w.target, bank);
    const other = structuredClone({ ...bank, read: undefined });
    other.rows.bank_answer[0][3] = "D";
    await expect(importBank(w.target, { ...other, read: bank.read })).rejects.toThrow("bank_answer holds something different");
  });

  it("does not switch scoring on while scans are still waiting", async () => {
    await load(sets.older);
    const { remaining } = await importBank(w.target, fakeBankPack(sets.older), { limits: { kvBytes: 1e9, kvWritesPerDay: 100, kvValueBytes: 1e7, d1Bytes: 1e9, d1RowBytes: 1e6 } });
    expect(remaining).toBe(1);
    expect(await w.target.DB.prepare("SELECT COUNT(*) n FROM bank_link").first()).toEqual({ n: 0 });
  });
});

describe("scoring the daily ten with the bank", () => {
  it("scores a question that was pending, once, and explains it only after the answer", async () => {
    await load(sets.older);
    await startAt(1);
    await importBank(w.target, fakeBankPack(sets.older));
    const opened = await (await w.reveal(1)).text();
    expect(opened).not.toMatch(/TEST_WHY|TEST_A|TEST HOST|mark|study/);
    expect(JSON.parse(opened).source).toMatchObject({ year: 2018, series: "A", number: 1 });
    const replies = await Promise.all(Array.from({ length: 4 }, async () => (await w.answer(1, "C")).json()));
    for (const r of replies) expect(r).toMatchObject({ verdict: "correct", correctChoice: "C", study: { why: "TEST_WHY_1", options: { A: "TEST_A" }, keyHost: "TEST HOST" } });
    expect(await totals()).toMatchObject({ shown: 1, attempted: 1, scored: 1, correct: 1 });
    expect(await (await w.reveal(1)).json()).toMatchObject({ attempt: { study: { why: "TEST_WHY_1" } } }); // after a reload
    expect(await totals()).toMatchObject({ shown: 1, attempted: 1, scored: 1, correct: 1 });
  });

  it("never scores a dropped question or a provisional key, and gives no answer for them", async () => {
    await load(sets.older);
    await startAt(3);
    await importBank(w.target, fakeBankPack(sets.older));
    for (const [slot, verdict] of [[1, "withdrawn"], [2, "pending"]] as const) {
      await w.reveal(slot);
      const text = await (await w.answer(slot, "C")).text();
      expect(JSON.parse(text)).toMatchObject({ verdict, correctChoice: null });
      expect(text).not.toMatch(/TEST_WHY|study/);
    }
    expect(await totals()).toMatchObject({ attempted: 2, scored: 0, correct: 0 });
  });

  it("does not grade an earlier attempt again", async () => {
    await load(sets.older);
    await startAt(1);
    await w.reveal(1);
    expect(await (await w.answer(1, "C")).json()).toMatchObject({ verdict: "pending" });
    await importBank(w.target, fakeBankPack(sets.older));
    const again = await (await w.reveal(1)).json() as { attempt: object };
    expect(again.attempt).toMatchObject({ verdict: "pending", correctChoice: null });
    expect(again.attempt).not.toHaveProperty("study");
    expect(await totals()).toMatchObject({ attempted: 1, scored: 0, correct: 0 });
  });

  it("shows a complete picture in place of a clip that was cut off", async () => {
    await load(sets.older);
    await startAt(1);
    const bank = fakeBankPack(sets.older);
    bank.rows.bank_link.forEach((l) => { l[3] = bank.pieces[0].sha256; });
    await importBank(w.target, bank);
    await w.reveal(1);
    expect((await w.get(`/api/quiz/scan/${DAY1}/1`)).headers.get("content-type")).toBe("image/jpeg");
  });

  it("reports the new counts for the pool", async () => {
    await load(sets.older);
    const was = await w.json("/api/papers");
    await importBank(w.target, fakeBankPack(sets.older));
    const now = await w.json("/api/papers");
    expect(was).toMatchObject({ scored: 78, scoredYears: [2025] });
    expect(now).toMatchObject({ scoredYears: [2018, 2025], unscored: 2 });
    expect(now.scored + now.unscored).toBe(sets.older.items.length);
  });
});

describe("browsing every question", () => {
  it("lists papers and questions without any answer, and counts nothing", async () => {
    await load(sets.older);
    await importBank(w.target, fakeBankPack(sets.older));
    expect(await w.json("/api/bank")).toHaveLength(2);
    const text = await (await w.get("/api/bank/2018-P1")).text();
    expect(JSON.parse(text)).toHaveLength(20);
    expect(text).not.toMatch(/TEST_|mark|"C"/);
    const scan = await w.get("/api/bank/2018-P1/3");
    expect([scan.status, scan.headers.get("content-type"), scan.headers.get("cache-control")]).toEqual([200, "image/jpeg", "no-store"]);
    for (const path of ["2018-P1/9", "2019-P1", "2018-P9", "2018-P1/3/4"]) expect((await w.get(`/api/bank/${path}`)).status).toBe(404);
    expect(await (await check(10, "A")).json()).toMatchObject({ verdict: "incorrect", correctChoice: "C", study: { why: "TEST_WHY_10" } });
    for (const [n, verdict] of [[3, "withdrawn"], [4, "pending"]] as const) expect(await (await check(n, "C")).json()).toEqual({ selected: "C", verdict, correctChoice: null, study: null });
    expect((await check(1, "A", "2018-M1")).status).toBe(404); // Mains has nothing to score
    expect((await check(1, "E")).status).toBe(400);
    expect(await totals()).toMatchObject({ shown: 0, attempted: 0, scored: 0 });
  });

  it("does not give away a question that is waiting in today’s ten", async () => {
    await load(sets.older);
    await startAt(1);
    await importBank(w.target, fakeBankPack(sets.older));
    await w.reveal(1);
    expect(await (await check(1, "A")).json()).toMatchObject({ error: "in-todays-set" });
    await w.answer(1, "C");
    expect((await check(1, "A")).status).toBe(200);
  });
});
