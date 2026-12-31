import { describe, expect, it } from "vitest";
import { examCalendar } from "../config/exam-calendar.ts";
import { computeToday, dayInZone, oneMonthBefore } from "../shared/calendar.ts";
import { parseExamCalendar } from "../shared/calendarSchema.ts";

const at = (iso: string) => computeToday(examCalendar, new Date(iso));
// Noon IST on a given IST day.
const onDay = (day: string) => at(`${day}T12:00:00+05:30`);

describe("computeToday with the sample calendar", () => {
  it("matches the documented /api/today example for 28 Dec 2026", () => {
    const t = onDay("2026-12-28");
    expect({
      day: t.day, zone: t.zone, mode: t.mode, prelimsDays: t.prelimsDays, mainsDays: t.mainsDays,
      revisionStarts: t.revisionStarts, minutes: t.minutes,
    }).toEqual({
      day: "2026-12-28", zone: "Asia/Kolkata", mode: "combined", prelimsDays: 146, mainsDays: 235,
      revisionStarts: ["2027-04-23", "2027-07-20"], minutes: [10, 20, 25, 5],
    });
  });

  it("2026-12-28 23:59 IST still shows 146 and 235 days", () => {
    const t = at("2026-12-28T23:59:00+05:30");
    expect([t.day, t.prelimsDays, t.mainsDays]).toEqual(["2026-12-28", 146, 235]);
  });

  it("switches to the next day exactly at 00:00 IST, not UTC midnight", () => {
    expect(at("2026-12-28T18:29:59Z").day).toBe("2026-12-28");
    expect(at("2026-12-28T18:30:00Z").day).toBe("2026-12-29");
    expect(at("2026-12-28T18:30:00Z").prelimsDays).toBe(145);
  });

  it("2027-04-22T18:29:59Z is still combined study", () => {
    expect(at("2027-04-22T18:29:59Z").mode).toBe("combined");
  });

  it("2027-04-22T18:30:00Z begins Prelims revision", () => {
    expect(at("2027-04-22T18:30:00Z").mode).toBe("prelims-revision");
  });

  it("one day before Prelims, just before midnight, shows 1 day", () => {
    const t = at("2027-05-22T23:59:59+05:30");
    expect([t.prelimsDays, t.prelims.state]).toEqual([1, "upcoming"]);
  });

  it("2027-05-23 is Prelims exam day", () => {
    const t = onDay("2027-05-23");
    expect([t.mode, t.prelims.state, t.prelimsDays]).toEqual(["prelims-exam", "today", 0]);
  });

  it("2027-05-24 is Mains focus and Prelims is completed", () => {
    const t = onDay("2027-05-24");
    expect([t.mode, t.prelims.state, t.prelimsDays]).toEqual(["mains-focus", "completed", 0]);
  });

  it("2027-07-20 begins Mains revision", () => {
    expect(onDay("2027-07-19").mode).toBe("mains-focus");
    expect(onDay("2027-07-20").mode).toBe("mains-revision");
  });

  it("2027-08-20 is Mains exam day", () => {
    const t = onDay("2027-08-20");
    expect([t.mode, t.mains.state, t.mainsDays]).toEqual(["mains-exam", "today", 0]);
  });

  it("2027-08-21 shows both completed with no negative numbers", () => {
    const t = onDay("2027-08-21");
    expect([t.mode, t.prelims.state, t.mains.state]).toEqual(["completed", "completed", "completed"]);
    expect(t.prelimsDays).toBe(0);
    expect(t.mainsDays).toBe(0);
  });
});

describe("oneMonthBefore", () => {
  it("subtracts one calendar month", () => {
    expect(oneMonthBefore("2027-05-23")).toBe("2027-04-23");
    expect(oneMonthBefore("2027-01-15")).toBe("2026-12-15");
  });
  it("clamps to the last day of a shorter month", () => {
    expect(oneMonthBefore("2027-03-31")).toBe("2027-02-28");
    expect(oneMonthBefore("2028-03-30")).toBe("2028-02-29");
    expect(oneMonthBefore("2027-07-31")).toBe("2027-06-30");
  });
  it("recomputes the boundary when an exam date is revised", () => {
    const revised = parseExamCalendar({ ...examCalendar, prelims: "2027-05-30" });
    const t = computeToday(revised, new Date("2027-04-29T12:00:00+05:30"));
    expect(t.revisionStarts[0]).toBe("2027-04-30");
    expect(t.mode).toBe("combined");
  });
});

describe("dayInZone", () => {
  it("uses IST date parts", () => {
    expect(dayInZone(new Date("2027-01-01T18:29:59Z"), "Asia/Kolkata")).toBe("2027-01-01");
    expect(dayInZone(new Date("2027-01-01T18:30:00Z"), "Asia/Kolkata")).toBe("2027-01-02");
  });
});

describe("calendar configuration", () => {
  it("rejects impossible or out-of-order dates", () => {
    expect(() => parseExamCalendar({ ...examCalendar, prelims: "2027-02-30" })).toThrow();
    expect(() => parseExamCalendar({ ...examCalendar, mains: "2027-05-01" })).toThrow();
  });
  it("only allows the five chosen subjects", () => {
    expect(() => parseExamCalendar({ ...examCalendar, subjects: ["Geography", "Polity", "Economics", "History", "CSAT"] })).toThrow();
  });
  it("keeps a source URL for the dates and the syllabus edition", () => {
    expect(examCalendar.sources.dates.url).toMatch(/^https:\/\/upsc\.gov\.in\//);
    expect(examCalendar.sources.syllabus.url).toMatch(/^https:\/\/upsc\.gov\.in\//);
  });
});
