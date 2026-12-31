import fs from "node:fs";
import type { AddressInfo } from "node:net";
import http from "node:http";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createServer as createVite } from "vite";
import type { PaperBank } from "../pyq-adapter/source.mjs";
import { examCalendar } from "../config/exam-calendar.ts";
import { createApp } from "../server/app.ts";
import { openDatabase, type Db } from "../server/db.ts";
import { createPaperLibrary } from "../server/papers/library.ts";
import type { Choice } from "../shared/quizTypes.ts";
import { fakeBank } from "./helpers/fakeBank.ts";
import { memorySource, tempDir } from "./helpers/fixtures.ts";

const DAY1 = "2026-12-28";
const DAY2 = "2026-12-29";
const cleanups: (() => unknown)[] = [];
afterEach(async () => { for (const f of cleanups.splice(0).reverse()) await f(); });

async function start(open: (folder: string) => Promise<PaperBank>, { db = openDatabase(":memory:"), folder = "/test-only" }: { db?: Db; folder?: string } = {}) {
  let now = new Date(`${DAY1}T12:00:00+05:30`);
  const papers = createPaperLibrary({ folder, open });
  const app = createApp({ clock: () => now, calendar: examCalendar, db, source: memorySource([]), papers });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  cleanups.push(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}/api`;
  const get = (p: string) => fetch(base + p);
  const post = (p: string, body: unknown) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = async (r: Promise<Response>) => (await r).json();
  return {
    db, port, get, post, expire: app.locals.expireDay as () => void, setNow: (iso: string) => { now = new Date(iso); },
    state: () => json(get("/quiz")), progress: () => json(get("/progress")), retry: () => json(post("/papers/retry", {})),
    reveal: (slot: number, day = DAY1) => post("/quiz/reveal", { day, slot }),
    answer: (slot: number, choice: Choice = "B", day = DAY1) => post("/quiz/answer", { day, slot, choice }),
  };
}

describe("scan quiz", () => {
  it("shows a scan without any key, then grades and gives one cue", async () => {
    const { bank } = fakeBank();
    const t = await start(async () => bank);
    expect(await t.state()).toMatchObject({ status: "ready", shown: 0 });
    expect((await t.get(`/quiz/scan/${DAY1}/1`)).status).toBe(409); // not opened yet
    const text = await (await t.reveal(1)).text();
    expect(JSON.parse(text)).toMatchObject({ stem: null, options: null, attempt: null, source: { year: 2025, series: "A", number: 1, pdfPage: 24, originalPage: 9 } });
    expect(text).not.toMatch(/TEST_TOPIC|TEST_FOCUS|correctChoice|answer|index/);
    const png = await t.get(`/quiz/scan/${DAY1}/1`);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(png.headers.get("cache-control")).toBe("no-store");
    expect(await (await t.answer(1)).json()).toEqual({
      slot: 1, selected: "B", verdict: "correct", correctChoice: "B", explanation: null,
      official: { topic: "TEST_TOPIC_1", focus: "TEST_FOCUS", keyUrl: "https://www.upsc.gov.in/", keyPage: 1 },
    });
  });

  it("counts a reveal once across reloads, image loads and two tabs, and renders once", async () => {
    const { bank, calls } = fakeBank();
    const t = await start(async () => bank);
    await t.state();
    await t.reveal(1);
    await Promise.all([t.reveal(1), t.reveal(1), t.get(`/quiz/scan/${DAY1}/1`), t.get(`/quiz/scan/${DAY1}/1`)]);
    expect(calls.render).toBe(1);
    expect(await t.progress()).toEqual({ shown: 1, attempted: 0, scored: 0, correct: 0 });
    expect((await t.reveal(2)).status).toBe(409);
  });

  it("counts a double submit once and refuses a changed answer", async () => {
    const t = await start(async () => fakeBank().bank);
    await t.state();
    expect((await t.answer(1)).status).toBe(409); // not opened
    await t.reveal(1);
    await Promise.all([t.answer(1), t.answer(1)]);
    expect((await t.answer(1, "A")).status).toBe(409);
    expect(await t.progress()).toEqual({ shown: 1, attempted: 1, scored: 1, correct: 1 });
  });

  it("does not count a question whose scan fails", async () => {
    let broken = true;
    const { bank } = fakeBank({ image: async () => { if (broken) throw new Error("test"); return Buffer.from("x"); } });
    const t = await start(async () => bank);
    await t.state();
    expect((await t.reveal(1)).status).toBe(503);
    expect(await t.state()).toMatchObject({ status: "ready" });
    expect((await t.progress()).shown).toBe(0);
    broken = false;
    expect((await t.reveal(1)).status).toBe(200);
  });

  it("does not count a question if midnight passes while its scan is rendering", async () => {
    let release = () => {};
    let started = () => {};
    const rendering = new Promise<void>((r) => { started = r; });
    const { bank } = fakeBank({ image: () => { started(); return new Promise((r) => { release = () => r(Buffer.from("x")); }); } });
    const t = await start(async () => bank);
    await t.state();
    const pending = t.reveal(1);
    await rendering;
    t.setNow(`${DAY2}T00:00:00+05:30`);
    release();
    expect((await pending).status).toBe(409);
    expect((await t.progress()).shown).toBe(0);
  });

  it("open three, answer two, one right: midnight keeps 3/2/2/1, clears the day and starts at the fourth", async () => {
    const t = await start(async () => fakeBank().bank);
    await t.state();
    await t.reveal(1); await t.answer(1, "B");
    await t.reveal(2); await t.answer(2, "A");
    await t.reveal(3);
    t.setNow("2026-12-28T23:59:59.999+05:30");
    t.expire();
    expect(t.db.prepare("SELECT COUNT(*) n FROM quiz_slot").get()).toEqual({ n: 10 });
    t.setNow(`${DAY2}T00:00:00+05:30`);
    t.expire(); // what the server timer does at midnight or on waking
    expect(t.db.prepare("SELECT COUNT(*) n FROM quiz_slot").get()).toEqual({ n: 0 });
    expect(await t.progress()).toEqual({ shown: 3, attempted: 2, scored: 2, correct: 1 });
    expect((await t.answer(3)).status).toBe(409);
    expect((await t.get(`/quiz/scan/${DAY1}/1`)).status).toBe(409);
    expect(await t.state()).toMatchObject({ day: DAY2, status: "ready", summary: { attempted: 0 } });
    expect(await (await t.reveal(1, DAY2)).json()).toMatchObject({ source: { number: 4 }, attempt: null });
  });

  it("shows all 78 before repeating and stops at ten a day", async () => {
    const t = await start(async () => fakeBank().bank);
    const seen: number[] = [];
    for (let d = 0; d < 8; d++) {
      const day = new Date(Date.UTC(2026, 11, 28 + d)).toISOString().slice(0, 10);
      t.setNow(`${day}T09:00:00+05:30`);
      await t.state();
      for (let slot = 1; slot <= 10; slot++) {
        seen.push((await (await t.reveal(slot, day)).json()).source.number);
        await t.answer(slot, "B", day);
      }
      expect((await t.reveal(11, day)).status).toBe(400);
    }
    expect(new Set(seen.slice(0, 78)).size).toBe(78);
    expect(seen.slice(78)).toEqual([1, 2]);
  });

  it("stores no answer, cue, image or path for today's set", async () => {
    const t = await start(async () => fakeBank().bank);
    await t.state();
    await t.reveal(1);
    const rows = JSON.stringify(t.db.prepare("SELECT * FROM quiz_slot").all());
    expect(rows).not.toMatch(/TEST_TOPIC|TEST_FOCUS|test-only|"answer"/);
  });
});

describe("source files", () => {
  it("reports a changed pool mid-day without remapping, and resumes when the originals return", async () => {
    let current = fakeBank().bank;
    const t = await start(async () => { if (!current) throw new Error("No matching"); return current; });
    await t.state();
    await t.reveal(1); await t.answer(1);
    current = fakeBank({ version: "OTHER", size: 17 }).bank;
    await t.retry();
    expect(await t.state()).toMatchObject({ status: "source-changed" });
    expect((await t.reveal(2)).status).toBe(409);
    current = fakeBank().bank;
    await t.retry();
    expect(await t.state()).toMatchObject({ status: "answered", slot: 1 });
    expect((await t.progress()).shown).toBe(1);
  });

  it("prepares an unopened set again when the PDFs change", async () => {
    let current = fakeBank().bank;
    const t = await start(async () => current);
    await t.state();
    current = fakeBank({ version: "OTHER", size: 17 }).bank;
    await t.retry();
    expect(await t.state()).toMatchObject({ status: "ready" });
    expect((await t.reveal(1)).status).toBe(200);
  });

  it.each([
    ["missing folder", false, "folder-missing"],
    ["wrong PDF", true, "no-match"],
  ])("handles a %s with the real importer: no questions, other routes work, retry is safe", async (_name, create, problem) => {
    const { openPapers } = await import("../pyq-adapter/source.mjs");
    const dir = tempDir("pyq");
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    if (create) fs.writeFileSync(path.join(dir, "UPSC_Geography_PYQs_2016-2026.pdf"), "%PDF-1.4 TEST ONLY");
    const t = await start(openPapers, { folder: create ? dir : path.join(dir, "absent") });
    expect(await t.state()).toMatchObject({ status: "empty", available: 0, problem });
    expect(await t.retry()).toMatchObject({ connected: false, problem });
    expect((await t.get("/today")).status).toBe(200);
    expect(await (await t.get("/papers/references")).json()).toEqual([]);
    expect((await t.get("/papers/references/0")).status).toBe(404);
  });

  it("serves only listed reference scans and never counts them", async () => {
    const t = await start(async () => fakeBank().bank);
    expect(await (await t.get("/papers/references")).json()).toHaveLength(3);
    expect((await t.get("/papers/references/2")).headers.get("content-type")).toBe("image/png");
    for (const bad of ["3", "-1", "1.5", "abc", "..%2Fquiz.json"]) expect((await t.get(`/papers/references/${bad}`)).status).toBe(404);
    expect(await t.progress()).toEqual({ shown: 0, attempted: 0, scored: 0, correct: 0 });
  });
});

describe("private files", () => {
  const status = (port: number, url: string, host = `127.0.0.1:${port}`) =>
    new Promise<{ code: number; body: string }>((resolve, reject) => {
      http.get({ host: "127.0.0.1", port, path: url, headers: { host } }, (res) => {
        let body = "";
        res.on("data", (c) => { body += c; }).on("end", () => resolve({ code: res.statusCode!, body }));
      }).on("error", reject);
    });

  it("refuses requests that arrive under another host name", async () => {
    const t = await start(async () => fakeBank().bank);
    expect((await status(t.port, "/api/quiz", "example.com")).code).toBe(403);
    expect((await status(t.port, "/api/quiz")).code).toBe(200);
  });

  it("blocks the adapter and its zip on the Vite dev server in every URL form", async () => {
    const vite = await createVite({ server: { port: 0, strictPort: false, hmr: false, ws: false }, logLevel: "silent" });
    cleanups.push(() => vite.close());
    await vite.listen();
    const port = (vite.httpServer!.address() as AddressInfo).port;
    const root = process.cwd();
    for (const url of [
      "/pyq-adapter/quiz.json", "/pyq-adapter/quiz.json?import", "/pyq-adapter/quiz.json?raw", "/pyq-adapter/quiz.json?url",
      "/pyq-adapter/source.mjs", "/%70yq-adapter/quiz.json", "/PYQ-ADAPTER/quiz.json", "/src/../pyq-adapter/quiz.json",
      encodeURI(`/@fs${root}/pyq-adapter/quiz.json`), "/UPSC_PYQ_Adapter.zip",
    ]) {
      const r = await status(port, url);
      expect(r.code, url).toBe(403);
      expect(r.body, url).not.toContain('"answer"');
    }
    expect((await status(port, "/")).code).toBe(200);
  });
});
