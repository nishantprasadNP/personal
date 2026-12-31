import { describe, expect, it } from "vitest";
import type { RevealedItem } from "../../shared/quizTypes.ts";
import { DAY1, DAY2 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, state, totals } = workerSuite();

describe("the synthetic source set", () => {
  it("keeps the 78 verified questions first and in order, then the added paper", () => {
    expect(sets.bundle.items.slice(0, 78).map((i) => i.itemId)).toEqual(Array.from({ length: 78 }, (_, i) => `2025-PRE_GS1-A-${i + 1}`));
    expect(sets.bundle.items.slice(78).map((i) => JSON.parse(i.itemJson).source.year)).toEqual(Array(sets.bundle.items.length - 78).fill(2018));
    expect(sets.bundle.items.length).toBeGreaterThan(90);
    expect(sets.older.items.slice(78).every((i) => i.keyState === "pending")).toBe(true);
  });
});

describe("a day on the Worker", () => {
  it("says honestly that nothing is imported yet", async () => {
    expect(await state()).toMatchObject({ status: "empty", available: 0, hosted: true, problem: "not-imported" });
    expect(await w.json("/api/papers")).toMatchObject({ connected: false, problem: "not-imported" });
    expect(await w.json("/api/papers/references")).toEqual([]);
    expect(await w.json("/api/progress")).toEqual({ shown: 0, attempted: 0, scored: 0, correct: 0 });
  });

  it("runs ten questions in order, hides every key until the answer, and stops at ten", async () => {
    await load(sets.bundle);
    expect(await state()).toMatchObject({ day: DAY1, status: "ready", shown: 0 });
    expect(await totals()).toMatchObject({ shown: 0 }); // loading the tab never counts
    expect((await w.get(`/api/quiz/scan/${DAY1}/1`)).status).toBe(409);
    for (let slot = 1; slot <= 10; slot++) {
      if (slot < 10) expect((await w.reveal(slot + 1)).status).toBe(409); // strictly in order
      const res = await w.reveal(slot);
      const text = await res.text();
      expect(text).not.toMatch(/TEST_TOPIC|TEST_FOCUS|correctChoice|key|official|asset|version/i);
      expect((JSON.parse(text) as RevealedItem).source.number).toBe(slot);
      const scan = await w.get(`/api/quiz/scan/${DAY1}/${slot}`);
      expect([scan.status, scan.headers.get("content-type"), scan.headers.get("cache-control")]).toEqual([200, "image/webp", "no-store"]);
      expect(await (await w.answer(slot, slot <= 6 ? "B" : "A")).json()).toMatchObject({
        slot, verdict: slot <= 6 ? "correct" : "incorrect", correctChoice: "B", explanation: null, official: { topic: `TEST_TOPIC_${slot}` },
      });
    }
    expect((await w.reveal(11)).status).toBe(400);
    expect(await state()).toMatchObject({ status: "answered", slot: 10, summary: { shown: 10, attempted: 10, scored: 10, correct: 6 } });
    expect(await w.json("/api/progress")).toEqual({ shown: 10, attempted: 10, scored: 10, correct: 6 });
  });

  it("counts once when two tabs open and submit together", async () => {
    await load(sets.bundle);
    // No earlier page load: both tabs also race to create today's set.
    const opened = await Promise.all(Array.from({ length: 6 }, () => w.reveal(1)));
    expect(opened.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await totals()).toMatchObject({ shown: 1 });
    expect(await w.target.DB.prepare("SELECT COUNT(*) n, COUNT(DISTINCT item_id) d FROM quiz_slot").first()).toEqual({ n: 10, d: 10 });
    const same = await Promise.all(Array.from({ length: 5 }, () => w.answer(1, "B")));
    expect(same.map((r) => r.status)).toEqual(Array(5).fill(200));
    expect((await w.answer(1, "A")).status).toBe(409);
    expect(await totals()).toMatchObject({ attempted: 1, scored: 1, correct: 1 });

    await w.reveal(2);
    const mixed = await Promise.all((["A", "B", "C", "D"] as const).map((c) => w.answer(2, c)));
    expect(mixed.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect(await totals()).toMatchObject({ shown: 2, attempted: 2, scored: 2 });
  });

  it("opens three, answers two with one right: midnight keeps the sums, clears the day and starts at the fourth", async () => {
    await load(sets.bundle);
    w.now(`${DAY1}T23:59:00+05:30`);
    await w.reveal(1); await w.answer(1, "B");
    await w.reveal(2); await w.answer(2, "A");
    await w.reveal(3);
    w.now(`${DAY1}T23:59:59.999+05:30`);
    expect(await state()).toMatchObject({ day: DAY1, slot: 3 });
    w.now(`${DAY2}T00:00:00+05:30`);
    expect((await w.answer(3, "B", DAY1)).status).toBe(409); // a page left open overnight
    expect(await (await w.reveal(1, DAY1)).json()).toMatchObject({ error: "stale-day", day: DAY2 });
    await Promise.all([state(), state(), state()]);
    expect(await totals()).toEqual({ shown: 3, attempted: 2, scored: 2, correct: 1, pool_cursor: 3 });
    expect((await w.target.DB.prepare("SELECT DISTINCT day FROM quiz_slot").all()).results).toEqual([{ day: DAY2 }]);
    expect(await (await w.reveal(1, DAY2)).json()).toMatchObject({ source: { number: 4 }, attempt: null });
  });

  it("does not let a delayed request from yesterday remove or recreate a set", async () => {
    await load(sets.bundle);
    w.now(`${DAY2}T00:00:01+05:30`);
    await w.reveal(1, DAY2);
    w.now(`${DAY1}T23:59:59+05:30`); // a server still finishing an old request
    expect((await w.get("/api/quiz")).status).toBe(409);
    await w.json("/api/progress");
    w.now(`${DAY2}T00:00:02+05:30`);
    expect(await state()).toMatchObject({ day: DAY2, status: "revealed", slot: 1 });
    expect(await totals()).toMatchObject({ shown: 1, pool_cursor: 0 });
  });

  it("goes through the whole pool before repeating", async () => {
    await load(sets.bundle);
    const size = sets.bundle.items.length;
    await w.target.DB.prepare("UPDATE totals SET pool_cursor = ?").bind(size - 3).run();
    await state();
    const rows = (await w.target.DB.prepare("SELECT pos FROM quiz_slot ORDER BY slot").all<{ pos: number }>()).results.map((r) => r.pos);
    expect(rows).toEqual([size - 3, size - 2, size - 1, 0, 1, 2, 3, 4, 5, 6]);
  });

  it("never scores a question without an official key, and uses the key once it is imported", async () => {
    await load(sets.older);
    await w.target.DB.prepare("UPDATE totals SET pool_cursor = 78").run();
    await w.reveal(1);
    const first = await (await w.answer(1, "B")).json();
    expect(first).toMatchObject({ verdict: "pending", correctChoice: null });
    expect(await totals()).toMatchObject({ attempted: 1, scored: 0, correct: 0 });
    await w.reveal(2);
    await load(sets.bundle); // the key arrives while the day is running
    expect(await state()).toMatchObject({ status: "revealed", slot: 2 }); // the started set stays
    const second = await (await w.answer(2, "C")).json();
    expect(second).toMatchObject({ verdict: "correct", correctChoice: "C" });
    expect(await totals()).toMatchObject({ attempted: 2, scored: 1, correct: 1 });
  });
});

describe("when something fails", () => {
  it("counts nothing if the scan is missing or damaged", async () => {
    await load(sets.bundle);
    const key = `scan/${sets.bundle.items[0].asset}`;
    const good = await w.target.MATERIALS.get(key, "arrayBuffer");
    await w.target.MATERIALS.put(key, "TEST DAMAGED VALUE");
    expect(await (await w.reveal(1)).json()).toMatchObject({ error: "scan-failed" });
    await w.target.MATERIALS.delete(key);
    expect((await w.reveal(1)).status).toBe(503);
    expect(await totals()).toMatchObject({ shown: 0 });
    await w.target.MATERIALS.put(key, good!);
    expect((await w.reveal(1)).status).toBe(200);
  });

  it("shows the free limit plainly, without details, retries or lost answers", async () => {
    await load(sets.bundle);
    await w.reveal(1);
    w.fault("d1");
    const res = await w.answer(1, "B");
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(JSON.parse(body)).toMatchObject({ error: "limit-reached" });
    expect(body).not.toMatch(/D1|rows|SELECT/);
    w.fault("kv");
    await w.answer(1, "B");
    expect(await (await w.reveal(2)).json()).toMatchObject({ error: "limit-reached" });
    w.fault(null);
    expect(await totals()).toMatchObject({ shown: 1, attempted: 1, correct: 1 });
  });
});
