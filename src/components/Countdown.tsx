import type { ExamState } from "../../shared/calendar.ts";
import { shortDate } from "../../shared/format.ts";

export function countdownText(days: number, state: ExamState): string {
  if (state === "today") return "Exam today";
  if (state === "completed") return "Completed";
  return days === 1 ? "1 day" : `${days} days`;
}

interface Props {
  label: string;
  days: number;
  state: ExamState;
  date: string;
  tone: "dark" | "light";
  extra?: string;
}

export function Countdown({ label, days, state, date, tone, extra }: Props) {
  return (
    <section className={`countdown countdown-${tone}`} aria-label={`${label}: ${countdownText(days, state)}, ${shortDate(date)}`}>
      <p className="countdown-label">{label}</p>
      <div className="countdown-row">
        <p className="countdown-value">{countdownText(days, state)}</p>
        <p className="countdown-date">{shortDate(date)}</p>
      </div>
      {extra && <p className="countdown-extra mobile-only">{extra}</p>}
    </section>
  );
}
