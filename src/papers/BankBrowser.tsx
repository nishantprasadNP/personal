import { useEffect, useState } from "react";
import type { BankCheck, BankPaper, BankQuestion } from "../../shared/bankTypes.ts";
import { CHOICES, type Choice } from "../../shared/quizTypes.ts";
import { StudyNotes } from "../quiz/StudyNotes.tsx";
import { bankScanUrl, checkBankAnswer, getBank, getBankPaper } from "./api.ts";
import { ScanImage } from "./ScanImage.tsx";

const HELD: Partial<Record<BankQuestion["status"], string>> = {
  dropped: "Dropped by UPSC. There is no answer, so it is never scored.",
  provisional: "Only a provisional key exists for this paper, so it is not scored and no answer is shown.",
  reading: "Mains question, for reading only.",
};

/** Practise one Prelims question. Nothing is saved. */
function Practice({ paper, question }: { paper: BankPaper; question: BankQuestion }) {
  const [picked, setPicked] = useState<Choice | null>(null);
  const [result, setResult] = useState<BankCheck | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    if (!picked) return;
    setBusy(true);
    setMessage(null);
    try { setResult(await checkBankAnswer(paper.id, question.number, picked)); } catch (e) { setMessage(e instanceof Error ? e.message : "Something went wrong. Please try again."); } finally { setBusy(false); }
  }

  return (
    <form className="result" onSubmit={(e) => { e.preventDefault(); void check(); }}>
      <fieldset className="options options-letters" disabled={busy || result !== null}>
        <legend className="sr-only">Choose one answer for {paper.year} question {question.number}</legend>
        {CHOICES.map((c) => (
          <label key={c} className={`option${picked === c ? " is-selected" : ""}${result?.correctChoice === c ? " is-official" : ""}`}>
            <input type="radio" name="bank-answer" value={c} checked={picked === c} onChange={() => setPicked(c)} />
            <span className="letter" aria-hidden="true">{c}</span><span className="sr-only">{c}. </span>
            {result?.correctChoice === c && <span className="option-tags"><span className="tag tag-official">✓ Answer</span></span>}
          </label>
        ))}
      </fieldset>
      {!result && <div className="q-actions"><button type="submit" className="btn" disabled={!picked || busy}>Check answer</button><span className="small muted">Practice only. My Progress does not change.</span></div>}
      <div role="status" aria-live="polite">
        {message && <p className="notice notice-info">{message}</p>}
        {result?.correctChoice && (
          <p className={`verdict ${result.verdict === "correct" ? "verdict-ok" : "verdict-bad"}`}>
            <span><strong>{result.verdict === "correct" ? "✓ Correct." : "✗ Not correct."}</strong> The key says {result.correctChoice}.</span>
          </p>
        )}
        {result?.study && result.correctChoice && <StudyNotes note={result.study} correct={result.correctChoice} selected={result.selected} />}
      </div>
    </form>
  );
}

/** Every imported past question, whatever its subject. Reading and practice here never touch the daily ten or the totals. */
export function BankBrowser() {
  const [open, setOpen] = useState(false);
  const [papers, setPapers] = useState<BankPaper[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [questions, setQuestions] = useState<BankQuestion[] | null>(null);
  const [number, setNumber] = useState(1);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || papers) return;
    getBank().then((p) => { setPapers(p); setChosen(p[0]?.id ?? ""); setFailed(false); }, () => setFailed(true));
  }, [open, papers, attempt]);
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    setQuestions(null);
    getBankPaper(chosen).then((q) => { if (live) { setQuestions(q); setFailed(false); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [chosen, attempt]);

  const paper = papers?.find((p) => p.id === chosen);
  const at = questions?.findIndex((q) => q.number === number) ?? -1;
  const question = questions?.[at];
  const years = [...new Set((papers ?? []).map((p) => p.year))];
  const choose = (year: number, name: string) => {
    const inYear = papers!.filter((p) => p.year === year);
    setChosen((inYear.find((p) => `${p.stage} ${p.paper}` === name) ?? inYear[0]).id);
    setNumber(1);
  };

  return (
    <details className="card scans" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Browse all past questions</summary>
      {open && (
        <div className="scans-body">
          <p className="small muted">
            Every question of Prelims GS I and Mains GS I to III, 2016–2026, in all subjects, on the original page.
            Your daily ten still use only your five subjects.
          </p>
          {failed && <div className="notice notice-info" role="alert"><p>The questions could not be loaded.</p><button type="button" className="btn" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>}
          {!papers && !failed && <p className="small muted">Loading the list…</p>}
          {papers?.length === 0 && <p>No question bank has been imported yet.</p>}
          {paper && papers && (
            <>
              <div className="scan-filters">
                <label><span className="kicker">Exam year</span>
                  <select value={paper.year} onChange={(e) => choose(Number(e.target.value), `${paper.stage} ${paper.paper}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
                </label>
                <label><span className="kicker">Exam paper</span>
                  <select value={`${paper.stage} ${paper.paper}`} onChange={(e) => choose(paper.year, e.target.value)}>
                    {papers.filter((p) => p.year === paper.year).map((p) => <option key={p.id}>{`${p.stage} ${p.paper}`}</option>)}
                  </select>
                </label>
              </div>
              {questions && (
                <div className="bank-list" role="group" aria-label={`Questions in ${paper.year} ${paper.stage} ${paper.paper}`}>
                  {questions.map((q) => (
                    <button key={q.number} type="button" aria-current={q.number === number} className={q.status === "dropped" || q.status === "provisional" ? "held" : ""}
                      aria-label={`Question ${q.number}${q.status === "dropped" ? ", dropped" : q.status === "provisional" ? ", not scored" : ""}`} onClick={() => setNumber(q.number)}>{q.number}</button>
                  ))}
                </div>
              )}
              {questions && question && (
                <article key={`${paper.id}/${question.number}`} className="scans-body" aria-label={`${paper.year} ${paper.stage} ${paper.paper} question ${question.number}`}>
                  <div className="scan-nav">
                    <button type="button" className="btn btn-quiet" disabled={at === 0} onClick={() => setNumber(questions[at - 1].number)}>Previous question</button>
                    <strong role="status">{paper.year} {paper.stage} {paper.paper}{paper.series && `, Series ${paper.series}`}: question {question.number}</strong>
                    <button type="button" className="btn btn-quiet" disabled={at === questions.length - 1} onClick={() => setNumber(questions[at + 1].number)}>Next question</button>
                  </div>
                  {HELD[question.status] && <p className="small"><span className="tag">{question.status === "reading" ? "Reading" : "Not scored"}</span> {HELD[question.status]}</p>}
                  <p className="small muted">This is the whole original page. Look for printed number {question.number}. The starting place is approximate, and a question can continue in the next column{question.pages.length > 1 ? " or on the next page below" : ""}.</p>
                  {question.pages.map((p, i) => (
                    <ScanImage key={p} src={bankScanUrl(paper.id, p)} at={i === 0 && paper.stage === "Prelims" ? question.at : null} alt={`Original page ${p} of UPSC ${paper.year} ${paper.stage} ${paper.paper}, with question ${question.number}`} />
                  ))}
                  {question.status === "scored" && <Practice paper={paper} question={question} />}
                  <a className="small" href={paper.source} target="_blank" rel="noreferrer">Original paper on upsc.gov.in</a>
                </article>
              )}
            </>
          )}
        </div>
      )}
    </details>
  );
}
