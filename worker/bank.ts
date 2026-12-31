import type { BankCheck, BankPaper, BankQuestion, StudyNote } from "../shared/bankTypes.ts";
import { dayInZone } from "../shared/calendar.ts";
import type { Clock } from "../shared/clock.ts";
import type { PaperRow, PapersStatus, SourcesView } from "../shared/paperTypes.ts";
import type { Choice, Verdict } from "../shared/quizTypes.ts";
import { HttpError, type Env } from "./env.ts";
import { loadScan } from "./scans.ts";

/** What the bank knows about one question. `null` everywhere when the question is not linked to the bank. */
export interface BankAnswer {
  bank_state: "verified" | "withdrawn" | "provisional" | null; bank_mark: Choice | null;
  key_url: string | null; key_host: string | null; why: string | null; options_json: string | null; refs_json: string | null;
}
export const ANSWER_COLUMNS = "b.state AS bank_state, b.mark AS bank_mark, b.key_url, b.key_host, b.why, b.options_json, b.refs_json";
/** Joins a quiz question, by its own id, to its original in the bank. Both are primary key lookups. */
export const joinBank = (itemId: string) => `LEFT JOIN bank_link l ON l.item_id = ${itemId} LEFT JOIN bank_answer b ON b.paper_id = l.paper_id AND b.number = l.number`;

type Key = { key_state: "verified" | "pending" | "withdrawn"; key_choice: Choice | null };

/** The imported key first. A final, checked key from the bank only fills a gap; a provisional one never does. */
export function effectiveKey(k: Key & Pick<BankAnswer, "bank_state" | "bank_mark">): Key {
  if (k.key_state !== "pending") return { key_state: k.key_state, key_choice: k.key_choice };
  if (k.bank_state === "verified" && k.bank_mark) return { key_state: "verified", key_choice: k.bank_mark };
  return { key_state: k.bank_state === "withdrawn" ? "withdrawn" : "pending", key_choice: null };
}

/** Notes are shown only beside the exact final answer they were written for. */
export function studyNote(b: BankAnswer, correct: Choice | null): StudyNote | null {
  if (b.bank_state !== "verified" || !correct || b.bank_mark !== correct || !b.why || !b.options_json) return null;
  return { why: b.why, options: JSON.parse(b.options_json), refs: JSON.parse(b.refs_json ?? "[]"), keyUrl: b.key_url!, keyHost: b.key_host! };
}

const PAPER = /^20\d\d-(?:P1|M[123])$/;
const none = () => new HttpError(404, "no-question", "No such question.");

/** Browsing every imported question. It never opens, scores or counts anything. */
export function createBank(env: Env, clock: Clock, zone: string) {
  const db = env.DB;

  async function papers(): Promise<BankPaper[]> {
    return (await db.prepare("SELECT id, year, stage, paper, series, questions, source FROM bank_paper ORDER BY year DESC, stage DESC, paper").all<BankPaper>()).results;
  }

  async function questions(paper: string): Promise<BankQuestion[]> {
    if (!PAPER.test(paper)) throw none();
    const rows = (await db.prepare("SELECT number, status, pages_json, locator_json FROM bank_question WHERE paper_id = ? ORDER BY number").bind(paper)
      .all<{ number: number; status: BankQuestion["status"]; pages_json: string; locator_json: string | null }>()).results;
    if (!rows.length) throw none();
    return rows.map((r) => ({ number: r.number, status: r.status, pages: JSON.parse(r.pages_json), at: r.locator_json ? JSON.parse(r.locator_json) : null }));
  }

  async function scan(paper: string, page: number) {
    const row = PAPER.test(paper) ? await db.prepare("SELECT asset FROM bank_scan WHERE paper_id = ? AND page = ?").bind(paper, page).first<{ asset: string }>() : null;
    if (!row) throw new HttpError(404, "no-scan", "No such scan.");
    return loadScan(env, row.asset);
  }

  /** Practice outside the daily ten. Nothing is saved, so My Progress never changes. */
  async function check(paper: string, number: number, choice: Choice): Promise<BankCheck> {
    const [found, waiting] = await db.batch([
      db.prepare(`SELECT ${ANSWER_COLUMNS} FROM bank_answer b WHERE b.paper_id = ? AND b.number = ?`).bind(paper, number),
      db.prepare("SELECT 1 FROM bank_link l JOIN quiz_slot s ON s.day = ?3 AND s.item_id = l.item_id WHERE l.paper_id = ?1 AND l.number = ?2 AND s.choice IS NULL").bind(paper, number, dayInZone(clock(), zone)),
    ]);
    const b = found.results[0] as unknown as BankAnswer | undefined;
    if (!b) throw none(); // also every Mains question: there is nothing to choose
    if (waiting.results.length) throw new HttpError(409, "in-todays-set", "This question is in today’s ten. Answer it there first.");
    const key = effectiveKey({ key_state: "pending", key_choice: null, ...b });
    const verdict: Verdict = key.key_state === "verified" ? (key.key_choice === choice ? "correct" : "incorrect") : key.key_state;
    return { selected: choice, verdict, correctChoice: key.key_choice, study: studyNote(b, key.key_choice) };
  }

  /** Questions of the daily pool by year, with how many can be scored now. */
  async function coverage() {
    return (await db.prepare(`SELECT i.item_json ->> '$.source.year' AS year, COUNT(*) AS n,
        SUM(i.key_state = 'verified' OR (i.key_state = 'pending' AND b.state IS 'verified')) AS scored, COUNT(l.item_id) AS linked
      FROM app_state a JOIN source_item i ON i.version = a.active_version ${joinBank("i.item_id")} WHERE a.id = 1 GROUP BY 1 ORDER BY 1`)
      .all<{ year: number; n: number; scored: number; linked: number }>()).results;
  }

  /** The imported counts were made before the bank arrived, so they are worked out again. */
  async function papersStatus(saved: PapersStatus): Promise<PapersStatus> {
    if (!saved.connected) return saved;
    const years = await coverage();
    const scored = years.reduce((t, y) => t + y.scored, 0);
    return { ...saved, scored, unscored: years.reduce((t, y) => t + y.n, 0) - scored, scoredYears: years.filter((y) => y.scored).map((y) => y.year) };
  }

  async function sources(saved: SourcesView): Promise<SourcesView> {
    const years = new Map((await coverage()).map((y) => [y.year, y]));
    return { ...saved, rows: saved.rows.map((r): PaperRow => {
      const y = r.stage === "Prelims" && (r.status === "booklet-needed" || r.status === "key-needed") ? years.get(r.year) : undefined;
      if (!y || y.linked < y.n) return r;
      return { ...r, series: "A", seriesFrom: "bank", scored: y.scored, status: y.scored ? "ready" : "key-provisional" };
    }) };
  }

  return { papers, questions, scan, check, papersStatus, sources };
}
