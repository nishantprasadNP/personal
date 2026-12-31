import type { RefObject } from "react";
import type { DaySummary } from "../../shared/quizTypes.ts";

export const accuracyText = (s: Pick<DaySummary, "scored" | "correct">) =>
  s.scored === 0 ? "—" : `${Math.round((s.correct / s.scored) * 100)}%`;

export function Summary({ summary, headingRef }: { summary: DaySummary; headingRef?: RefObject<HTMLHeadingElement | null> }) {
  return (
    <section className="card" aria-labelledby="summary-title">
      <h2 id="summary-title" ref={headingRef} tabIndex={-1}>Today’s 10 are done</h2>
      <dl className="totals summary">
        <div><dt>Attempted</dt><dd>{summary.attempted}</dd></div>
        <div><dt>Scored (official key known)</dt><dd>{summary.scored}</dd></div>
        <div><dt>Correct</dt><dd>{summary.correct}</dd></div>
        <div><dt>Key pending</dt><dd>{summary.pending}</dd></div>
        {summary.withdrawn > 0 && <div><dt>Withdrawn by UPSC</dt><dd>{summary.withdrawn}</dd></div>}
        <div>
          <dt>Accuracy (correct ÷ scored)</dt>
          <dd>{accuracyText(summary)}{summary.scored === 0 && <span className="small muted"> No verified results yet</span>}</dd>
        </div>
      </dl>
      <p className="small muted">A new set of ten is prepared after midnight (India time). There are no extra questions today.</p>
    </section>
  );
}
