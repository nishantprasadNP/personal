import { dayInZone } from "../shared/calendar.ts";
import type { Briefing, BriefingState, SyncStatus } from "../shared/briefingTypes.ts";
import type { Clock } from "../shared/clock.ts";
import type { NewsBrief, NoteStatus, StoriesRecord } from "../shared/studyTypes.ts";
import { AiUnavailable, askJson } from "./ai.ts";
import { checkHeaders, checkRow, contentHash, factsFrom, findRows, isTestRow, type Checked } from "./briefingCheck.ts";
import { HttpError, type Env } from "./env.ts";
import { openSheet, SyncError } from "./google.ts";
import { checkBrief, createNews, factsOf, INSTRUCTION, SCHEMA } from "./news.ts";
import { storiesFrom } from "./stories.ts";

const LOCK = 90, REFRESH_GAP = 60, REFRESH_PER_DAY = 20; // seconds, seconds, times
const MAX_TRIES = 3;

interface Row {
  date: string; source_date: string | null; body: string; urls_json: string; mode: Briefing["generationMode"]; content_hash: string; imported_at: string; last_checked_at: string;
  source_changed: number; talk_status: NoteStatus; talk_json: string | null; talk_tries: number; talk_claimed_at: number;
}
interface Sync { status: SyncStatus; reason: string | null; checked_at: string | null; last_success_at: string | null }

