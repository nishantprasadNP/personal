import { examCalendar } from "../config/exam-calendar.ts";
import type { Clock } from "../shared/clock.ts";
import { createBriefing } from "./briefing.ts";
import type { Env } from "./env.ts";
import { createNews } from "./news.ts";
import { createNotes } from "./notes.ts";
import { createQuiz } from "./quiz.ts";

const NOTES_PER_RUN = 3; // the rest are prepared when Daily Book Notes is opened

/** 08:05, 08:15, 09:05 and 09:15 India time: the sheet row can arrive late. */
export const BRIEFING_RETRY = "35,45 2,3 * * *";

/** UTC schedules: 00:00, 08:00 and 18:00 India time, plus the briefing retries. Running one twice changes nothing. */
export async function runJob(cron: string, env: Env, clock: Clock, google?: Parameters<typeof createBriefing>[3]): Promise<void> {
  const zone = examCalendar.zone;
  const news = createNews(env, clock, zone);
  const record = (job: string, result: string) =>
    env.DB.prepare("INSERT INTO job_run (job, ran_at, result) VALUES (?1, ?2, ?3) ON CONFLICT (job) DO UPDATE SET ran_at = ?2, result = ?3").bind(job, clock().toISOString(), result).run();
  let job: string, result: string;
  if (cron === "30 18 * * *") {
    job = "midnight";
    const quiz = createQuiz(env, clock, zone);
    const notes = createNotes(env, clock, zone, quiz.todayItems);
    result = `quiz ${(await quiz.getState()).status}`; // clears yesterday and prepares today's ten
    await notes.state(); // clears yesterday's notes even when there are no books
    let n = 0;
    while (n < NOTES_PER_RUN && (await notes.prepareOne())) n++;
    result += `, notes ${n}`;
  } else if (cron === BRIEFING_RETRY) return syncBriefing();
  else if (cron === "30 2 * * *" || cron === "30 12 * * *") {
    job = cron === "30 2 * * *" ? "news-morning" : "news-evening";
    await syncBriefing(); // first, so nothing else can hold it up
    // No automatic fetch without permission, and no AI (owner, 31 December 2026): this only records what is shown.
    result = await news.describe();
  } else return;
  await record(job, result);

  async function syncBriefing() {
    await record("briefing", await createBriefing(env, clock, zone, google).sync());
  }
}
