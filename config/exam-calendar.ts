/**
 * The single, editable exam calendar for this app.
 *
 * This is the official UPSC calendar snapshot checked on 28 December 2026.
 * It is NOT "today" — today always comes from the server clock.
 * If UPSC publishes a revised notice, edit the dates here (and the
 * `checkedOn` date) after checking the official links below.
 * The 2026 syllabus is provisional until the 2027 notice is published.
 */
import { parseExamCalendar } from "../shared/calendarSchema.ts";

export const examCalendar = parseExamCalendar({
  zone: "Asia/Kolkata",
  cycle: 2027,
  checkedOn: "2026-12-28",
  notice: "2027-01-13",
  applyBy: "2027-02-02",
  prelims: "2027-05-23",
  mains: "2027-08-20",
  syllabusEdition: 2026,
  provisional: true,
  subjects: ["Geography", "Polity", "Economics", "History", "Environment"],
  sources: {
    dates: {
      label: "UPSC calendar 2027",
      url: "https://upsc.gov.in/uploads/2026/06/Calendar-Year-2027-Engl-200526.pdf",
    },
    syllabus: {
      label: "UPSC CSE 2026 notice, section III",
      url: "https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=32",
    },
  },
});
