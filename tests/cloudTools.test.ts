import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBook } from "../cloud/book.ts";
import { cachedBundle, splitFile, type SourceBundle } from "../cloud/bundle.ts";
import { requireLockedSite } from "../cloud/remote.ts";
import type { Ocr } from "../server/intake/words.ts";
import type { Env } from "../worker/env.ts";
import { tempDir } from "./helpers/fixtures.ts";
import { cover, testPaper } from "./helpers/makePdf.ts";

describe("book import", () => {
  it("reads every page, keeps PDF and printed page numbers, and knows a renamed copy", async () => {
    const dir = tempDir("book");
    const read = vi.fn(async () => []);
    const ocr = () => ({ read: read as unknown as Ocr["read"], close: async () => {} });
    const names = ["a.pdf", "renamed.pdf"].map((n) => path.join(dir, n));
    for (const f of names) fs.writeFileSync(f, testPaper(20, cover()));
    const input = { title: "TEST BOOK", edition: "TEST", subject: "Polity" as const, printedFrom: 2 };
    const [one, two] = await Promise.all(names.map((file) => buildBook({ ...input, file }, dir, { ocr: ocr() })));
    expect(two.ref).toBe(one.ref);
    expect(one.pages.map((p) => [p.page, p.label]).slice(0, 3)).toEqual([[1, null], [2, "1"], [3, "2"]]);
    expect(one.pages.some((p) => p.text.length > 600)).toBe(true); // the PDF's own text, without OCR
    expect(one.unread).toBe(one.pages.filter((p) => (p.text.match(/[A-Za-z]/g)?.length ?? 0) < 80).length);
    const original = Buffer.concat(one.pieces.filter((p) => p.original).sort((a, b) => a.seq - b.seq).map(one.read));
    expect(original.equals(fs.readFileSync(names[0]))).toBe(true);
    for (const p of one.pages) expect(one.pieces.some((x) => x.key === `scan/${p.asset}`)).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("before real data is sent", () => {
  afterEach(() => vi.unstubAllGlobals());
  const site = "https://test.example.workers.dev";
  const env = (seen: string | null) => ({ DB: { prepare: () => ({ first: async () => ({ owner_seen_at: seen }) }) } }) as unknown as Env;
  const answer = (status: number, location = "") => vi.stubGlobal("fetch", async () => new Response(null, { status, headers: location ? { location } : {} }));
  it("needs a sign-in page on every address and one real owner visit", async () => {
    const login = "https://test-team.cloudflareaccess.com/cdn-cgi/access/login/x";
    answer(200); await expect(requireLockedSite(env("yes"), site)).rejects.toThrow("not protecting");
    answer(403); await expect(requireLockedSite(env("yes"), site)).rejects.toThrow("not protecting");
    answer(302, "https://evil.example/login"); await expect(requireLockedSite(env("yes"), site)).rejects.toThrow("not protecting");
    answer(302, login); await expect(requireLockedSite(env(null), site)).rejects.toThrow("sign in as the owner");
    await expect(requireLockedSite(env("yes"), "http://127.0.0.1:8787")).rejects.toThrow("UPSC_SITE");
    await expect(requireLockedSite(env("yes"), site)).resolves.toBeUndefined();
  });
});

describe("import across several days", () => {
  it("reuses finished scans, starts again after a change, and refuses a changed original", async () => {
    const dir = tempDir("cache");
    const index = path.join(dir, "index.json"), pdf = path.join(dir, "original.pdf"), root = path.join(dir, "cache");
    fs.writeFileSync(index, "1");
    fs.writeFileSync(pdf, "TEST ORIGINAL");
    const pieces = [...splitFile("geo", pdf)].map((x) => x.piece);
    const build = vi.fn(async () => ({ version: "v", pieces }) as unknown as SourceBundle);
    const get = () => cachedBundle(root, [index, pdf], { geo: pdf }, build);
    await get();
    const again = await get();
    expect(build).toHaveBeenCalledTimes(1);
    expect(again.read(pieces[0]).toString()).toBe("TEST ORIGINAL");
    fs.writeFileSync(pdf, "TEST CHANGED!");
    expect(() => again.read(pieces[0])).toThrow("changed");
    await get();
    expect(build).toHaveBeenCalledTimes(2);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
