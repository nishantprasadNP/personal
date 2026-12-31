// TEST ENTRY ONLY. Never referenced by wrangler.jsonc or wrangler.local.jsonc.
// The clock and simulated faults come from test headers; sign-in uses a throwaway test key.
import { createLocalJWKSet } from "jose";
import { isOwner } from "../../worker/access.ts";
import { createWorker } from "../../worker/app.ts";
import type { Env } from "../../worker/env.ts";
import { fakeGoogle, TEST_ACCOUNT, testKey, type FakeSheet } from "../helpers/fakeSheet.ts";

/** Stand-in writer. It returns whatever JSON the test stored; no real model is ever called. */
const stubAi = (env: Env, request: Request) => ({
  run: async (_model: string, input: unknown) => {
    const mode = request.headers.get("x-test-ai");
    if (mode === "quota") throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
    const reply = await env.MATERIALS.get(mode === "news" ? "test-news-reply" : "test-ai-reply");
    await env.MATERIALS.put("test-ai-input", JSON.stringify(input));
    if (!reply) throw new Error("offline");
    return { response: JSON.parse(reply), usage: { prompt_tokens: 100, completion_tokens: 50 } };
  },
}) as unknown as Env["AI"];

/** Stand-in for Google. It answers from a made-up sheet the test stored, and notes every request it gets. */
const google = (env: Env) => async (url: string, init: RequestInit) => {
  const log = (await env.MATERIALS.get<string[]>("test-google-log", "json")) ?? [];
  await env.MATERIALS.put("test-google-log", JSON.stringify([...log, `${init.method} ${url}`]));
  return fakeGoogle((await env.MATERIALS.get<FakeSheet>("test-sheet", "json"))!)(url, init);
};

type TestEnv = Env & { TEST_JWKS?: string; TEST_NOW?: string };
const app = createWorker({
  allow: async (request, env: TestEnv) => (env.TEST_JWKS ? isOwner(request, env, createLocalJWKSet(JSON.parse(env.TEST_JWKS))) : true),
  google,
  wall: () => 0, // scheduled tests use the planned time only
  clock: (request) => new Date(request.headers.get("x-test-now") ?? "2026-12-28T12:00:00+05:30"),
});

const failing = <T extends object>(target: T, methods: string[], message: string): T =>
  new Proxy(target, {
    get(t, name) {
      if (methods.includes(String(name))) return () => { throw new Error(message); };
      const value = Reflect.get(t, name);
      return typeof value === "function" ? value.bind(t) : value;
    },
  });

export default {
  async fetch(request: Request, env: TestEnv) {
    if (await env.MATERIALS.get("test-sheet")) env = { ...env, GOOGLE_SERVICE_ACCOUNT_EMAIL: TEST_ACCOUNT, GOOGLE_PRIVATE_KEY: await testKey() };
    const fault = request.headers.get("x-test-fault");
    if (fault === "kv") env = { ...env, MATERIALS: failing(env.MATERIALS, ["get"], "KV get() limit exceeded for the day.") };
    if (fault === "d1") env = { ...env, DB: failing(env.DB, ["prepare", "batch"], "D1_ERROR: Exceeded maximum daily rows (free plan).") };
    env = { ...env, AI: stubAi(env, request) };
    if (request.headers.has("x-test-cron")) {
      return app.scheduled({ cron: request.headers.get("x-test-cron")!, scheduledTime: Date.parse(request.headers.get("x-test-now")!) }, env).then(() => new Response("done"));
    }
    return app.fetch(request, env);
  },
};
