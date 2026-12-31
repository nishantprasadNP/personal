import { dayInZone } from "../shared/calendar.ts";
import type { Subject } from "../shared/calendarSchema.ts";
import type { Clock } from "../shared/clock.ts";
import {
  SET_SIZE, type AnswerResult, type Choice, type DaySummary, type ProgressTotals, type QuizState, type RevealedItem, type SourceRef, type Verdict,
} from "../shared/quizTypes.ts";
import { ANSWER_COLUMNS, effectiveKey, joinBank, studyNote, type BankAnswer } from "./bank.ts";
import { HttpError, type Env } from "./env.ts";
import { loadScan } from "./scans.ts";
import { rollStudyDay } from "./study.ts";

/** What the notes may know about today's set. Never the key. */
export interface TodayItem { source: SourceRef; subjects: Subject[]; topic: string | null; vocab: string | null; focus: string | null }

interface Row extends BankAnswer {
  day: string; slot: number; item_id: string; version: string;
  revealed_at: string | null; choice: Choice | null; verdict: Verdict | null; correct_choice: Choice | null;
  item_json: string | null; key_state: "verified" | "pending" | "withdrawn"; key_choice: Choice | null; official_json: string | null; asset: string; linked: 0 | 1;
}
interface Active { active_version: string | null; items: number | null }

const ROWS = `SELECT s.day, s.slot, s.item_id, s.version, s.revealed_at, s.choice, s.verdict, s.correct_choice,
    i.item_json, i.key_state, i.key_choice, i.official_json, COALESCE(l.asset, i.asset) AS asset,
    l.item_id IS NOT NULL AS linked, ${ANSWER_COLUMNS}
  FROM quiz_slot s LEFT JOIN source_item i ON i.version = s.version AND i.pos = s.pos ${joinBank("s.item_id")} WHERE s.day = ? ORDER BY s.slot`;

/** Ten items from the rotation cursor onward, cycling. One statement, so two tabs can never create a mixed set. */
const CREATE_SET = `INSERT INTO quiz_slot (day, slot, item_id, version, pos)
  SELECT ?1, (i.pos - t.pool_cursor % v.items + v.items) % v.items + 1, i.item_id, i.version, i.pos
  FROM app_state a JOIN source_version v ON v.version = a.active_version JOIN source_item i ON i.version = v.version JOIN totals t ON t.id = 1
  WHERE a.id = 1 AND v.items >= ${SET_SIZE} AND (i.pos - t.pool_cursor % v.items + v.items) % v.items < ${SET_SIZE}
    AND NOT EXISTS (SELECT 1 FROM quiz_slot WHERE day >= ?1)`;

/** An unopened slot whose earlier question is answered. */
const OPENABLE = `EXISTS (SELECT 1 FROM quiz_slot q WHERE q.day = ?1 AND q.slot = ?2 AND q.revealed_at IS NULL
  AND (?2 = 1 OR EXISTS (SELECT 1 FROM quiz_slot p WHERE p.day = ?1 AND p.slot = ?2 - 1 AND p.choice IS NOT NULL)))`;
const ANSWERABLE = `EXISTS (SELECT 1 FROM quiz_slot q WHERE q.day = ?1 AND q.slot = ?2 AND q.revealed_at IS NOT NULL AND q.choice IS NULL)`;

/**
 * The daily quiz on D1, with the same rules and answers as server/quiz/service.ts.
 * D1 has no open transactions, so each change is one conditional batch: counters move only if the slot does.
 */
