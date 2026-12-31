/**
 * Date logic shared by server and tests.
 * All calendar maths uses IST date parts and whole UTC day numbers,
 * never "milliseconds until exam ÷ 86 400 000, rounded".
 */
import type { ExamCalendar } from "./calendarSchema.ts";

export type Day = string; // "YYYY-MM-DD"

export type StudyMode =
  | "combined"
  | "prelims-revision"
  | "prelims-exam"
  | "mains-focus"
  | "mains-revision"
  | "mains-exam"
  | "completed";

export type ExamState = "upcoming" | "today" | "completed";

/** The four daily slots, in tab order: Current Affairs, Book Notes, Question Papers, Progress. */
export const PLAN_MINUTES = [10, 20, 25, 5] as const;

/** The calendar day of an instant in the given time zone. */
export function dayInZone(instant: Date, zone: string): Day {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parts(day: Day): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y, m, d];
}

/** Whole days since 1970-01-01 for a calendar day (zone-free). */
export function dayNumber(day: Day): number {
  const [y, m, d] = parts(day);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function daysBetween(from: Day, to: Day): number {
  return dayNumber(to) - dayNumber(from);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Same day one calendar month earlier, clamped to that month's last day (31 Mar → 28/29 Feb). */
export function oneMonthBefore(day: Day): Day {
  const [y, m, d] = parts(day);
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(d, lastDay))}`;
}

function examState(today: Day, exam: Day): ExamState {
  if (today < exam) return "upcoming";
  return today === exam ? "today" : "completed";
}

export function studyMode(today: Day, cal: Pick<ExamCalendar, "prelims" | "mains">): StudyMode {
  const prelimsRevision = oneMonthBefore(cal.prelims);
  const mainsRevision = oneMonthBefore(cal.mains);
  if (today < prelimsRevision) return "combined";
  if (today < cal.prelims) return "prelims-revision";
  if (today === cal.prelims) return "prelims-exam";
  if (today < mainsRevision) return "mains-focus";
  if (today < cal.mains) return "mains-revision";
  if (today === cal.mains) return "mains-exam";
  return "completed";
}

export interface TodayResponse {
  day: Day;
  zone: string;
  mode: StudyMode;
  prelimsDays: number;
  mainsDays: number;
  revisionStarts: [Day, Day];
  minutes: number[];
  prelims: { date: Day; state: ExamState };
  mains: { date: Day; state: ExamState };
  calendar: {
    cycle: number;
    checkedOn: Day;
    notice: Day;
    applyBy: Day;
    syllabusEdition: number;
    provisional: boolean;
    subjects: string[];
    sources: ExamCalendar["sources"];
  };
}

/** Everything the screen needs about "today". The instant comes from the server clock. */
export function computeToday(cal: ExamCalendar, instant: Date): TodayResponse {
  const day = dayInZone(instant, cal.zone);
  return {
    day,
    zone: cal.zone,
    mode: studyMode(day, cal),
    prelimsDays: Math.max(0, daysBetween(day, cal.prelims)),
    mainsDays: Math.max(0, daysBetween(day, cal.mains)),
    revisionStarts: [oneMonthBefore(cal.prelims), oneMonthBefore(cal.mains)],
    minutes: [...PLAN_MINUTES],
    prelims: { date: cal.prelims, state: examState(day, cal.prelims) },
    mains: { date: cal.mains, state: examState(day, cal.mains) },
    calendar: {
      cycle: cal.cycle,
      checkedOn: cal.checkedOn,
      notice: cal.notice,
      applyBy: cal.applyBy,
      syllabusEdition: cal.syllabusEdition,
      provisional: cal.provisional,
      subjects: [...cal.subjects],
      sources: cal.sources,
    },
  };
}
