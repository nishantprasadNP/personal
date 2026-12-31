import { dayInZone } from "../shared/calendar.ts";
import type { Clock } from "../shared/clock.ts";
import type { StudyState } from "../shared/studyTypes.ts";
import type { Env } from "./env.ts";

/** The page reports about once a minute. A longer silence means sleep or a closed page, and is not counted. */
export const LONGEST_GAP = 90;

/** Start a fresh timer row when the India date has moved on. */
export const rollStudyDay = (db: Env["DB"], day: string) =>
  db.prepare("UPDATE study_day SET day = ?1, active = 0, seconds = 0, session = NULL, beat_at = NULL WHERE id = 1 AND day < ?1").bind(day);

const GAINED = `COALESCE((SELECT CASE WHEN ?3 - beat_at BETWEEN 1 AND ${LONGEST_GAP} THEN ?3 - beat_at ELSE 0 END FROM study_day WHERE id = 1 AND day = ?1 AND session = ?2), 0)`;

export function createStudy({ DB: db }: Env, clock: Clock, zone: string) {
  const today = () => dayInZone(clock(), zone);
  const seconds = () => Math.floor(clock().getTime() / 1000);

  async function state(): Promise<StudyState> {
    const day = today();
    const row = (await db.prepare(
      "SELECT t.active_days, t.study_seconds, s.day, s.seconds, s.session, s.beat_at FROM totals t JOIN study_day s ON s.id = 1 WHERE t.id = 1",
    ).first<{ active_days: number; study_seconds: number; day: string; seconds: number; session: string | null; beat_at: number | null }>())!;
    const current = row.day === day;
    return {
      day, activeDays: row.active_days, totalSeconds: row.study_seconds, todaySeconds: current ? row.seconds : 0,
      running: current && row.session !== null && seconds() - (row.beat_at ?? 0) <= LONGEST_GAP,
    };
  }

  /** A deliberate start. It counts nothing yet, and takes over from any other page or device. */
  async function start(session: string) {
    const day = today();
    await db.batch([rollStudyDay(db, day), db.prepare("UPDATE study_day SET session = ?2, beat_at = ?3 WHERE id = 1 AND day = ?1").bind(day, session, seconds())]);
    return { ...(await state()), mine: true };
  }

  /** Count the time since this session's last report, measured by the server. `stop` also ends the session. */
  async function beat(session: string, stop: boolean) {
    const day = today();
    const at = seconds();
    const args = [day, session, at] as const;
    const results = await db.batch([
      rollStudyDay(db, day),
      db.prepare(`UPDATE totals SET study_seconds = study_seconds + ${GAINED},
        active_days = active_days + (${GAINED} > 0 AND (SELECT active FROM study_day WHERE id = 1) = 0) WHERE id = 1 AND ${GAINED} > 0`).bind(...args),
      db.prepare(`UPDATE study_day SET seconds = seconds + ${GAINED}, active = MAX(active, ${GAINED} > 0), beat_at = ?3,
        session = CASE WHEN ?4 OR ?3 - beat_at > ${LONGEST_GAP} THEN NULL ELSE session END WHERE id = 1 AND day = ?1 AND session = ?2`).bind(...args, stop ? 1 : 0),
    ]);
    const now = await state();
    return { ...now, mine: !stop && now.running && results[2].meta.changes > 0 };
  }

  return { state, start, beat };
}
