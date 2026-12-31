import { useCallback, useEffect, useRef, useState } from "react";
import type { TodayResponse } from "../../shared/calendar.ts";
import { SET_SIZE, type Choice, type QuizState, type RevealedItem } from "../../shared/quizTypes.ts";
import type { PaperProblem, PapersStatus } from "../../shared/paperTypes.ts";
import { EmptyState } from "../components/EmptyState.tsx";
import { SlotPanel } from "../components/SlotPanel.tsx";
import { ApiError, getQuiz, revealSlot, submitAnswer } from "../quiz/api.ts";
import { QuestionCard } from "../quiz/QuestionCard.tsx";
import { Summary } from "../quiz/Summary.tsx";
import { getPapers, retryPapers } from "../papers/api.ts";
import { SourceSetup } from "../papers/SourceSetup.tsx";
import { SourceScans } from "../papers/SourceScans.tsx";
import { BankBrowser } from "../papers/BankBrowser.tsx";

const PROBLEM: Record<PaperProblem, string> = {
  "folder-missing": "The folder was not found.",
  "no-match": "The folder does not contain a matching PDF. Use the unchanged originals; a resaved or compressed copy is not accepted.",
  "not-imported": "No papers have been imported into this private copy yet.",
  unreadable: "The folder or a PDF could not be read. Check that this app is allowed to open it.",
};

