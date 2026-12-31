import type { StudyMode, TodayResponse } from "../../shared/calendar.ts";
import { shortDate } from "../../shared/format.ts";

export const MODE_LABEL: Record<StudyMode, string> = {
  combined: "Combined Prelims + Mains study",
  "prelims-revision": "Prelims revision",
  "prelims-exam": "Prelims exam today",
  "mains-focus": "Mains focus",
  "mains-revision": "Mains revision",
  "mains-exam": "Mains starts today",
  completed: "Both exams completed",
};

function nextStep(t: TodayResponse): string | null {
  const [prelimsRev, mainsRev] = t.revisionStarts;
  switch (t.mode) {
    case "combined": return `Prelims revision begins ${shortDate(prelimsRev)}.`;
    case "prelims-revision": return `Prelims on ${shortDate(t.prelims.date)}.`;
    case "prelims-exam": return "Mains focus starts tomorrow.";
    case "mains-focus": return `Mains revision begins ${shortDate(mainsRev)}.`;
    case "mains-revision": return `Mains starts ${shortDate(t.mains.date)}.`;
    default: return null;
  }
}

export function StudyPhase({ today }: { today: TodayResponse }) {
  const next = nextStep(today);
  return (
    <p className="phase">
      <span className="phase-label">Current phase</span>
      <strong>{MODE_LABEL[today.mode]}</strong>
      {next && <span> · {next}</span>}
    </p>
  );
}
