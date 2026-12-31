import { z, ZodError } from "zod";
import { examCalendar } from "../config/exam-calendar.ts";
import { daySchema } from "../shared/calendarSchema.ts";
import { answerBody, slotBody } from "../server/quiz/schema.ts";
import { computeToday } from "../shared/calendar.ts";
import type { PapersStatus } from "../shared/paperTypes.ts";
import { CHOICES } from "../shared/quizTypes.ts";
import { neurons } from "./ai.ts";
import { createBank } from "./bank.ts";
import { createBriefing } from "./briefing.ts";
import { HttpError, type Env } from "./env.ts";
import { runJob } from "./jobs.ts";
import { createNews, newsBody } from "./news.ts";
import { createNotes } from "./notes.ts";
import { createQuiz } from "./quiz.ts";
import { loadScan } from "./scans.ts";
import { createStudy } from "./study.ts";

export interface WorkerOptions {
  /** Is this the owner? Checked before anything else, for pages and data alike. */
  allow: (request: Request, env: Env) => Promise<boolean>;
  clock: (request: Request) => Date;
  /** Tests only: a stand-in for Google, and for the wall clock of scheduled runs. */
  google?: (env: Env) => Parameters<typeof createBriefing>[3];
  wall?: () => number;
}

const PRIVATE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: PRIVATE });
/** Already stored as JSON text, so it is passed on without parsing. */
const rawJson = (text: string) => new Response(text, { headers: { ...PRIVATE, "Content-Type": "application/json" } });
const image = ({ data, type }: { data: ArrayBuffer; type: string }) => new Response(data, { headers: { ...PRIVATE, "Content-Type": type } });

const timerBody = z.strictObject({ action: z.enum(["start", "beat", "stop"]), session: z.string().regex(/^[a-z0-9-]{16,40}$/) });
const checkBody = z.strictObject({ paper: z.string().max(10), number: z.number().int().min(1).max(100), choice: z.enum(CHOICES) });
const searchBody = z.strictObject({ q: z.string().trim().min(2).max(100) });

const MAX_BODY = 2048;
async function readBody(request: Request, max = MAX_BODY): Promise<unknown> {
  const bad = () => new HttpError(400, "bad-request", "Invalid request.");
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw bad();
  if (Number(request.headers.get("content-length") ?? 0) > max) throw bad();
  const text = await request.text();
  if (text.length > max) throw bad();
  try { return JSON.parse(text); } catch { throw bad(); }
}

/** Changes are accepted only from this site's own pages. */
function sameOrigin(request: Request, url: URL): boolean {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("origin") === url.origin && (site === null || site === "same-origin");
}

const NOT_IMPORTED: PapersStatus = { connected: false, problem: "not-imported", inputFolder: "", hosted: true };
const EMPTY_SOURCES = '{"rows":[],"keys":[],"files":[],"job":{"running":false,"done":0,"total":0,"failed":false}}';

