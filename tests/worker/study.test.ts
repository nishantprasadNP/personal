import { describe, expect, it } from "vitest";
import type { StudyState } from "../../shared/studyTypes.ts";
import { DAY1, DAY2 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, state } = workerSuite();
const S1 = "test-session-aaaaaaaa", S2 = "test-session-bbbbbbbb";
const timer = async (action: string, session = S1) => (await w.post("/api/study", { action, session })).json() as Promise<StudyState & { mine: boolean }>;
const at = (time: string, day = DAY1) => w.now(`${day}T${time}+05:30`);

describe("study timer", () => {
  it("counts only deliberate time, once, whatever the browser says", async () => {
    at("10:00:00"); expect(await timer("start")).toMatchObject({ activeDays: 0, todaySeconds: 0, running: true, mine: true });
    at("10:01:00"); expect(await timer("beat")).toMatchObject({ activeDays: 1, todaySeconds: 60, totalSeconds: 60 });
    expect(await timer("beat")).toMatchObject({ todaySeconds: 60 }); // the same report twice
    at("10:01:30"); expect(await timer("start", S2)).toMatchObject({ mine: true }); // a phone takes over
    at("10:02:00"); expect(await timer("beat", S1)).toMatchObject({ mine: false, todaySeconds: 60 });
    at("10:02:10"); expect(await timer("stop", S2)).toMatchObject({ mine: false, running: false, todaySeconds: 100, activeDays: 1 });
    at("10:03:00"); expect(await timer("beat", S2)).toMatchObject({ todaySeconds: 100 });
  });
  it("does not count sleep, page loads or an idle night", async () => {
    at("23:58:00"); await timer("start");
    at("23:59:00"); await timer("beat");
    at("08:00:00", DAY2); expect(await timer("beat")).toMatchObject({ day: DAY2, todaySeconds: 0, totalSeconds: 60, activeDays: 1, mine: false });
    for (const p of ["/api/study", "/api/progress", "/api/notes", "/api/news", "/api/today"]) await w.get(p);
    expect(await w.json("/api/study")).toMatchObject({ activeDays: 1, totalSeconds: 60, running: false });
    await timer("start"); at("09:30:00", DAY2);
    expect(await timer("beat")).toMatchObject({ todaySeconds: 0, running: false, mine: false }); // asleep for 90 minutes
  });
  it("counts a day once for an answer and the timer together", async () => {
    await load(sets.bundle);
    at("10:00:00"); await state(); await w.reveal(1);
    expect(await w.json("/api/study")).toMatchObject({ activeDays: 0 }); // opening alone is not study
    await Promise.all([w.answer(1), w.answer(1)]);
    await timer("start"); at("10:00:30"); await timer("stop");
    expect(await w.json("/api/study")).toMatchObject({ activeDays: 1, todaySeconds: 30 });
    expect((await w.post("/api/study", { action: "start", session: "x" })).status).toBe(400);
  });
});
