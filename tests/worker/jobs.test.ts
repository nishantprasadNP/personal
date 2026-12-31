import { describe, expect, it } from "vitest";
import { carryToday, carryTotals } from "../../cloud/store.ts";
import { DAY1, DAY2 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, state, totals } = workerSuite();
const at = (time: string, day = DAY1) => w.now(`${day}T${time}+05:30`);
const cron = (expr: string, iso: string) => w.get("/", { headers: { "x-test-cron": expr, "x-test-now": iso } });

describe("scheduled jobs", () => {
  it("prepare the next day without a browser, once, and never count as study", async () => {
    await load(sets.bundle);
    at("12:00:00"); await state();
    for (const s of [1, 2, 3]) { await w.reveal(s); if (s < 3) await w.answer(s); }
    const before = await totals();
    for (let n = 0; n < 2; n++) expect((await cron("30 18 * * *", `${DAY2}T00:00:00+05:30`)).status).toBe(200);
    const rows = (await w.target.DB.prepare("SELECT day, COUNT(*) n, SUM(revealed_at IS NOT NULL) opened, MIN(pos) p FROM quiz_slot GROUP BY day").all()).results;
    expect(rows).toEqual([{ day: DAY2, n: 10, opened: 0, p: 3 }]);
    expect(await totals()).toMatchObject({ ...before, pool_cursor: 3 });
    await cron("30 2 * * *", `${DAY2}T08:00:00+05:30`);
    at("08:01:00", DAY2);
    expect(await w.json("/api/status")).toMatchObject({ jobs: expect.arrayContaining([expect.objectContaining({ job: "midnight", result: "quiz ready, notes 0" }), expect.objectContaining({ job: "news-morning", result: "no edition" })]) });
    expect(await w.json("/api/study")).toMatchObject({ activeDays: 1 });
  });
});

describe("moving today's set", () => {
  it("continues a set already started on the laptop, once", async () => {
    await load(sets.bundle);
    at("12:00:00");
    const slots = sets.bundle.items.slice(4, 14).map((i, n) => ({ slot: n + 1, itemId: i.itemId, revealedAt: n < 3 ? "2026-12-28T05:00:00Z" : null, choice: n < 2 ? "B" : null, verdict: n < 2 ? "correct" : null, correctChoice: n < 2 ? "B" : null, answeredAt: n < 2 ? "2026-12-28T05:01:00Z" : null }));
    expect(await carryTotals(w.target, { shown: 7, attempted: 6, scored: 5, correct: 4, poolCursor: 4 })).toBe(true);
    expect(await carryToday(w.target, DAY1, slots)).toBe(true);
    expect(await carryToday(w.target, DAY1, slots)).toBe(false);
    expect(await state()).toMatchObject({ status: "revealed", slot: 3, summary: { shown: 3, attempted: 2, correct: 2 } });
    expect(await totals()).toMatchObject({ shown: 7, attempted: 6, scored: 5, correct: 4 });
    at("00:00:01", DAY2); await state();
    expect(await totals()).toMatchObject({ pool_cursor: 7 });
  });
});