export function createBriefing(env: Env, clock: Clock, zone: string, fetcher?: Parameters<typeof openSheet>[2]) {
  const db = env.DB;
  const news = createNews(env, clock, zone);
  const today = () => dayInZone(clock(), zone);
  const seconds = () => Math.floor(clock().getTime() / 1000);
  const view = (r: Row): Briefing => ({
    date: r.date, source: "Vision IAS", sourcePublicationDate: r.source_date, briefing: r.body, sourceUrls: JSON.parse(r.urls_json), generationMode: r.mode,
    importedAt: r.imported_at, lastCheckedAt: r.last_checked_at, sourceChanged: r.source_changed === 1,
    talk: { status: r.talk_status, brief: r.talk_json ? (JSON.parse(r.talk_json) as NewsBrief) : null },
  });

  async function state(): Promise<BriefingState> {
    const day = today();
    const [latest, dates, sync, record] = await db.batch([
      db.prepare("SELECT * FROM briefing ORDER BY date DESC LIMIT 1"), db.prepare("SELECT date FROM briefing ORDER BY date DESC LIMIT 400"), db.prepare("SELECT status, reason, checked_at, last_success_at FROM sheet_sync WHERE id = 1"),
      db.prepare("SELECT result FROM job_run WHERE job = 'stories-sheet'"),
    ]);
    const row = latest.results[0] as unknown as Row | undefined;
    const s = sync.results[0] as unknown as Sync;
    const stories = record.results[0] ? (JSON.parse((record.results[0] as { result: string }).result) as StoriesRecord) : null;
    // Yesterday's result says nothing about today.
    const stale = !s.checked_at || dayInZone(new Date(s.checked_at), zone) !== day;
    return {
      day, latest: row ? view(row) : null, dates: (dates.results as unknown as { date: string }[]).map((d) => d.date),
      stories: stories && stories.day === row?.date ? stories : null,
      sync: { status: stale ? "PENDING" : s.status, reason: stale ? null : s.reason, checkedAt: s.checked_at, lastSuccessAt: s.last_success_at },
    };
  }

  async function read(date: string): Promise<Briefing> {
    const row = await db.prepare("SELECT * FROM briefing WHERE date = ?").bind(date).first<Row>();
    if (!row) throw new HttpError(404, "no-briefing", "There is no briefing for that date.");
    return view(row);
  }

  /** Today's checked row from the sheet, or a refusal. Reads at most three small parts of the one approved sheet. */
  async function fetchToday(day: string): Promise<Checked> {
    const sheet = await openSheet(env, clock(), fetcher);
    const { headers, dates } = await sheet.dates(await sheet.rows());
    checkHeaders(headers);
    const rows = findRows(dates, day);
    if (!rows.length) throw new SyncError("PENDING");
    const real = (await sheet.read(rows)).filter((r) => !isTestRow(r));
    if (!real.length) throw new SyncError("PENDING");
    if (real.length > 1) throw new SyncError("DUPLICATE_CONFLICT");
    return checkRow(real[0], day);
  }

  /** Save once, then read back and compare. An existing briefing is never replaced. */
  async function save(c: Checked): Promise<{ status: SyncStatus; reason: string | null }> {
    const at = clock().toISOString();
    try {
      const made = await db.prepare(
        "INSERT INTO briefing (date, source_date, body, urls_json, mode, content_hash, imported_at, last_checked_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT (date) DO NOTHING",
      ).bind(c.date, c.sourcePublicationDate, c.briefing, JSON.stringify(c.sourceUrls), c.generationMode, c.hash, at).run();
      const row = await db.prepare("SELECT * FROM briefing WHERE date = ?").bind(c.date).first<Row>();
      if (!row || (await contentHash(row.date, row.body, JSON.parse(row.urls_json))) !== row.content_hash) throw new Error("read-back");
      if (made.meta.changes) return { status: "READY", reason: null };
      const changed = row.content_hash !== c.hash;
      await db.prepare("UPDATE briefing SET last_checked_at = ?2, source_changed = ?3 WHERE date = ?1").bind(c.date, at, changed ? 1 : 0).run();
      return { status: "ALREADY_IMPORTED", reason: changed ? "source-changed" : null };
    } catch { throw new SyncError("STORAGE_ERROR"); }
  }

  /**
   * One check of the sheet. Never throws and never removes a saved briefing.
   * A planned check stops at once when today's briefing is saved; only a manual refresh looks again.
   */
  async function sync(manual = false): Promise<SyncStatus> {
    try {
      const day = today(), now = seconds();
      if (!manual) {
        const saved = await db.prepare("SELECT body, urls_json FROM briefing WHERE date = ?").bind(day).first<Pick<Row, "body" | "urls_json">>();
        if (saved) {
          const done = await db.prepare("SELECT result FROM job_run WHERE job = 'stories-sheet'").first<{ result: string }>();
          const last = done && (JSON.parse(done.result) as StoriesRecord);
          // Only an interrupted or failed list is tried again, from the saved text and without Google.
          if (!last || last.day !== day || last.outcome === "failed") await list(saved.body, JSON.parse(saved.urls_json), day);
          return "ALREADY_IMPORTED";
        }
      }
      const claim = manual
        ? await db.prepare(`UPDATE sheet_sync SET claimed_at = ?1, refresh_at = ?1, refresh_count = CASE WHEN refresh_day = ?2 THEN refresh_count + 1 ELSE 1 END, refresh_day = ?2
            WHERE id = 1 AND claimed_at < ?1 - ${LOCK} AND refresh_at <= ?1 - ${REFRESH_GAP} AND (refresh_day <> ?2 OR refresh_count < ${REFRESH_PER_DAY})`).bind(now, day).run()
        : await db.prepare(`UPDATE sheet_sync SET claimed_at = ?1 WHERE id = 1 AND claimed_at < ?1 - ${LOCK}`).bind(now).run();
      if (!claim.meta.changes) {
        if (manual) throw new HttpError(429, "wait", "The sheet was checked a moment ago, or today’s 20 refreshes are used. Please wait a minute and try again.");
        return "PENDING"; // another check is running
      }
      let result: { status: SyncStatus; reason: string | null };
      try {
        const c = await fetchToday(day);
        result = await save(c);
        await list(c.briefing, c.sourceUrls, day); // a corrected row can add stories, while the first saved text is kept
      } catch (e) {
        result = e instanceof SyncError ? { status: e.status, reason: e.reason } : { status: "PROCESSING_ERROR", reason: null };
      }
      const at = clock().toISOString(), good = result.status === "READY" || result.status === "ALREADY_IMPORTED";
      await db.batch([
        db.prepare("UPDATE sheet_sync SET status = ?1, reason = ?2, checked_at = ?3, last_success_at = CASE WHEN ?4 THEN ?3 ELSE last_success_at END, claimed_at = 0 WHERE id = 1").bind(result.status, result.reason, at, good ? 1 : 0),
        ...(result.status === "SECURITY_BLOCKED" ? [
          db.prepare("INSERT INTO security_event (at, code) VALUES (?, ?)").bind(at, result.reason ?? "unknown"),
          db.prepare("DELETE FROM security_event WHERE id <= (SELECT MAX(id) FROM security_event) - 100"),
        ] : []),
      ]);
      return result.status;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      return "STORAGE_ERROR";
    }
  }

  /** Add the briefing's separate stories to the one news list. The briefing itself is already safe. */
  async function list(body: string, urls: string[], day: string) {
    try { await news.publish(storiesFrom(body, urls, day), day); } catch { /* shown as not listed; the next check tries again */ }
  }

  /** Asha and Kabir on the newest briefing, once. The briefing itself never waits for this. */
  async function discuss(): Promise<NoteStatus | "none" | "unchanged"> {
    const r = await db.prepare("SELECT * FROM briefing ORDER BY date DESC LIMIT 1").first<Row>();
    if (!r) return "none";
    const now = seconds();
    const due = r.talk_tries < MAX_TRIES && (r.talk_status === "waiting" || (r.talk_status === "working" && r.talk_claimed_at < now - 120) || (r.talk_status === "unavailable" && r.talk_claimed_at < now - 30 * 60));
    if (!due) return "unchanged";
    const claim = await db.prepare("UPDATE briefing SET talk_status = 'working', talk_tries = talk_tries + 1, talk_claimed_at = ?2 WHERE date = ?1 AND talk_tries = ?3").bind(r.date, now, r.talk_tries).run();
    if (!claim.meta.changes) return "unchanged";
    const { title, facts } = factsFrom(r.body);
    const items = [{ url: "", subject: "Polity" as const, title, facts }];
    let status: NoteStatus = "insufficient", brief: NewsBrief | null = null;
    if (facts.length >= 2) {
      try {
        brief = checkBrief(await askJson(env, clock(), INSTRUCTION, { publishedOn: r.source_date ?? r.date, title, facts: factsOf(items) }, SCHEMA, 1100), items);
        if (brief) status = "ready";
      } catch (e) {
        if (!(e instanceof AiUnavailable)) throw e;
        status = "unavailable";
      }
    }
    await db.prepare("UPDATE briefing SET talk_status = ?2, talk_json = ?3 WHERE date = ?1 AND talk_claimed_at = ?4").bind(r.date, status, brief && JSON.stringify(brief), now).run();
    return status;
  }

  return { state, read, sync, discuss };
}