async function activeJson(env: Env, column: "papers_json" | "sources_json" | "references_json"): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT v.${column} AS j FROM app_state a JOIN source_version v ON v.version = a.active_version WHERE a.id = 1`).first<{ j: string }>();
  return row?.j ?? null;
}

async function readingScan(env: Env, name: string) {
  const row = await env.DB.prepare("SELECT s.asset FROM app_state a JOIN source_scan s ON s.version = a.active_version WHERE a.id = 1 AND s.name = ?").bind(name).first<{ asset: string }>();
  if (!row) throw new HttpError(404, "no-scan", "No such scan.");
  return loadScan(env, row.asset);
}

/** Private health view: when jobs ran and how much of the free AI allowance is used. No study content. */
async function status(env: Env) {
  const [jobs, ai] = await env.DB.batch([env.DB.prepare("SELECT job, ran_at, result FROM job_run"), env.DB.prepare("SELECT day, calls, tokens_in, tokens_out FROM ai_day")]);
  return { jobs: jobs.results, ai: (ai.results as { day: string; calls: number; tokens_in: number; tokens_out: number }[]).map((a) => ({ day: a.day, calls: a.calls, neurons: neurons(a) })) };
}

/** Records once that the owner really got through sign-in. The private import refuses to run before this. */
let ownerSeen = false;
async function markOwner(env: Env, at: Date) {
  if (ownerSeen) return;
  await env.DB.prepare("UPDATE app_state SET owner_seen_at = ? WHERE id = 1 AND owner_seen_at IS NULL").bind(at.toISOString()).run();
  ownerSeen = true;
}

async function api(request: Request, env: Env, url: URL, clock: () => Date, google?: Parameters<typeof createBriefing>[3]): Promise<Response> {
  const path = url.pathname.slice("/api".length);
  const zone = examCalendar.zone;
  const quiz = createQuiz(env, clock, zone);
  const study = createStudy(env, clock, zone);
  const news = createNews(env, clock, zone);
  const notes = createNotes(env, clock, zone, quiz.todayItems);
  const briefing = createBriefing(env, clock, zone, google);
  const bank = createBank(env, clock, zone);
  const papers = async () => json(await bank.papersStatus(JSON.parse((await activeJson(env, "papers_json")) ?? JSON.stringify(NOT_IMPORTED))));
  if (request.method === "GET") {
    // Query parameters are ignored on purpose: the client cannot change the date.
    if (path === "/today") {
      await markOwner(env, clock()).catch(() => {}); // the date must work even when the database does not
      return json(computeToday(examCalendar, clock()));
    }
    if (path === "/quiz") return json(await quiz.getState());
    if (path === "/progress") return json(await quiz.progress());
    if (path === "/study") return json(await study.state());
    if (path === "/notes") return json(await notes.state());
    if (path === "/news") return json(await news.state());
    if (path === "/briefing") return json(await briefing.state());
    if (path.startsWith("/briefing/")) return json(await briefing.read(daySchema.parse(path.slice("/briefing/".length))));
    if (path === "/status") return json(await status(env));
    if (path === "/papers") return papers();
    if (path === "/papers/sources") return json(await bank.sources(JSON.parse((await activeJson(env, "sources_json")) ?? EMPTY_SOURCES)));
    if (path === "/papers/references") return rawJson((await activeJson(env, "references_json")) ?? "[]");
    if (path === "/bank") return json(await bank.papers());
    let m = /^\/bank\/([0-9PM-]{7})(?:\/(\d{1,3}))?$/.exec(path);
    if (m) return m[2] ? image(await bank.scan(m[1], Number(m[2]))) : json(await bank.questions(m[1]));
    m = /^\/quiz\/scan\/([^/]+)\/(\d{1,2})$/.exec(path);
    if (m) {
      const { day, slot } = slotBody.parse({ day: m[1], slot: Number(m[2]) });
      return image(await quiz.scan(day, slot));
    }
    m = /^\/quiz\/note\/([^/]+)\/(\d{1,2})$/.exec(path);
    if (m) {
      const { day, slot } = slotBody.parse({ day: m[1], slot: Number(m[2]) });
      return json({ topic: await quiz.noteFor(day, slot) });
    }
    m = /^\/books\/([a-z0-9-]{1,40})\/(\d{1,5})$/.exec(path);
    if (m) return image(await notes.page(m[1], Number(m[2])));
    m = /^\/papers\/references\/(\d{1,6})$/.exec(path);
    if (m) return image(await readingScan(env, `ref/${Number(m[1])}`));
    if (path === "/papers/page") {
      const id = url.searchParams.get("id") ?? "";
      const page = url.searchParams.get("page") ?? "";
      if (id.length > 100 || !/^\d{1,4}$/.test(page)) throw new HttpError(400, "bad-request", "Invalid request.");
      return image(await readingScan(env, `page/${id}/${Number(page)}`));
    }
  }
  if (request.method === "POST") {
    if (path === "/quiz/reveal") {
      const { day, slot } = slotBody.parse(await readBody(request));
      return json(await quiz.open(day, slot));
    }
    if (path === "/quiz/answer") {
      const { day, slot, choice } = answerBody.parse(await readBody(request));
      return json(await quiz.answer(day, slot, choice));
    }
    if (path === "/study") {
      const { action, session } = timerBody.parse(await readBody(request));
      return json(action === "start" ? await study.start(session) : await study.beat(session, action === "stop"));
    }
    if (path === "/notes/prepare") return json({ more: await notes.prepareOne() });
    if (path === "/books/search") return json(await notes.search(searchBody.parse(await readBody(request)).q));
    if (path === "/news") return json(await news.save(newsBody.parse(await readBody(request, 16_384))));
    // Neither takes any input: the sheet, tab and columns are fixed in worker/google.ts.
    if (path === "/briefing/refresh" || path === "/briefing/discuss") {
      z.strictObject({}).parse(await readBody(request));
      if (path === "/briefing/refresh") await briefing.sync(true); else await briefing.discuss();
      return json(await briefing.state());
    }
    if (path === "/news/prepare") return json({ result: await news.prepare() });
    if (path === "/papers/retry") return papers();
    if (path === "/bank/check") {
      const { paper, number, choice } = checkBody.parse(await readBody(request));
      return json(await bank.check(paper, number, choice));
    }
    if (/^\/papers\/(read|read\/stop|register|unregister|booklet)$/.test(path)) {
      throw new HttpError(409, "import-only", "Papers and keys are changed with the import tool on your laptop.");
    }
  }
  return json({ error: "Not found" }, 404);
}

/** Known refusals keep their message. Anything else is reported without details, and nothing is retried. */
function problem(e: unknown): Response {
  if (e instanceof HttpError) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
  if (e instanceof ZodError) return json({ error: "bad-request", message: "Invalid request." }, 400);
  if (/limit|quota|exceeded|too many requests|\b429\b/i.test(String((e as Error)?.message))) {
    return json({ error: "limit-reached", message: "The free daily limit was reached. Nothing was changed. It resets at 5:30 am India time." }, 503);
  }
  return json({ error: "unavailable", message: "Something went wrong. Nothing was changed. Please try again." }, 503);
}

export function createWorker({ allow, clock, google, wall = Date.now }: WorkerOptions) {
  return {
    /** Cron. Needs no browser or laptop, and never counts as study. */
    async scheduled(event: { cron: string; scheduledTime: number }, env: Env): Promise<void> {
      // Cron can fire a moment early, so the planned time wins.
      await runJob(event.cron, env, () => new Date(Math.max(event.scheduledTime, wall())), google?.(env));
    },
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);
      const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
      let owner = false;
      try { owner = await allow(request, env); } catch { /* treated as not allowed */ }
      if (!owner) return isApi ? json({ error: "forbidden" }, 403) : new Response("Not available.", { status: 403, headers: PRIVATE });

      if (isApi) {
        if (request.method !== "GET" && !sameOrigin(request, url)) return json({ error: "forbidden" }, 403);
        try { return await api(request, env, url, () => clock(request), google?.(env)); } catch (e) { return problem(e); }
      }
      if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not available.", { status: 405, headers: PRIVATE });
      const page = (await env.ASSETS.fetch(request as never)) as unknown as Response;
      const headers = new Headers(page.headers);
      headers.set("Cache-Control", "private, no-cache");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("X-Frame-Options", "DENY");
      headers.set("Referrer-Policy", "same-origin");
      return new Response(page.body, { status: page.status, headers });
    },
  };
}
