import { afterAll, beforeAll, beforeEach } from "vitest";
import type { SourceBundle } from "../../cloud/bundle.ts";
import { activateImport, stageImport } from "../../cloud/store.ts";
import type { QuizState } from "../../shared/quizTypes.ts";
import { tempDir } from "../helpers/fixtures.ts";
import { syntheticBundle } from "../helpers/synthetic.ts";
import { testWorker } from "./harness.ts";

/** One Worker per test file, emptied before each test, and the synthetic sets it can import. */
export function workerSuite({ originals = false } = {}) {
  const w = testWorker();
  const sets = {} as { bundle: SourceBundle; older: SourceBundle; big: SourceBundle };
  const cleanups: (() => void)[] = [];
  beforeAll(async () => {
    const make = async (name: keyof typeof sets, options: Parameters<typeof syntheticBundle>[1]) => {
      const made = await syntheticBundle(tempDir(`worker-${name}`), options);
      cleanups.push(made.cleanup);
      sets[name] = made;
    };
    await Promise.all([make("bundle", {}), make("older", { withKey: false }), originals && make("big", { originals: true })]);
  }, 60_000);
  afterAll(async () => { cleanups.forEach((f) => f()); await w.close(); });
  beforeEach(() => w.fresh(), 30_000);
  return {
    w, sets,
    async load(b: SourceBundle) { await stageImport(w.target, b); await activateImport(w.target, b.version); },
    state: () => w.json("/api/quiz") as Promise<QuizState>,
    totals: () => w.target.DB.prepare("SELECT shown, attempted, scored, correct, pool_cursor FROM totals").first(),
  };
}
