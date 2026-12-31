import type { ReactNode } from "react";
import type { TodayResponse } from "../../shared/calendar.ts";
import { TABS, type TabId } from "../routes.ts";
import { countdownText } from "./Countdown.tsx";
import { StudyPhase } from "./StudyPhase.tsx";

/** Compact side panel for a study tab: its slot in the 60-minute plan, plus the countdowns. */
export function SlotPanel({ tab, today, children }: { tab: TabId; today: TodayResponse; children?: ReactNode }) {
  const index = TABS.findIndex((t) => t.id === tab);
  return (
    <aside className="card side" aria-label="Today’s slot">
      <p className="kicker">Step {index + 1} of 4</p>
      <p className="slot-time">{TABS[index].minutes} min <span className="muted">of today’s 60</span></p>
      {children}
      <dl className="mini-countdown">
        <div><dt>Prelims</dt><dd>{countdownText(today.prelimsDays, today.prelims.state)}</dd></div>
        <div><dt>Mains starts</dt><dd>{countdownText(today.mainsDays, today.mains.state)}</dd></div>
      </dl>
      <StudyPhase today={today} />
    </aside>
  );
}
