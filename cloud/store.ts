import { createHash } from "node:crypto";
import type { D1Database, D1PreparedStatement, KVNamespace } from "@cloudflare/workers-types";
import type { AssetPiece, SourceBundle } from "./bundle.ts";

/** Free plan limits, checked on 28 December 2026. Look at the Cloudflare limits pages again before Step B. */
export const FREE = { kvBytes: 1_000_000_000, kvWritesPerDay: 1_000, kvValueBytes: 25 * 1024 * 1024, d1Bytes: 500_000_000, d1RowBytes: 2_000_000 };
/** Room left for anything else in the account. */
const KEEP_FREE = { kvBytes: 50_000_000, writes: 100 };

export interface Target { DB: D1Database; MATERIALS: KVNamespace }
export interface Plan {
  version: string; items: number; scored: number; readingScans: number; values: number;
  scanBytes: number; originalBytes: number; databaseBytes: number;
  /** All KV bytes after this import, with older versions still kept. */
  totalBytes: number; newValues: number; writeDays: number;
  fits: boolean; fitsWithoutOriginals: boolean; problems: string[];
}
type Limits = typeof FREE;

const sum = (list: { bytes: number }[]) => list.reduce((n, p) => n + p.bytes, 0);
const jsonBytes = (b: SourceBundle) => Buffer.byteLength(b.papersJson) + Buffer.byteLength(b.sourcesJson) + Buffer.byteLength(b.referencesJson);

/** Work out sizes against the free limits. Writes nothing. `existing` are the values already stored. */
export function planImport(b: SourceBundle, existing: { key: string; bytes: number }[] = [], limits: Limits = FREE): Plan {
  const have = new Set(existing.map((e) => e.key));
  const fresh = b.pieces.filter((p) => !have.has(p.key));
  const originals = b.pieces.filter((p) => p.original);
  const freshOriginals = fresh.filter((p) => p.original);
  const totalBytes = sum(existing) + sum(fresh);
  // Text plus a generous allowance for row and index overhead.
  const databaseBytes = 2 * jsonBytes(b) + b.items.reduce((n, i) => n + 2 * (i.itemJson.length + (i.officialJson?.length ?? 0)) + 400, 0) + (b.scans.length + b.pieces.length + b.mains.length) * 500;
  const room = limits.kvBytes - KEEP_FREE.kvBytes;
  const problems: string[] = [];
  const base = b.pieces.every((p) => p.bytes <= limits.kvValueBytes) && databaseBytes <= limits.d1Bytes &&
    [b.papersJson, b.sourcesJson, b.referencesJson].every((j) => Buffer.byteLength(j) < limits.d1RowBytes);
  if (!base) problems.push("The list of questions or a single scan is too large for the free database or KV.");
  if (totalBytes > room) problems.push(`KV would hold ${totalBytes} bytes; the safe free limit is ${room}.`);
  return {
    version: b.version, items: b.items.length, scored: b.items.filter((i) => i.keyState === "verified").length, readingScans: b.scans.length, values: b.pieces.length,
    scanBytes: sum(b.pieces) - sum(originals), originalBytes: sum(originals), databaseBytes, totalBytes,
    newValues: fresh.length, writeDays: Math.ceil(fresh.length / (limits.kvWritesPerDay - KEEP_FREE.writes)),
    fits: base && totalBytes <= room, fitsWithoutOriginals: base && totalBytes - sum(freshOriginals) <= room, problems,
  };
}

/** The same set without the original PDFs. The originals stay on the laptop. */
export function withoutOriginals(b: SourceBundle): SourceBundle {
  const pieces = b.pieces.filter((p) => !p.original);
  return { ...b, version: createHash("sha256").update(`${b.version}:scans-only`).digest("hex").slice(0, 16), pieces };
}

export async function storedValues({ DB }: Target) {
  return (await DB.prepare("SELECT key, MAX(bytes) AS bytes FROM source_asset GROUP BY key").all<{ key: string; bytes: number }>()).results;
}

export async function batches(db: D1Database, statements: D1PreparedStatement[]) {
  for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
}