export function QuestionPapersTab({ today }: { today: TodayResponse }) {
  const [state, setState] = useState<QuizState | null>(null);
  const [item, setItem] = useState<RevealedItem | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [papers, setPapers] = useState<PapersStatus | null>(null);
  const focusTarget = useRef<HTMLHeadingElement>(null);
  const wantFocus = useRef(false);

  const refreshPapers = useCallback(() => { getPapers().then(setPapers, () => setPapers(null)); }, []);

  /** Loading the tab never reveals a new question; it only resumes one already opened. */
  const load = useCallback(async () => {
    try {
      const s = await getQuiz();
      setState(s);
      refreshPapers();
      if (s.status === "revealed" || s.status === "answered") {
        const it = await revealSlot(s.day, s.slot); // re-opening is never counted again
        setItem(it);
      } else {
        setItem(null);
        setShowSummary(false);
      }
    } catch {
      setMessage("Could not load today’s questions. Check your connection and that the app is running, then reopen this tab.");
    }
  }, [refreshPapers]);

  useEffect(() => { void load(); }, [load, today.day]);

  useEffect(() => {
    if (wantFocus.current && focusTarget.current) {
      focusTarget.current.focus();
      wantFocus.current = false;
    }
  }, [item?.slot, showSummary]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.code === "stale-day") {
        setMessage("A new day has started (India time), so here is today’s set.");
        await load();
      } else if (e instanceof ApiError && e.code === "already-answered" && item) {
        setItem({ ...item, attempt: e.body.attempt as RevealedItem["attempt"] });
        setMessage("This question was already answered. Your saved answer is shown.");
      } else {
        setMessage(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  /** Check the PDF folder again after the learner adds or restores a file. */
  const checkPapers = () =>
    run(async () => {
      const p = await retryPapers();
      setPapers(p);
      await load();
      if (!p.connected) setMessage(PROBLEM[p.problem]);
      else if (!p.geography || !p.topicwise) setMessage(`Only the ${p.geography ? "Geography" : "Topicwise"} PDF was found.`);
    });

  const open = (slot: number) =>
    run(async () => {
      if (!state) return;
      const it = await revealSlot(state.day, slot);
      wantFocus.current = true;
      setItem(it);
      setState(await getQuiz());
    });

  const submit = (choice: Choice) =>
    run(async () => {
      if (!state || !item) return;
      const attempt = await submitAnswer(state.day, item.slot, choice);
      setItem({ ...item, attempt });
      setState(await getQuiz());
    });

  const next = () => {
    if (!item) return;
    if (item.slot === SET_SIZE) {
      wantFocus.current = true;
      setShowSummary(true);
    } else void open(item.slot + 1);
  };

  const summary = state && "summary" in state ? state.summary : null;
  const position = item ? item.slot : 0;

  return (
    <div className="lesson-grid">
      <div className="stack">
        {message && <p className="notice notice-info" role="alert">{message}</p>}
        {!state && !message && <p className="muted">Loading today’s questions…</p>}
        {state && renderMain()}
        {papers?.connected && papers.hosted && <BankBrowser />}
        {papers?.connected && <SourceSetup inputFolder={papers.inputFolder} hosted={papers.hosted} onChange={refreshPapers} />}
        {papers?.connected && <SourceScans papers={papers} />}
      </div>

      <SlotPanel tab="question-papers" today={today}>
        <div className="quiz-panel">
          <p className="kicker">Daily set · Prelims GS I</p>
          <p className="panel-title">{position ? `Question ${position} of ${SET_SIZE}` : "Not started"}</p>
          <ol className="dots" aria-hidden="true">
            {Array.from({ length: SET_SIZE }, (_, i) => <li key={i} className={i < position ? "on" : ""} />)}
          </ol>
          <dl className="totals">
            <div><dt>Answered</dt><dd>{summary?.attempted ?? 0}</dd></div>
            <div><dt>Scored</dt><dd>{summary?.scored ?? 0}</dd></div>
          </dl>
          <p className="small muted">
            Choose one option. The official answer appears after your attempt when the key is known. Answers cannot be changed after submitting.
          </p>
          {papers?.connected && (
            <>
              <p className="small muted">
                {papers.scored} questions can be scored, from UPSC Prelims GS I {papers.scoredYears.join(", ")}.
                {papers.unscored > 0 && ` Another ${papers.unscored} can be practised. ${papers.hosted ? "They are not scored: UPSC dropped them, or there is no final key." : "They are not scored until you add the official key."}`}
              </p>
              {!(papers.geography && papers.topicwise) && (
                <p className="small">
                  Only your {papers.geography ? "Geography" : "Topicwise"} PDF is connected. {papers.hosted ? "Import the other one from your laptop." : <>Add the other one to <code className="path">{papers.inputFolder}</code>.</>}{" "}
                  <button type="button" className="btn btn-quiet" onClick={checkPapers} disabled={busy}>Check again</button>
                </p>
              )}
            </>
          )}
        </div>
      </SlotPanel>
    </div>
  );

  function renderMain() {
    if (!state) return null;
    if (state.status === "source-changed") {
      return (
        <EmptyState title="Today’s question PDFs have changed">
          <p>
            Today’s set was started with PDFs that are now missing or different. Your totals are safe and no question was swapped.
          </p>
          <p className="next">
            <strong>Next step:</strong>{" "}
            {state.hosted ? "import the same papers again from your laptop, then check again." : <>put the same original PDFs back in <code className="path">{state.inputFolder}</code>, then check again.</>}{" "}
            Otherwise a new set starts after midnight (India time).
          </p>
          <div className="q-actions"><button type="button" className="btn btn-lg" onClick={checkPapers} disabled={busy}>Check again</button></div>
        </EmptyState>
      );
    }
    if (state.status === "empty" || state.status === "shortfall") {
      const shortfall = state.status === "shortfall";
      return (
        <EmptyState title={shortfall ? `${state.available} of ${SET_SIZE} questions available. Add another eligible paper.` : "Add a Prelims paper to begin"}>
          <p>
            Your daily {SET_SIZE} questions come only from your own copies of UPSC Prelims GS I papers (2017–2026), kept {state.hosted ? "in your private storage" : "on this laptop"} and
            shown word for word. {shortfall ? "A day needs ten, so no partial set is started." : "No eligible question has been added yet, so there is no quiz today."}
          </p>
          <p className="next">
            <strong>Next step:</strong>{" "}
            {state.hosted ? "run the import tool on your laptop, then check again." : (
              <>
                put your original Geography and Topicwise PYQ PDFs in <code className="path">{state.inputFolder}</code>, then
                check again. The file names do not matter, but the files must be unchanged.
              </>
            )}
          </p>
          {state.problem && <p className="small muted">{PROBLEM[state.problem]}</p>}
          <div className="q-actions"><button type="button" className="btn btn-lg" onClick={checkPapers} disabled={busy}>Check again</button></div>
          {state.skipped > 0 && (
            <p className="small muted">
              {state.skipped} record{state.skipped === 1 ? " was" : "s were"} skipped because {state.skipped === 1 ? "it" : "they"} did not pass the checks
              (for example a year outside 2017–2026, a mixed booklet, a missing source page or a duplicate).
            </p>
          )}
        </EmptyState>
      );
    }
    if (showSummary && summary) return <Summary summary={summary} headingRef={focusTarget} />;
    if (item) return <QuestionCard key={item.slot} ref={focusTarget} item={item} busy={busy} onSubmit={submit} onNext={next} />;
    return (
      <section className="card empty" aria-labelledby="start-title">
        <h2 id="start-title">Today’s {SET_SIZE} questions are ready</h2>
        <p>
          Ten original Prelims GS I questions from your papers, one at a time. Nothing is counted until you open the first question.
        </p>
        <div className="q-actions">
          <button type="button" className="btn btn-lg" onClick={() => open(1)} disabled={busy}>Start today’s {SET_SIZE}</button>
        </div>
      </section>
    );
  }
}
