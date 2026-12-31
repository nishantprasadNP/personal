import fs from "node:fs";
import { createTestHarness } from "wrangler";
import type { Target } from "../../cloud/store.ts";
import type { Choice } from "../../shared/quizTypes.ts";

if (!fs.existsSync("dist/index.html")) throw new Error("Run `npm run build` first: these tests serve the built site.");

export const DAY1 = "2026-12-28";
export const DAY2 = "2026-12-29";

/** A local Workers runtime with empty local D1 and KV. No account, network or remote binding. */
export function testWorker(vars: Record<string, string> = {}) {
  const server = createTestHarness({ workers: [{ configPath: "tests/worker/wrangler.test.jsonc", vars }] });
  let origin = "";
  let headers: Record<string, string> = {};
  const call = (path: string, init: RequestInit = {}) =>
    server.fetch(origin + path, { ...init, headers: { ...headers, ...(init.headers as object) } } as never) as unknown as Promise<Response>;
  return {
    target: null as unknown as Target,
    /** Start, or start again with empty storage. */
    async fresh() {
      if (origin) await server.reset();
      origin = (await server.listen()).url.origin;
      headers = {};
      const worker = server.getWorker<Target>();
      await worker.applyD1Migrations("DB");
      this.target = (await worker.getEnv()) as Target;
    },
    url: () => origin,
    now(iso: string) { headers["x-test-now"] = iso; },
    fault(kind: "kv" | "d1" | null) { if (kind) headers["x-test-fault"] = kind; else delete headers["x-test-fault"]; },
    get: (path: string, init?: RequestInit) => call(path, init),
    post: (path: string, body: unknown, extra: Record<string, string> = {}) =>
      call(path, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...extra }, body: JSON.stringify(body) }),
    json: async (path: string) => (await call(path)).json(),
    reveal(slot: number, day = DAY1) { return this.post("/api/quiz/reveal", { day, slot }); },
    answer(slot: number, choice: Choice = "B", day = DAY1) { return this.post("/api/quiz/answer", { day, slot, choice }); },
    close: () => server.close(),
  };
}
