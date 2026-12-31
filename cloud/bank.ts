import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { AssetPiece } from "./bundle.ts";
import { batches, FREE, storedValues, uploadPieces, type Target } from "./store.ts";

/** Written once by a person or tool that compared every position. Without it no mirrored key is used for scoring. */
export interface BankReview {
  keys: Record<string, { sha256: string; positions: number; answers: string }>;
  /** Existing quiz question -> its original in the bank. Only questions whose full prompt and option order were compared. */
  links: Record<string, { id: string; officialAnswer: string | null }>;
  /** Clips that were cut off, with a complete copy beside the review file. */
  repaired: Record<string, string>;
}
interface PackPaper { year: number; stage: "Prelims" | "Mains"; paper: string; series?: string; sha256: string; source: string }
interface PackKey { status: string; answers: string; keySource: string; sourceType: string; keyImage: string; keyImageSha256: string }
interface PackQuestion { id: string; paperId: string; number: number; pages: number[]; status: string; locator: [number, number] | null }
interface PackNote { expectedKey: string; keyStatus: string; why: string; options: Record<string, string>; studyReferences: string[] }

type Row = (string | number | null)[];
const TABLES = {
  bank_paper: ["id", "year", "stage", "paper", "series", "questions", "source"],
  bank_scan: ["paper_id", "page", "asset"],
  bank_question: ["paper_id", "number", "status", "pages_json", "locator_json"],
  bank_answer: ["paper_id", "number", "state", "mark", "key_url", "key_host", "why", "options_json", "refs_json"],
  bank_link: ["item_id", "paper_id", "number", "asset"], // last: this is what switches scoring on
} as const;
type Table = keyof typeof TABLES;
export interface Bank { rows: Record<Table, Row[]>; pieces: AssetPiece[]; read: (p: AssetPiece) => Buffer }

const ASSETS = "bank:2016-2026";
const sha = (d: Buffer) => createHash("sha256").update(d).digest("hex");