export function createQuiz(env: Env, clock: Clock, zone: string) {
  const db = env.DB;
  const today = () => dayInZone(clock(), zone);

  /** Remove earlier days. Opened items move the rotation on. Never touches a newer day, so a late request is harmless. */
  async function expire(day: string) {
    await db.batch([
      db.prepare("UPDATE totals SET pool_cursor = pool_cursor + (SELECT COUNT(*) FROM quiz_slot WHERE day < ?1 AND revealed_at IS NOT NULL) WHERE id = 1").bind(day),
      db.prepare("DELETE FROM quiz_slot WHERE day < ?1").bind(day),
    ]);
  }

  async function read(day: string) {
    const [rows, stale, active] = await db.batch([
      db.prepare(ROWS).bind(day),
      db.prepare("SELECT 1 FROM quiz_slot WHERE day < ? LIMIT 1").bind(day),
      db.prepare("SELECT a.active_version, v.items FROM app_state a LEFT JOIN source_version v ON v.version = a.active_version WHERE a.id = 1"),
    ]);
    return { rows: rows.results as unknown as Row[], stale: stale.results.length > 0, active: active.results[0] as unknown as Active };
  }

  /** Today's slots, preparing the fixed set of ten when the pool allows it. */
  async function ensureToday(day: string): Promise<{ rows: Row[] } | { available: number; imported: boolean } | { changed: true }> {
    let { rows, stale, active } = await read(day);
    if (stale) await expire(day);
    if (rows.length) {
      const started = rows.some((r) => r.revealed_at);
      if (started) return rows.some((r) => r.item_json === null) ? { changed: true } : { rows };
      if (rows[0].version === active.active_version) return { rows };
      // Another source set became active before today's first question: prepare again.
      await db.prepare("DELETE FROM quiz_slot WHERE day = ?1 AND NOT EXISTS (SELECT 1 FROM quiz_slot WHERE day = ?1 AND revealed_at IS NOT NULL)").bind(day).run();
    }
    const available = active.items ?? 0;
    if (available < SET_SIZE) return { available, imported: active.active_version !== null };
    await db.prepare(CREATE_SET).bind(day).run();
    ({ rows } = await read(day));
    if (!rows.length) throw staleDay(today()); // a newer day already exists
    return { rows };
  }

  const staleDay = (day: string) => new HttpError(409, "stale-day", "This set belongs to another day. Reload to get today’s set.", { day });

  function summary(rows: Row[]): DaySummary {
    const count = (f: (r: Row) => boolean) => rows.filter(f).length;
    return {
      shown: count((r) => r.revealed_at !== null),
      attempted: count((r) => r.choice !== null),
      scored: count((r) => r.verdict === "correct" || r.verdict === "incorrect"),
      correct: count((r) => r.verdict === "correct"),
      pending: count((r) => r.verdict === "pending"),
      withdrawn: count((r) => r.verdict === "withdrawn"),
    };
  }

  async function getState(): Promise<QuizState> {
    const day = today();
    const base = { day, size: SET_SIZE };
    const r = await ensureToday(day);
    if ("changed" in r) return { ...base, status: "source-changed", inputFolder: "", hosted: true };
    if (!("rows" in r)) {
      const none = { ...base, skipped: 0, inputFolder: "", hosted: true as const, problem: r.imported ? null : ("not-imported" as const) };
      return r.available === 0 ? { ...none, status: "empty", available: 0 } : { ...none, status: "shortfall", available: r.available };
    }
    const s = summary(r.rows);
    const last = r.rows.findLast((row) => row.revealed_at !== null);
    if (!last) return { ...base, status: "ready", shown: 0, summary: s };
    if (last.choice && last.verdict) {
      return { ...base, status: "answered", slot: last.slot, selected: last.choice, verdict: last.verdict, shown: s.shown, summary: s };
    }
    return { ...base, status: "revealed", slot: last.slot, shown: s.shown, summary: s };
  }

  async function requireSlot(day: string, slot: number): Promise<{ row: Row; rows: Row[] }> {
    const now = today();
    if (day !== now) throw staleDay(now);
    const r = await ensureToday(now);
    if ("changed" in r) throw new HttpError(409, "source-changed", "The papers used for today’s set are missing or different.");
    if (!("rows" in r)) throw new HttpError(409, "no-set", "There is no set for today.");
    const row = r.rows.find((x) => x.slot === slot);
    if (!row) throw new HttpError(404, "no-slot", "No such question in today’s set.");
    return { row, rows: r.rows };
  }

  const official = (row: Row): Pick<AnswerResult, "official"> => (row.official_json ? { official: JSON.parse(row.official_json) } : {});
  const attemptOf = (row: Row): AnswerResult | null => {
    if (!row.choice || !row.verdict) return null;
    const study = studyNote(row, row.correct_choice);
    return { slot: row.slot, selected: row.choice, verdict: row.verdict, correctChoice: row.correct_choice, explanation: null, ...official(row), ...(study ? { study } : {}) };
  };

  /** Only what a learner may see before answering. The key columns are never copied here. */
  function publicItem(row: Row): RevealedItem {
    const { source, subjects } = JSON.parse(row.item_json!) as { source: SourceRef; subjects: string[] };
    if (row.linked && source.series === "?") source.series = "A"; // matched to the Series A original
    return { day: row.day, slot: row.slot, size: SET_SIZE, source, subjects, stem: null, table: null, options: null, paperAvailable: false, attempt: attemptOf(row) };
  }

  /** Deliberate reveal. The scan must load first; the reveal is then counted once, whatever else is running. */
  async function open(day: string, slot: number): Promise<RevealedItem> {
    const { row, rows } = await requireSlot(day, slot);
    if (row.revealed_at) return publicItem(row);
    if (slot > 1 && !rows[slot - 2].choice) throw new HttpError(409, "previous-unanswered", "Answer the current question first.");
    await loadScan(env, row.asset);
    if (today() !== day) throw staleDay(today()); // midnight passed while the scan was loading
    await db.batch([
      db.prepare(`UPDATE totals SET shown = shown + 1 WHERE id = 1 AND ${OPENABLE}`).bind(day, slot),
      db.prepare(`UPDATE quiz_slot SET revealed_at = ?3 WHERE day = ?1 AND slot = ?2 AND ${OPENABLE}`).bind(day, slot, clock().toISOString()),
    ]);
    const saved = (await requireSlot(day, slot)).row; // another tab may have opened it first
    if (!saved.revealed_at) throw new HttpError(409, "previous-unanswered", "Answer the current question first.");
    return publicItem(saved);
  }

  /** The scan of a question already opened today. Never counts anything. */
  async function scan(day: string, slot: number) {
    const { row } = await requireSlot(day, slot);
    if (!row.revealed_at) throw new HttpError(409, "not-revealed", "Open this question first.");
    return loadScan(env, row.asset);
  }

  async function answer(day: string, slot: number, choice: Choice): Promise<AnswerResult> {
    const { row } = await requireSlot(day, slot);
    if (!row.revealed_at) throw new HttpError(409, "not-revealed", "Open this question before answering.");
    if (!row.choice) {
      // The newest imported official key for this exact question, never anything from the browser.
      const latest = await db.prepare(
        `SELECT i.key_state, i.key_choice, b.state AS bank_state, b.mark AS bank_mark FROM app_state a JOIN source_item i ON i.version = a.active_version ${joinBank("i.item_id")} WHERE a.id = 1 AND i.item_id = ?`,
      ).bind(row.item_id).first<Pick<Row, "key_state" | "key_choice" | "bank_state" | "bank_mark">>();
      const key = effectiveKey(latest ?? row);
      const verdict: Verdict = key.key_state === "verified" ? (key.key_choice === choice ? "correct" : "incorrect") : key.key_state;
      const scored = key.key_state === "verified" ? 1 : 0;
      if (today() !== day) throw staleDay(today());
      await db.batch([
        rollStudyDay(db, day),
        db.prepare(`UPDATE totals SET attempted = attempted + 1, scored = scored + ?3, correct = correct + ?4,
          active_days = active_days + ((SELECT active FROM study_day WHERE id = 1) = 0) WHERE id = 1 AND ${ANSWERABLE}`)
          .bind(day, slot, scored, verdict === "correct" ? 1 : 0),
        db.prepare(`UPDATE study_day SET active = 1 WHERE id = 1 AND ${ANSWERABLE}`).bind(day, slot),
        db.prepare(`UPDATE quiz_slot SET choice = ?3, verdict = ?4, correct_choice = ?5, answered_at = ?6 WHERE day = ?1 AND slot = ?2 AND ${ANSWERABLE}`)
          .bind(day, slot, choice, verdict, key.key_choice, clock().toISOString()),
      ]);
    }
    // Read back what was saved: a second tab or a double click gets the first answer.
    const saved = attemptOf(row) ?? attemptOf((await requireSlot(day, slot)).row);
    if (!saved) throw staleDay(today());
    if (saved.selected !== choice) throw new HttpError(409, "already-answered", "This question was already answered.", { attempt: saved });
    return saved;
  }

  async function progress(): Promise<ProgressTotals> {
    const day = today();
    if (await db.prepare("SELECT 1 FROM quiz_slot WHERE day < ? LIMIT 1").bind(day).first()) await expire(day);
    return (await db.prepare("SELECT shown, attempted, scored, correct FROM totals WHERE id = 1").first<ProgressTotals>())!;
  }

  async function todayItems(): Promise<{ version: string; items: TodayItem[] } | null> {
    const r = await ensureToday(today());
    if (!("rows" in r)) return null;
    return {
      version: r.rows[0].version,
      items: r.rows.map((row) => {
        const { source, subjects, vocab = null } = JSON.parse(row.item_json!);
        const cue = row.official_json ? JSON.parse(row.official_json) : null;
        return { source, subjects, vocab, topic: cue?.topic ?? null, focus: cue?.focus ?? null };
      }),
    };
  }

  /** After an answer: is there a finished book note on the same idea? */
  async function noteFor(day: string, slot: number): Promise<string | null> {
    const row = (await requireSlot(day, slot)).row;
    const topic = row.official_json ? (JSON.parse(row.official_json).topic as string) : null;
    if (!topic || !row.choice) return null;
    const { subjects } = JSON.parse(row.item_json!) as { subjects: string[] };
    return (await db.prepare("SELECT 1 FROM note WHERE day = ? AND topic_key = ? AND status = 'ready'").bind(day, `${subjects[0]}/${topic}`).first()) ? topic : null;
  }

  return { getState, open, scan, answer, progress, todayItems, noteFor };
}
