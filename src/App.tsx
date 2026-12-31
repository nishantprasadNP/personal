import { useEffect, useRef } from "react";
import { eyebrowDate, longDate } from "../shared/format.ts";
import { Nav } from "./components/Nav.tsx";
import { TABS } from "./routes.ts";
import { useRoute } from "./useRoute.ts";
import { useStudy } from "./useStudy.ts";
import { useToday } from "./useToday.ts";
import { BookNotesTab } from "./tabs/BookNotesTab.tsx";
import { CurrentAffairsTab } from "./tabs/CurrentAffairsTab.tsx";
import { ProgressTab } from "./tabs/ProgressTab.tsx";
import { QuestionPapersTab } from "./tabs/QuestionPapersTab.tsx";

/** Wording only: the private copy is opened by its own address, the laptop version by a local one. */
const HOSTED = !["127.0.0.1", "localhost"].includes(window.location.hostname);

export function App() {
  const tab = useRoute();
  const { today, error, reload } = useToday();
  const study = useStudy(today?.day);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const current = TABS.find((t) => t.id === tab)!;

  // Move keyboard focus to the new page heading after a tab change (not on first load).
  useEffect(() => {
    document.title = `${current.label} · UPSC 2027`;
    if (firstRender.current) firstRender.current = false;
    else heading.current?.focus();
  }, [current]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/progress" aria-label="UPSC 2027, go to My Progress">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 5v11a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V5M9 5v10M15 5v10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </span>
            <span>UPSC 2027</span>
          </a>
          <Nav active={tab} />
        </div>
      </header>

      <main id="main" className="page">
        {today && (
          <p className="eyebrow mobile-only">
            {eyebrowDate(today.day)} <span aria-hidden="true">/</span> {today.day.slice(0, 4)}
          </p>
        )}
        <div className="page-head">
          <h1 ref={heading} tabIndex={-1}>{current.label}</h1>
          {today && <p className="page-date desktop-only">{longDate(today.day)}</p>}
        </div>

        <div role="status" aria-live="polite" className="live">
          {error && (
            <div className="notice notice-error">
              {HOSTED ? (
                <p>Your private site is not answering, so the date and countdowns may be out of date. Check your connection. If you were signed out, reload the page to sign in again.</p>
              ) : (
                <p>
                  The local app server is not answering, so the date and countdowns may be out of date.
                  Start it from the project folder with <code>npm run dev</code> (or <code>npm start</code>).
                </p>
              )}
              <button type="button" className="btn" onClick={HOSTED ? () => window.location.reload() : reload}>{HOSTED ? "Reload" : "Try again"}</button>
            </div>
          )}
          {!today && !error && <p className="muted">Loading today’s date…</p>}
        </div>

        {today && tab === "progress" && <ProgressTab today={today} study={study} />}
        {today && tab === "current-affairs" && <CurrentAffairsTab today={today} />}
        {today && tab === "book-notes" && <BookNotesTab today={today} />}
        {today && tab === "question-papers" && <QuestionPapersTab today={today} />}
      </main>
    </div>
  );
}
