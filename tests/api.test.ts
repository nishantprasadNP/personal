import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { examCalendar } from "../config/exam-calendar.ts";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/db.ts";
import { memorySource } from "./helpers/fixtures.ts";

let server: Server;
let base: string;

beforeAll(async () => {
  const fixedClock = () => new Date("2026-12-28T23:59:00+05:30"); // test-only clock
  server = createApp({ clock: fixedClock, calendar: examCalendar, db: openDatabase(":memory:"), source: memorySource([]) }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

describe("GET /api/today", () => {
  it("returns the server's IST day and countdowns, never cached", async () => {
    const res = await fetch(`${base}/api/today`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      day: "2026-12-28", zone: "Asia/Kolkata", mode: "combined", prelimsDays: 146, mainsDays: 235,
      revisionStarts: ["2027-04-23", "2027-07-20"], minutes: [10, 20, 25, 5],
    });
  });

  it("ignores query parameters that try to change the date", async () => {
    const res = await fetch(`${base}/api/today?day=2027-05-23&now=2027-05-23T00:00:00Z`);
    expect((await res.json()).day).toBe("2026-12-28");
  });

  it("returns JSON 404 for unknown API paths", async () => {
    const res = await fetch(`${base}/api/nope`);
    expect(res.status).toBe(404);
  });
});
