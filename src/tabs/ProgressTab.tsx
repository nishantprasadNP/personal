import { useEffect, useState } from "react";
import type { TodayResponse } from "../../shared/calendar.ts";
import type { DaySummary, ProgressTotals } from "../../shared/quizTypes.ts";
import { getProgress, getQuiz } from "../quiz/api.ts";
import { accuracyText } from "../quiz/Summary.tsx";
import { Countdown, countdownText } from "../components/Countdown.tsx";
import { SourceStatus } from "../components/SourceStatus.tsx";
import { StudyPhase } from "../components/StudyPhase.tsx";
import { TABS, hrefFor } from "../routes.ts";
import type { Study } from "../useStudy.ts";

const minutes = (seconds: number) => Math.floor(seconds / 60);

function mainsLine(t: TodayResponse): string {
  if (t.mains.state === "today") return "Mains starts today";
  if (t.mains.state === "completed") return "Mains completed";
  return `Mains starts in ${countdownText(t.mainsDays, t.mains.state)}`;
}

export function ProgressTab({ today, study }: { today: TodayResponse; study: Study }) {
  const totals = {
    activeDays: study.data?.activeDays ?? 0,
    studyMinutes: minutes((study.data?.totalSeconds ?? 0) + study.todaySeconds - (study.data?.todaySeconds ?? 0)),
    todayMinutes: minutes(study.todaySeconds),
  };
  const [quiz, setQuiz] = useState<ProgressTotals | null>(null);
  const [today10, setToday10] = useState<DaySummary | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getQuiz().then((q) => { if (live) setToday10("summary" in q ? q.summary : null); }, () => {});
    getProgress().then((p) => { if (live) { setQuiz(p); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
    // A fresh reading whenever the timer starts or stops.
  }, [today, study.running]);
  const planTotal = today.minutes.reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="countdowns">
        <Countdown
          label="Prelims"
          tone="dark"
          days={today.prelimsDays}
          state={today.prelims.state}
          date={today.prelims.date}
          extra={mainsLine(today)}
        />
        <div className="desktop-only">
          <Countdown label="Mains starts" tone="light" days={today.mainsDays} state={today.mains.state} date={today.mains.date} />
        </div>
      </div>

      <div className="lesson-grid">
        <section className="card plan" aria-labelledby="plan-title">
          <div className="card-head">
            <h2 id="plan-title">Today’s {planTotal} minutes</h2>
            <span className="pill">{totals.todayMinutes} / {planTotal} min</span>
          </div>
          <ol className="plan-list">
            {TABS.map((t, i) => (
              <li key={t.id}>
                <a href={hrefFor(t.id)}>
                  <span className="step" aria-hidden="true">{i + 1}</span>
                  <span className="plan-name">{t.label}</span>
                  <span className="plan-min">{today.minutes[i]} min</span>
                </a>
              </li>
            ))}
          </ol>
          <div
            className="bar"
            role="progressbar"
            aria-label="Minutes studied today"
            aria-valuemin={0}
            aria-valuemax={planTotal}
            aria-valuenow={Math.min(planTotal, totals.todayMinutes)}
          >
            <span style={{ width: `${Math.min(100, (totals.todayMinutes / planTotal) * 100)}%` }} />
          </div>
          <p className="small muted">{totals.todayMinutes} of {planTotal} minutes</p>
          {study.available && (
            <div className="timer">
              <button type="button" className="btn btn-lg" onClick={study.running ? study.pause : study.start} disabled={!study.data}>
                {study.running ? "Pause timer" : study.todaySeconds > 0 ? "Resume timer" : "Start timer"}
              </button>
              <p className="small muted" role="status">
                {study.running ? `Timer running. ${Math.max(0, planTotal - totals.todayMinutes)} min left in today’s routine.` : (study.notice ?? "Start the timer when you begin. It pauses when this page is hidden.")}
              </p>
            </div>
          )}
          <StudyPhase today={today} />
        </section>

        <aside className="card side" aria-labelledby="totals-title">
          <h2 id="totals-title">Study totals</h2>
          <dl className="totals">
            <div><dt>Active days</dt><dd>{totals.activeDays}</dd></div>
            <div><dt>Time studied</dt><dd>{totals.studyMinutes} min</dd></div>
            <div><dt>Questions opened</dt><dd>{quiz?.shown ?? "…"}</dd></div>
            <div><dt>Attempted</dt><dd>{quiz?.attempted ?? "…"}</dd></div>
            <div><dt>Correct</dt><dd>{quiz ? `${quiz.correct} of ${quiz.scored} scored` : "…"}</dd></div>
            <div>
              <dt>Accuracy</dt>
              <dd>
                {quiz && quiz.scored > 0
                  ? accuracyText(quiz)
                  : <><span aria-hidden="true">—</span><span className="sr-only">No verified results yet</span></>}
              </dd>
            </div>
          </dl>
          {failed && <p className="small" role="alert">Question totals could not be loaded. Reopen this tab to try again.</p>}
          {!study.available && <p className="small muted">Active days and study time are recorded only in the private online version.</p>}
          {today10 && today10.shown > 0 && (
            <section aria-labelledby="ten-title">
              <h3 id="ten-title" className="kicker">Today’s ten</h3>
              <dl className="totals">
                <div><dt>Shown</dt><dd>{today10.shown} / 10</dd></div>
                <div><dt>Attempted</dt><dd>{today10.attempted}</dd></div>
                {today10.pending > 0 && <div><dt>Key pending</dt><dd>{today10.pending}</dd></div>}
                <div><dt>Correct</dt><dd>{today10.correct} of {today10.scored} scored</dd></div>
              </dl>
            </section>
          )}
          <SourceStatus today={today} />
        </aside>
      </div>
    </>
  );
}
