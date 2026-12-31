import type { TodayResponse } from "../../shared/calendar.ts";
import { shortDate } from "../../shared/format.ts";

/** Where the dates and syllabus come from, and how current they are. */
export function SourceStatus({ today }: { today: TodayResponse }) {
  const c = today.calendar;
  return (
    <div className="sources">
      <p className="kicker">Syllabus</p>
      <p className="syllabus">
        {c.syllabusEdition} edition{c.provisional && " · Provisional"}
      </p>
      <p className="small muted">
        Exam dates from the official UPSC calendar, checked {shortDate(c.checkedOn)}. The {c.cycle} notice is
        expected {shortDate(c.notice)} (apply by {shortDate(c.applyBy)}); a later UPSC notice takes precedence.
      </p>
      <ul className="small links">
        <li><a href={c.sources.dates.url} target="_blank" rel="noreferrer">{c.sources.dates.label}</a></li>
        <li><a href={c.sources.syllabus.url} target="_blank" rel="noreferrer">{c.sources.syllabus.label}</a></li>
      </ul>
    </div>
  );
}
