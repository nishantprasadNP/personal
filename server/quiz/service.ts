import { dayInZone } from "../../shared/calendar.ts";
import type { Clock } from "../../shared/clock.ts";
import {
  SET_SIZE, type AnswerResult, type Choice, type DaySummary, type ProgressTotals, type QuizState, type RevealedItem, type Verdict,
} from "../../shared/quizTypes.ts";
import type { Db } from "../db.ts";
import { buildPool, pickSet } from "./pool.ts";
import { itemId, type Candidate, type QuizItem, type ScanItem } from "./schema.ts";
import type { CandidateSource } from "./source.ts";

export class QuizError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: object = {}) {
    super(message);
  }
}

interface SlotRow {
  day: string;
  slot: number;
  item_id: string;
  item_json: string;
  revealed_at: string | null;
  choice: Choice | null;
  verdict: Verdict | null;
  correct_choice: Choice | null;
}

const itemOf = (row: SlotRow) => JSON.parse(row.item_json) as QuizItem;
const isScan = (item: QuizItem): item is ScanItem => "scan" in item;

export interface QuizOptions { db: Db; source: CandidateSource; clock: Clock; zone: string }
export type QuizService = ReturnType<typeof createQuizService>;

export function createQuizService({ db, source, clock, zone }: QuizOptions) {
  const today = () => dayInZone(clock(), zone);
  const slotsFor = (day: string) =>
    db.prepare("SELECT * FROM quiz_slot WHERE day = ? ORDER BY slot").all(day) as SlotRow[];

  /** Delete every slot that is not today's. Revealed items move the rotation cursor on. */
  const cleanup = db.transaction((day: string) => {
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM quiz_slot WHERE day <> ? AND revealed_at IS NOT NULL").get(day) as { n: number };
    if (n > 0) db.prepare("UPDATE totals SET pool_cursor = pool_cursor + ? WHERE id = 1").run(n);
    db.prepare("DELETE FROM quiz_slot WHERE day <> ?").run(day);
  });

  /** The last opened scan, in memory only, so opening a question renders it once. */
  let lastScan: { day: string; slot: number; version: string; png: Buffer } | null = null;
  let cleanedDay = "";
  /** Cheap enough to call every second: the database is touched only when the date changes. */
  function expire() {
    const day = today();
    if (day === cleanedDay) return;
    lastScan = null;
    cleanup(day);
    cleanedDay = day;
  }

  const createSet = db.transaction((day: string, items: QuizItem[]) => {
    const insert = db.prepare("INSERT INTO quiz_slot (day, slot, item_id, item_json) VALUES (?, ?, ?, ?)");
    items.forEach((c, i) => insert.run(day, i + 1, itemId(c), JSON.stringify(c)));
  });

  function summary(rows: SlotRow[]): DaySummary {
    const count = (f: (r: SlotRow) => boolean) => rows.filter(f).length;
    return {
      shown: count((r) => r.revealed_at !== null),
      attempted: count((r) => r.choice !== null),
      scored: count((r) => r.verdict === "correct" || r.verdict === "incorrect"),
      correct: count((r) => r.verdict === "correct"),
      pending: count((r) => r.verdict === "pending"),
      withdrawn: count((r) => r.verdict === "withdrawn"),
    };
  }

  function folderPool(): { items: QuizItem[]; skipped: number } {
    const { candidates, skipped } = source.load();
    const pool = buildPool(candidates);
    return { items: pool.items, skipped: skipped + pool.rejected };
  }

  /** Today's slots, creating the fixed set of ten if the pool allows it. */
  function ensureToday(day: string): { rows: SlotRow[] } | { available: number; skipped: number } | { changed: true } {
    if (lastScan?.day !== day) lastScan = null;
    cleanup(day);
    const scans = source.scans?.load() ?? null;
    let rows = slotsFor(day);
    if (rows.length > 0) {
      const missing = rows.some((r) => { const item = itemOf(r); return isScan(item) && !source.scans?.has(item.scan); });
      if (!missing) return { rows };
      // The PDFs changed. A started day is never remapped; an unopened set is safe to prepare again.
      if (rows.some((r) => r.revealed_at !== null)) return { changed: true };
      db.prepare("DELETE FROM quiz_slot WHERE day = ?").run(day);
    }
    const { items, skipped } = scans ? { items: scans.items as QuizItem[], skipped: 0 } : folderPool();
    if (items.length < SET_SIZE) return { available: items.length, skipped };
    const { pool_cursor } = db.prepare("SELECT pool_cursor FROM totals WHERE id = 1").get() as { pool_cursor: number };
    createSet(day, pickSet(items, pool_cursor));
    rows = slotsFor(day);
    return { rows };
  }

  function getState(): QuizState {
    const day = today();
    const r = ensureToday(day);
    if ("changed" in r) return { day, size: SET_SIZE, status: "source-changed", inputFolder: source.inputFolder };
    if (!("rows" in r)) {
      const base = { day, size: SET_SIZE, skipped: r.skipped, inputFolder: source.inputFolder, problem: source.scans?.problem() ?? null };
      return r.available === 0 ? { ...base, status: "empty", available: 0 } : { ...base, status: "shortfall", available: r.available };
    }
    const s = summary(r.rows);
    const last = [...r.rows].reverse().find((row) => row.revealed_at !== null);
    if (!last) return { day, size: SET_SIZE, status: "ready", shown: 0, summary: s };
    if (last.choice && last.verdict) {
      return { day, size: SET_SIZE, status: "answered", slot: last.slot, selected: last.choice, verdict: last.verdict, shown: s.shown, summary: s };
    }
    return { day, size: SET_SIZE, status: "revealed", slot: last.slot, shown: s.shown, summary: s };
  }

  function requireSlot(day: string, slot: number): SlotRow {
    const now = today();
    if (day !== now) throw new QuizError(409, "stale-day", "This set belongs to another day. Reload to get today’s set.", { day: now });
    const r = ensureToday(now);
    if ("changed" in r) throw new QuizError(409, "source-changed", "The PDFs used for today’s set are missing or different.");
    if (!("rows" in r)) throw new QuizError(409, "no-set", "There is no set for today.");
    const row = r.rows.find((x) => x.slot === slot);
    if (!row) throw new QuizError(404, "no-slot", "No such question in today’s set.");
    return row;
  }

  /** Revision cue and key link for an answered scan. Read again from the bank, never stored. */
  function officialFor(item: QuizItem, choice: Choice): Pick<AnswerResult, "official"> {
    if (!isScan(item)) return {};
    const { official } = source.scans!.grade(item.scan, choice);
    return official ? { official } : {};
  }

  const attemptOf = (row: SlotRow): AnswerResult | null =>
    row.choice && row.verdict
      ? {
          slot: row.slot, selected: row.choice, verdict: row.verdict, correctChoice: row.correct_choice, explanation: null,
          ...officialFor(itemOf(row), row.choice),
        }
      : null;

  /** Only the fields a learner may see before answering. The key is never copied here. */
  function publicItem(row: SlotRow): RevealedItem {
    const c = itemOf(row);
    if (isScan(c)) {
      return {
        day: row.day, slot: row.slot, size: SET_SIZE, source: c.source, subjects: c.subjects,
        stem: null, table: null, options: null, paperAvailable: false, attempt: attemptOf(row),
      };
    }
    const { year, paper, series, number, pdfPage, file } = c.source;
    return {
      day: row.day,
      slot: row.slot,
      size: SET_SIZE,
      source: { year, paper, series, number, pdfPage },
      subjects: c.subjects,
      stem: c.stem,
      table: c.table ?? null,
      options: { A: c.options.A, B: c.options.B, C: c.options.C, D: c.options.D },
      paperAvailable: Boolean(file && source.resolvePaper(file)),
      attempt: attemptOf(row),
    };
  }

  function requireOpenable(day: string, slot: number): SlotRow {
    const row = requireSlot(day, slot);
    if (slot > 1) {
      const prev = db.prepare("SELECT choice FROM quiz_slot WHERE day = ? AND slot = ?").get(day, slot - 1) as { choice: string | null };
      if (!prev.choice) throw new QuizError(409, "previous-unanswered", "Answer the current question first.");
    }
    return row;
  }

  async function scanPng(row: SlotRow, item: ScanItem): Promise<Buffer> {
    const { version } = item.scan;
    if (lastScan && lastScan.day === row.day && lastScan.slot === row.slot && lastScan.version === version) return lastScan.png;
    let png: Buffer;
    try {
      png = await source.scans!.render(item.scan);
    } catch {
      throw new QuizError(503, "scan-failed", "This question could not be read from the PDF. Nothing was counted. Please try again.");
    }
    if (today() === row.day) lastScan = { day: row.day, slot: row.slot, version, png };
    return png;
  }

  /** Deliberate reveal. Counts as shown only the first time. Items open strictly in order. */
  const reveal = db.transaction((day: string, slot: number): RevealedItem => {
    const row = requireOpenable(day, slot);
    if (!row.revealed_at) {
      db.prepare("UPDATE quiz_slot SET revealed_at = ? WHERE day = ? AND slot = ?").run(clock().toISOString(), day, slot);
      db.prepare("UPDATE totals SET shown = shown + 1 WHERE id = 1").run();
      row.revealed_at = "now";
    }
    return publicItem(row);
  });

  /** Render first, outside any transaction, then check everything again and count the reveal once. */
  async function open(day: string, slot: number): Promise<RevealedItem> {
    const row = requireOpenable(day, slot);
    const item = itemOf(row);
    if (isScan(item)) await scanPng(row, item);
    return reveal(day, slot);
  }

  /** The original scan of a question already opened today. Never counts anything. */
  async function scan(day: string, slot: number): Promise<Buffer> {
    const row = requireSlot(day, slot);
    const item = itemOf(row);
    if (!isScan(item)) throw new QuizError(404, "no-scan", "This question has no scan.");
    if (!row.revealed_at) throw new QuizError(409, "not-revealed", "Open this question first.");
    const png = await scanPng(row, item);
    requireSlot(day, slot); // midnight or a file change may have passed while rendering
    return png;
  }

  /** Save an answer once, in one transaction with the totals. A repeat returns the saved attempt. */
  const answer = db.transaction((day: string, slot: number, choice: Choice): AnswerResult => {
    const row = requireSlot(day, slot);
    if (!row.revealed_at) throw new QuizError(409, "not-revealed", "Open this question before answering.");
    const saved = attemptOf(row);
    if (saved) {
      if (saved.selected === choice) return saved;
      throw new QuizError(409, "already-answered", "This question was already answered.", { attempt: saved });
    }
    // The key comes from the source (latest official status), never from the learner.
    const item = itemOf(row);
    let key: Candidate["key"];
    if (isScan(item)) key = source.scans!.grade(item.scan, choice).key;
    else key = (source.load().candidates.find((c) => itemId(c) === row.item_id) ?? item).key;
    const verdict: Verdict =
      key.state === "verified" ? (key.choice === choice ? "correct" : "incorrect") : key.state;
    const correctChoice = key.state === "verified" ? key.choice : null;
    db.prepare(
      "UPDATE quiz_slot SET choice = ?, verdict = ?, correct_choice = ?, answered_at = ? WHERE day = ? AND slot = ?",
    ).run(choice, verdict, correctChoice, clock().toISOString(), day, slot);
    const scored = verdict === "correct" || verdict === "incorrect" ? 1 : 0;
    db.prepare("UPDATE totals SET attempted = attempted + 1, scored = scored + ?, correct = correct + ? WHERE id = 1")
      .run(scored, verdict === "correct" ? 1 : 0);
    return { slot, selected: choice, verdict, correctChoice, explanation: null, ...officialFor(item, choice) };
  });

  /** Path of the original paper for a revealed slot of today's set, or null. */
  function paperPath(slot: number): string | null {
    const row = slotsFor(today()).find((r) => r.slot === slot);
    if (!row?.revealed_at) return null;
    const item = itemOf(row);
    const file = isScan(item) ? undefined : item.source.file;
    return file ? source.resolvePaper(file) : null;
  }

  /** Cumulative counters for My Progress. No dates, items or answers. */
  function progress(): ProgressTotals {
    expire();
    return db.prepare("SELECT shown, attempted, scored, correct FROM totals WHERE id = 1").get() as ProgressTotals;
  }

  expire(); // remove stale rows on startup
  return { getState, reveal, open, scan, answer, paperPath, progress, expire };
}