async function checkValue(kv: KVNamespace, p: Pick<AssetPiece, "key" | "bytes" | "sha256">): Promise<boolean> {
  const data = await kv.get(p.key, "arrayBuffer");
  return data !== null && data.byteLength === p.bytes && createHash("sha256").update(Buffer.from(data)).digest("hex") === p.sha256;
}

/**
 * Upload a source set beside the current one. Nothing the site uses changes here.
 * Safe to run again: finished values are skipped. Stops at the day's safe write limit and says how many remain.
 */
export async function stageImport(target: Target, b: SourceBundle, { limits = FREE, now = () => new Date() } = {}): Promise<{ plan: Plan; remaining: number }> {
  const { DB } = target;
  const plan = planImport(b, await storedValues(target), limits);
  if (!plan.fits) throw new Error(`Import refused. ${plan.problems.join(" ")}`);
  const v = b.version;
  await batches(DB, [
    DB.prepare("INSERT OR IGNORE INTO source_version (version, items, assets, bytes, papers_json, sources_json, references_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(v, b.items.length, b.pieces.length, sum(b.pieces), b.papersJson, b.sourcesJson, b.referencesJson, now().toISOString()),
    ...b.items.map((i, pos) => DB.prepare("INSERT OR IGNORE INTO source_item (version, pos, item_id, item_json, key_state, key_choice, official_json, asset) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(v, pos, i.itemId, i.itemJson, i.keyState, i.keyChoice, i.officialJson, i.asset)),
    ...b.scans.map((s) => DB.prepare("INSERT OR IGNORE INTO source_scan (version, name, asset) VALUES (?, ?, ?)").bind(v, s.name, s.asset)),
    ...b.mains.map((m) => DB.prepare("INSERT OR IGNORE INTO source_mains (version, year, paper, number, subject, topic, ref_index) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(v, m.year, m.paper, m.number, m.subject, m.topic, m.refIndex)),
  ]);
  return { plan, remaining: await uploadPieces(target, v, b.pieces, b.read, { limits, now }) };
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Store missing values and check each one. Returns how many are left for another day.
 * The day's writes are counted in D1, so running the command again on the same day cannot pass the free limit.
 */
export async function uploadPieces({ DB, MATERIALS }: Target, version: string, pieces: AssetPiece[], read: (p: AssetPiece) => Buffer, { limits = FREE, now = () => new Date() } = {}): Promise<number> {
  await batches(DB, pieces.map((p) => DB.prepare("INSERT OR IGNORE INTO source_asset (version, key, bytes, sha256, original, seq) VALUES (?, ?, ?, ?, ?, ?)").bind(version, p.key, p.bytes, p.sha256, p.original, p.seq)));
  // A value already checked for another version is the same value: its key holds its checksum.
  const done = new Map((await DB.prepare("SELECT key, MIN(verified_at) AS at FROM source_asset WHERE verified_at IS NOT NULL GROUP BY key").all<{ key: string; at: string }>()).results.map((r) => [r.key, r.at]));
  // By primary key: looking up by `key` alone reads the whole table for every value.
  const mark = (key: string, at: string) => DB.prepare("UPDATE source_asset SET verified_at = ? WHERE version = ? AND key = ? AND verified_at IS NULL").bind(at, version, key);
  await batches(DB, pieces.filter((p) => done.has(p.key)).map((p) => mark(p.key, done.get(p.key)!)));

  const utcDay = now().toISOString().slice(0, 10); // Cloudflare's daily limits reset at 00:00 UTC
  const writtenToday = [...done.values()].filter((at) => at.startsWith(utcDay)).length;
  const waiting = pieces.filter((p) => !done.has(p.key));
  const batch = waiting.slice(0, Math.max(0, limits.kvWritesPerDay - KEEP_FREE.writes - writtenToday));
  const next = batch.values();
  // A few at a time: each value is written, read back and only then marked.
  const work = async () => {
    for (const p of next) {
      await MATERIALS.put(p.key, new Uint8Array(read(p)));
      let ok = false;
      for (let wait = 0; !ok && wait < 4; wait++) { // KV can need a moment before a new value is readable
        if (wait) await pause(wait * 1500);
        ok = await checkValue(MATERIALS, p);
      }
      if (!ok) throw new Error("A stored value did not match its checksum. The current papers are unchanged.");
      await mark(p.key, now().toISOString()).run();
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  return waiting.length - batch.length;
}

/** Every value of a set is present, complete and unchanged. */
async function checkSet({ DB, MATERIALS }: Target, version: string, expected: number): Promise<Set<string>> {
  const pieces = (await DB.prepare("SELECT key, bytes, sha256, verified_at FROM source_asset WHERE version = ? ORDER BY key").bind(version)
    .all<{ key: string; bytes: number; sha256: string; verified_at: string | null }>()).results;
  if (pieces.length !== expected || pieces.some((p) => !p.verified_at)) throw new Error("This import is not finished. The current papers are unchanged.");
  const next = pieces.values();
  const work = async () => { for (const p of next) if (!(await checkValue(MATERIALS, p))) throw new Error("A stored value is missing or damaged. The current papers are unchanged."); };
  await Promise.all(Array.from({ length: 6 }, work));
  return new Set(pieces.map((p) => p.key));
}

/** Read every value back, then switch the site to this set in one step. Any gap leaves the current set in use. */
export async function activateImport({ DB, MATERIALS }: Target, version: string): Promise<void> {
  const row = await DB.prepare("SELECT items, assets FROM source_version WHERE version = ?").bind(version).first<{ items: number; assets: number }>();
  if (!row) throw new Error("This import is not finished. The current papers are unchanged.");
  const known = await checkSet({ DB, MATERIALS }, version, row.assets);
  const used = (await DB.prepare("SELECT asset FROM source_item WHERE version = ?1 UNION SELECT asset FROM source_scan WHERE version = ?1").bind(version).all<{ asset: string }>()).results;
  if (used.some((u) => !known.has(`scan/${u.asset}`))) throw new Error("A question has no scan. The current papers are unchanged.");
  const { meta } = await DB.prepare(
    `UPDATE app_state SET active_version = ?1 WHERE id = 1 AND (SELECT COUNT(*) FROM source_item WHERE version = ?1) = ?2
       AND (SELECT MAX(pos) + 1 FROM source_item WHERE version = ?1) = ?2`,
  ).bind(version, row.items).run();
  if (!meta.changes) throw new Error("The question list is not complete. The current papers are unchanged.");
}

export interface Totals { shown: number; attempted: number; scored: number; correct: number; poolCursor: number }

/** Bring earlier totals over once, into an unused app only. They are copied as sums, never replayed as attempts. */
export async function carryTotals({ DB }: Target, t: Totals, now = new Date()): Promise<boolean> {
  const whole = Object.values(t).every((n) => Number.isSafeInteger(n) && n >= 0);
  if (!whole || t.correct > t.scored || t.scored > t.attempted || t.attempted > t.shown) throw new Error("These totals do not add up. Nothing was copied.");
  const unused = `(SELECT totals_carried IS NULL FROM app_state WHERE id = 1) AND NOT EXISTS (SELECT 1 FROM quiz_slot WHERE revealed_at IS NOT NULL)`;
  const [totals] = await DB.batch([
    DB.prepare(`UPDATE totals SET shown = ?, attempted = ?, scored = ?, correct = ?, pool_cursor = ? WHERE id = 1 AND shown = 0 AND ${unused}`).bind(t.shown, t.attempted, t.scored, t.correct, t.poolCursor),
    DB.prepare(`UPDATE app_state SET totals_carried = ? WHERE id = 1 AND ${unused} AND (SELECT shown FROM totals WHERE id = 1) = ?`).bind(now.toISOString(), t.shown),
    // An unopened set prepared from the old position is made again.
    DB.prepare("DELETE FROM quiz_slot WHERE NOT EXISTS (SELECT 1 FROM quiz_slot WHERE revealed_at IS NOT NULL)"),
  ]);
  return totals.meta.changes > 0;
}

export interface LocalSlot { slot: number; itemId: string; revealedAt: string | null; choice: string | null; verdict: string | null; correctChoice: string | null; answeredAt: string | null }

/**
 * Bring over a set already started today on the laptop, with its answers. Its counts are already in the totals.
 * Only into an unused app, and only when every question exists in the active set.
 */
export async function carryToday({ DB }: Target, day: string, slots: LocalSlot[]): Promise<boolean> {
  const found = (await DB.prepare("SELECT i.item_id, i.pos, i.version FROM app_state a JOIN source_item i ON i.version = a.active_version WHERE a.id = 1").all<{ item_id: string; pos: number; version: string }>()).results;
  const at = new Map(found.map((f) => [f.item_id, f]));
  if (slots.length !== 10 || slots.some((s) => !at.has(s.itemId))) return false;
  const unused = "NOT EXISTS (SELECT 1 FROM quiz_slot WHERE revealed_at IS NOT NULL)";
  // The marker row keeps the whole copy in one step: either all ten arrive or none.
  const results = await DB.batch([
    DB.prepare(`DELETE FROM quiz_slot WHERE ${unused}`),
    DB.prepare(`INSERT INTO quiz_slot (day, slot, item_id, version, pos, revealed_at, choice, verdict, correct_choice, answered_at)
      SELECT ?1, j.value ->> 'slot', j.value ->> 'itemId', j.value ->> 'version', j.value ->> 'pos', j.value ->> 'revealedAt', j.value ->> 'choice', j.value ->> 'verdict', j.value ->> 'correctChoice', j.value ->> 'answeredAt'
      FROM json_each(?2) j WHERE NOT EXISTS (SELECT 1 FROM quiz_slot)`)
      .bind(day, JSON.stringify(slots.map((s) => ({ ...s, pos: at.get(s.itemId)!.pos, version: at.get(s.itemId)!.version })))),
  ]);
  return results[1].meta.changes > 0;
}

export interface BookBundle {
  ref: string; title: string; edition: string; subject: string; unread: number;
  pages: { page: number; label: string | null; text: string; asset: string }[];
  pieces: AssetPiece[];
  read: (p: AssetPiece) => Buffer;
}

/** Store one book beside the others. It is used only after every page is verified. Safe to run again. */
export async function importBook(target: Target, b: BookBundle, { limits = FREE, now = () => new Date() } = {}): Promise<{ remaining: number }> {
  const { DB } = target;
  const stored = await storedValues(target);
  const total = sum(stored);
  const have = new Set(stored.map((v) => v.key));
  const added = sum(b.pieces.filter((p) => !have.has(p.key)));
  const room = limits.kvBytes - KEEP_FREE.kvBytes - total;
  if (added > room) throw new Error(`Import refused. This book needs ${added} bytes and ${Math.max(0, room)} are free. Existing books and papers are unchanged.`);
  const version = `book:${b.ref}`;
  await DB.prepare("INSERT OR IGNORE INTO book (ref, title, edition, subject, pages, unread) VALUES (?, ?, ?, ?, ?, ?)").bind(b.ref, b.title, b.edition, b.subject, b.pages.length, b.unread).run();
  for (const p of b.pages) {
    await DB.batch([
      DB.prepare("INSERT OR IGNORE INTO book_page (book, page, label, asset) VALUES (?, ?, ?, ?)").bind(b.ref, p.page, p.label, p.asset),
      DB.prepare("INSERT OR IGNORE INTO book_text (rowid, text) SELECT id, ?3 FROM book_page WHERE book = ?1 AND page = ?2 AND id NOT IN (SELECT rowid FROM book_text WHERE rowid = book_page.id)").bind(b.ref, p.page, p.text),
    ]);
  }
  const remaining = await uploadPieces(target, version, b.pieces, b.read, { limits, now });
  if (remaining) return { remaining };
  await checkSet(target, version, b.pieces.length);
  await DB.prepare("UPDATE book SET active = 1 WHERE ref = ?1 AND (SELECT COUNT(*) FROM book_page WHERE book = ?1) = pages").bind(b.ref).run();
  return { remaining: 0 };
}
