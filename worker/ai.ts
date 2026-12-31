import type { Env } from "./env.ts";

/** Included in the Workers Free allowance (checked 28 December 2026; not on Cloudflare's paid-only list). */
export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const NEURONS_PER_TOKEN = { in: 26_668 / 1e6, out: 204_805 / 1e6 };
/** Cloudflare allows 10,000 neurons a day. The app stops itself earlier and never retries in a loop. */
export const DAILY_NEURONS = 8_000;
export const DAILY_CALLS = 60;

export class AiUnavailable extends Error {}
export const neurons = (u: { tokens_in: number; tokens_out: number }) => Math.ceil(u.tokens_in * NEURONS_PER_TOKEN.in + u.tokens_out * NEURONS_PER_TOKEN.out);

/** One request for JSON. The caller must validate the result: a valid shape is not proof. */
export async function askJson(env: Env, now: Date, system: string, input: unknown, schema: object, maxTokens: number): Promise<unknown> {
  if (!env.AI) throw new AiUnavailable();
  const day = now.toISOString().slice(0, 10); // the allowance resets at 00:00 UTC
  const user = JSON.stringify(input);
  const used = await env.DB.prepare("SELECT calls, tokens_in, tokens_out FROM ai_day WHERE day = ?").bind(day).first<{ calls: number; tokens_in: number; tokens_out: number }>();
  const next = neurons({ tokens_in: (system.length + user.length) / 3, tokens_out: maxTokens });
  if (used && (used.calls >= DAILY_CALLS || neurons(used) + next > DAILY_NEURONS)) throw new AiUnavailable();
  // Counted before the call, so a failure also uses up the day's calls.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM ai_day WHERE day < ?").bind(day),
    env.DB.prepare("INSERT INTO ai_day (day, calls, tokens_in, tokens_out) VALUES (?, 1, 0, 0) ON CONFLICT (day) DO UPDATE SET calls = calls + 1").bind(day),
  ]);
  let out: { response?: unknown; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  try {
    out = (await env.AI.run(MODEL as never, {
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      response_format: { type: "json_schema", json_schema: schema }, max_tokens: maxTokens, temperature: 0.2,
    } as never)) as never;
  } catch { throw new AiUnavailable(); }
  await env.DB.prepare("UPDATE ai_day SET tokens_in = tokens_in + ?2, tokens_out = tokens_out + ?3 WHERE day = ?1")
    .bind(day, out.usage?.prompt_tokens ?? Math.ceil((system.length + user.length) / 4), out.usage?.completion_tokens ?? maxTokens).run();
  if (typeof out.response !== "string") return out.response;
  try { return JSON.parse(out.response); } catch { return null; }
}
