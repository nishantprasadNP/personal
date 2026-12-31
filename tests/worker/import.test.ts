import { describe, expect, it } from "vitest";
import { activateImport, carryTotals, FREE, planImport, stageImport, storedValues, withoutOriginals } from "../../cloud/store.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, state } = workerSuite({ originals: true });
const active = async () => (await w.target.DB.prepare("SELECT active_version v FROM app_state").first<{ v: string | null }>())!.v;

describe("import", () => {
  it("uploads beside the current papers and switches only when everything is verified", async () => {
    await load(sets.older);
    const [scan] = sets.bundle.pieces.filter((p) => !sets.older.pieces.some((o) => o.key === p.key));
    await stageImport(w.target, sets.bundle);
    expect(await active()).toBe(sets.older.version);
    const missing = scan ?? sets.bundle.pieces[0];
    const data = await w.target.MATERIALS.get(missing.key, "arrayBuffer");
    await w.target.MATERIALS.delete(missing.key);
    await expect(activateImport(w.target, sets.bundle.version)).rejects.toThrow("missing or damaged");
    await w.target.MATERIALS.put(missing.key, "TEST BAD CHECKSUM");
    await expect(activateImport(w.target, sets.bundle.version)).rejects.toThrow("missing or damaged");
    expect(await active()).toBe(sets.older.version);
    expect(await state()).toMatchObject({ status: "ready" });
    await w.target.MATERIALS.put(missing.key, data!);
    await activateImport(w.target, sets.bundle.version);
    expect(await active()).toBe(sets.bundle.version);
    await activateImport(w.target, sets.older.version); // rollback is the same step
    expect(await active()).toBe(sets.older.version);
  });

  it("splits an original PDF into 8 MiB pieces that join back exactly", async () => {
    await load(sets.big);
    const pieces = (await w.target.DB.prepare("SELECT key, bytes FROM source_asset WHERE original = 'test-original' ORDER BY seq").all<{ key: string; bytes: number }>()).results;
    expect(pieces.map((p) => p.bytes)).toEqual([8, 8, 4].map((m) => m * 1024 * 1024));
    const joined = Buffer.concat(await Promise.all(pieces.map(async (p) => Buffer.from((await w.target.MATERIALS.get(p.key, "arrayBuffer"))!))));
    expect(joined.equals(Buffer.alloc(20 * 1024 * 1024, "TEST ORIGINAL "))).toBe(true);
    expect((await w.get("/api/papers/original/test-original")).status).toBe(404); // never served to a browser
  });

  it("refuses an import over the free limits, writes nothing, and offers scans only", async () => {
    const limits = { ...FREE, kvBytes: 50_000_000 + 10 * 1024 * 1024 };
    const plan = planImport(sets.big, [], limits);
    expect(plan).toMatchObject({ fits: false, fitsWithoutOriginals: true });
    await expect(stageImport(w.target, sets.big, { limits })).rejects.toThrow("Import refused");
    expect(await storedValues(w.target)).toEqual([]);
    const scansOnly = withoutOriginals(sets.big);
    await stageImport(w.target, scansOnly, { limits });
    await activateImport(w.target, scansOnly.version);
    expect(await state()).toMatchObject({ status: "ready" });
  });

  it("counts older versions in the projected storage", async () => {
    await load(sets.older);
    const have = await storedValues(w.target);
    expect(planImport(sets.bundle, have).totalBytes).toBeGreaterThanOrEqual(have.reduce((n, p) => n + p.bytes, 0));
    expect(planImport(sets.older, have)).toMatchObject({ newValues: 0, writeDays: 0 });
  });

  it("stops at the daily write limit and continues the next day", async () => {
    const limits = { ...FREE, kvWritesPerDay: 100 + sets.bundle.pieces.length - 5 };
    const on = (day: string) => ({ limits, now: () => new Date(`${day}T06:00:00Z`) });
    expect((await stageImport(w.target, sets.bundle, on("2026-12-28"))).remaining).toBe(5);
    expect((await stageImport(w.target, sets.bundle, on("2026-12-28"))).remaining).toBe(5); // again on the same day: nothing more is written
    await expect(activateImport(w.target, sets.bundle.version)).rejects.toThrow("not finished");
    expect((await stageImport(w.target, sets.bundle, on("2026-12-29"))).remaining).toBe(0);
    await activateImport(w.target, sets.bundle.version);
    expect(await state()).toMatchObject({ status: "ready" });
  });

  it("brings earlier totals over once as sums, never as new attempts", async () => {
    await load(sets.bundle);
    await state();
    const sums = { shown: 37, attempted: 35, scored: 30, correct: 21, poolCursor: 37 };
    expect(await carryTotals(w.target, sums)).toBe(true);
    expect(await carryTotals(w.target, sums)).toBe(false);
    expect(await w.json("/api/progress")).toEqual({ shown: 37, attempted: 35, scored: 30, correct: 21 });
    expect(await (await w.reveal(1)).json()).toMatchObject({ source: { number: 38 } });
    await expect(carryTotals(w.target, { ...sums, correct: 99 })).rejects.toThrow("do not add up");
  });
});