/** Read and check the supplied pack. Its own scoring.mjs decides which answers may be used. */
export async function readBank(dir: string, review: BankReview, reviewDir: string): Promise<Bank> {
  const json = <T>(name: string) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as T;
  const papers = json<Record<string, PackPaper>>("papers.json"), keys = json<Record<string, PackKey>>("keys.json"), questions = json<PackQuestion[]>("questions.json");
  const notes = json<Record<string, PackNote>>("feedback.json"), scans = json<Record<string, { sha256: string }>>("scans.json");
  const { inspect } = (await import(pathToFileURL(path.resolve(dir, "scoring.mjs")).href)) as { inspect: (row: object) => { eligible: boolean; reason?: string; letter?: string } };

  const files = new Map<string, string>(), pieces = new Map<string, AssetPiece>();
  const asset = (file: string, expected?: string) => {
    const data = fs.readFileSync(file), sha256 = sha(data);
    if (expected && expected !== sha256) throw new Error(`${path.basename(file)} does not match its checksum.`);
    files.set(sha256, file);
    pieces.set(sha256, { key: `scan/${sha256}`, sha256, bytes: data.length, original: null, seq: 0 });
    return sha256;
  };
  const rows: Bank["rows"] = { bank_paper: [], bank_scan: [], bank_question: [], bank_answer: [], bank_link: [] };
  for (const [name, s] of Object.entries(scans)) {
    const m = /^scans\/(\d{4}-(?:P1|M[123]))-(\d+)\.jpg$/.exec(name);
    if (!m) throw new Error(`Unexpected scan ${name}.`);
    rows.bank_scan.push([m[1], Number(m[2]), asset(path.join(dir, name), s.sha256)]);
  }
  const page = new Set(rows.bank_scan.map(([p, n]) => `${p}/${n}`));
  const count = new Map<string, number>(), state = new Map<string, { state: string; mark: string | null }>();
  for (const q of questions) {
    const p = papers[q.paperId], k = keys[p.year];
    if (q.pages.some((n) => !page.has(`${q.paperId}/${n}`))) throw new Error(`${q.id} has no page.`);
    count.set(q.paperId, (count.get(q.paperId) ?? 0) + 1);
    let status = "reading";
    if (p.stage === "Prelims") {
      const seen = review.keys[p.year], letter = k.answers[q.number - 1];
      if (sha(fs.readFileSync(path.join(dir, k.keyImage))) !== k.keyImageSha256) throw new Error(`The ${p.year} key image changed.`);
      const passed = seen?.sha256 === k.keyImageSha256 && seen.positions === 100 && seen.answers === k.answers;
      const verdict = inspect({ id: q.id, stage: p.stage, year: p.year, paper: p.paper, series: p.series, number: q.number, paperSha256: p.sha256, pages: q.pages, complete: true, optionOrderVerified: true, reviewedKeyImageSha256: seen?.sha256, keyReviewPassed: passed });
      if (verdict.eligible !== (k.status === "final" && letter !== "X" && (passed || k.sourceType === "UPSC direct"))) throw new Error(`${q.id} was judged in two ways.`);
      const final = verdict.eligible ? "verified" : k.status === "final" && letter === "X" && passed ? "withdrawn" : "provisional";
      status = { verified: "scored", withdrawn: "dropped", provisional: "provisional" }[final];
      const mark = letter === "X" ? null : letter, n = notes[q.id];
      const usable = n && n.expectedKey === letter && n.keyStatus === k.status && n.why.trim() && "ABCD".split("").every((o) => n.options[o]?.trim());
      state.set(q.id, { state: final, mark });
      rows.bank_answer.push([q.paperId, q.number, final, mark, k.keySource, k.sourceType, usable ? n.why : null, usable ? JSON.stringify(n.options) : null, usable ? JSON.stringify(n.studyReferences.filter((u) => /^https:\/\//.test(u))) : null]);
    }
    rows.bank_question.push([q.paperId, q.number, status, JSON.stringify(q.pages), q.locator ? JSON.stringify(q.locator) : null]);
  }
  for (const [id, p] of Object.entries(papers)) rows.bank_paper.push([id, p.year, p.stage, p.paper, p.series ?? null, count.get(id) ?? 0, p.source]);
  for (const [item, link] of Object.entries(review.links)) {
    const a = state.get(link.id), m = /^(\d{4}-P1)-A-(\d{3})$/.exec(link.id);
    if (!a || !m) throw new Error(`${item} points to no question.`);
    if (link.officialAnswer && (a.state !== "verified" || a.mark !== link.officialAnswer)) throw new Error(`${item} has a different official answer. Nothing was imported.`);
    const fixed = review.repaired[item];
    rows.bank_link.push([item, m[1], Number(m[2]), fixed ? asset(path.join(reviewDir, fixed)) : null]);
  }
  return { rows, pieces: [...pieces.values()], read: (p) => fs.readFileSync(files.get(p.sha256)!) };
}

const countRows = async ({ DB }: Target) =>
  (await DB.batch<{ n: number }>((Object.keys(TABLES) as Table[]).map((t) => DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`)))).map((r) => r.results[0].n);

export interface BankPlan { newValues: number; newBytes: number; totalBytes: number; have: number[]; want: number[]; fits: boolean }
export async function planBank(target: Target, bank: Bank): Promise<BankPlan> {
  const stored = await storedValues(target), known = new Set(stored.map((v) => v.key));
  const fresh = bank.pieces.filter((p) => !known.has(p.key)), newBytes = fresh.reduce((n, p) => n + p.bytes, 0);
  const totalBytes = stored.reduce((n, v) => n + v.bytes, 0) + newBytes;
  return { newValues: fresh.length, newBytes, totalBytes, have: await countRows(target), want: Object.values(bank.rows).map((r) => r.length), fits: totalBytes <= FREE.kvBytes - 50_000_000 };
}

/** Add what is missing, scans first. Existing questions, answers, totals and today's set are never written. Safe to run again. */
export async function importBank(target: Target, bank: Bank, options: Parameters<typeof uploadPieces>[4] = {}): Promise<{ remaining: number; added: number }> {
  if (!(await planBank(target, bank)).fits) throw new Error("Import refused. The scans do not fit the free storage.");
  const { DB } = target;
  const remaining = await uploadPieces(target, ASSETS, bank.pieces, bank.read, options);
  if (remaining) return { remaining, added: 0 };
  const before = (await countRows(target)).reduce((a, b) => a + b, 0);
  for (const t of Object.keys(TABLES) as Table[]) {
    const columns = TABLES[t], rows = bank.rows[t], n = columns.length, step = Math.floor(90 / n); // D1 allows 100 values in one statement
    const statements = [];
    for (let i = 0; i < rows.length; i += step) {
      const part = rows.slice(i, i + step);
      statements.push(DB.prepare(`INSERT INTO ${t} (${columns.join(", ")}) VALUES ${part.map(() => `(${columns.map(() => "?").join(", ")})`).join(", ")} ON CONFLICT DO NOTHING`).bind(...part.flat()));
    }
    await batches(DB, statements);
    // Read back: what is stored must be exactly what was checked.
    const saved = (await DB.prepare(`SELECT ${columns.join(", ")} FROM ${t}`).all<Record<string, string | number | null>>()).results.map((r) => JSON.stringify(columns.map((c) => r[c]))).sort();
    if (JSON.stringify(saved) !== JSON.stringify(rows.map((r) => JSON.stringify(r)).sort())) throw new Error(`${t} holds something different from the checked pack. Later steps were not run.`);
  }
  return { remaining: 0, added: (await countRows(target)).reduce((a, b) => a + b, 0) - before };
}
