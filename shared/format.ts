import type { Day } from "./calendar.ts";

const asUtc = (day: Day) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** "Monday, 28 December 2026" */
export const longDate = (day: Day) =>
  asUtc(day).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** "23 May 2027" */
export const shortDate = (day: Day) =>
  asUtc(day).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

/** "30 December 2026, 8:05 am" in India time */
export const istTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).replace(" at ", ", ");

/** "MON 28 DEC" */
export const eyebrowDate = (day: Day) =>
  asUtc(day)
    .toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
    .replace(",", "")
    .toUpperCase();
