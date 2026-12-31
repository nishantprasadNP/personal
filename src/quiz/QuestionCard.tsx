import { forwardRef, useEffect, useState } from "react";
import { CHOICES, type AnswerResult, type Choice, type RevealedItem } from "../../shared/quizTypes.ts";
import { ScanImage } from "../papers/ScanImage.tsx";
import { call, paperUrl, scanUrl } from "./api.ts";
import { StudyNotes } from "./StudyNotes.tsx";

interface Props {
  item: RevealedItem;
  busy: boolean;
  onSubmit: (choice: Choice) => void;
  onNext: () => void;
}

const booklet = (i: RevealedItem) => (i.source.series === "?" ? "booklet not known" : `booklet ${i.source.series}`);
const sourceLine = (i: RevealedItem) => `${i.source.year} / ${i.source.series === "?" ? "SET NOT KNOWN" : `SET ${i.source.series}`} / Q${i.source.number}`;
const sourceLabel = (i: RevealedItem) =>
  `Source: UPSC Prelims ${i.source.year}, General Studies Paper I, ${booklet(i)}, question ${i.source.number}`;

function PaperLink({ item, children }: { item: RevealedItem; children: string }) {
  if (item.source.compilation) {
    return (
      <span className="small muted">
        {item.source.originalPage && `Exam paper page ${item.source.originalPage} · `}your {item.source.compilation === "Registered" ? "paper" : item.source.compilation} PDF, page {item.source.pdfPage}
      </span>
    );
  }
  if (!item.paperAvailable) {
    return <span className="small muted">Original paper file not connected (PDF page {item.source.pdfPage}).</span>;
  }
  return (
    <a className="paper-link" href={paperUrl(item.slot, item.source.pdfPage)} target="_blank" rel="noreferrer">
      {children} · p. {item.source.pdfPage}
    </a>
  );
}

function Verdict({ attempt }: { attempt: AnswerResult }) {
  switch (attempt.verdict) {
    case "correct":
      return <p className="verdict verdict-ok"><span aria-hidden="true">✓ </span><strong>Correct.</strong> Official answer: {attempt.correctChoice}.</p>;
    case "incorrect":
      return (
        <p className="verdict verdict-bad">
          <span aria-hidden="true">✗ </span><strong>Not correct.</strong> You chose {attempt.selected}. Official answer: {attempt.correctChoice}.
        </p>
      );
    case "pending":
      return (
        <div className="verdict verdict-pending">
          <p><span className="tag tag-pending">Key pending</span></p>
          <p><strong>Your answer has been saved.</strong> This attempt counts toward today’s ten. It does not affect accuracy because there is no final official key yet.</p>
        </div>
      );
    case "withdrawn":
      return <p className="verdict verdict-pending"><strong>Withdrawn by UPSC.</strong> Your answer is saved but this question is not scored.</p>;
  }
}

/** Points to today's finished note on the same idea, if there is one. The official key alone decides the answer. */
function BookNote({ day, slot }: { day: string; slot: number }) {
  const [topic, setTopic] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    call<{ topic: string | null }>(`/api/quiz/note/${day}/${slot}`).then((r) => { if (live) setTopic(r.topic); }, () => {});
    return () => { live = false; };
  }, [day, slot]);
  return topic
    ? <p>Your books cover this idea. <a href="#/book-notes">Read today’s note on {topic}</a></p>
    : <p>Book explanation unavailable.</p>;
}

export const QuestionCard = forwardRef<HTMLHeadingElement, Props>(function QuestionCard({ item, busy, onSubmit, onNext }, ref) {
  const [picked, setPicked] = useState<Choice | null>(item.attempt?.selected ?? null);
  const attempt = item.attempt;
  const selected = attempt?.selected ?? picked;
  const isLast = item.slot === item.size;

  return (
    <article className="card question" aria-labelledby="q-count">
      <div className="q-meta">
        <ul className="q-subjects" aria-label="Subjects">
          {item.subjects.map((s) => <li key={s} className="pill">{s}</li>)}
        </ul>
        <span className="q-source" aria-label={sourceLabel(item)}>{sourceLine(item)}</span>
      </div>

      <h2 id="q-count" ref={ref} tabIndex={-1} className="q-count">Question {item.slot} of {item.size}</h2>
      {item.stem === null
        ? <ScanImage src={scanUrl(item.day, item.slot)} alt={`Scan of the original question and its options A to D. ${sourceLabel(item)}`} />
        : <p id="q-stem" className="stem">{item.stem}</p>}
      {item.table && (
        <div className="table-wrap">
          <table className="q-table">
            <tbody>
              {item.table.map((row, r) => (
                <tr key={r}>{row.map((cell, c) => (r === 0 ? <th key={c} scope="col">{cell}</th> : <td key={c}>{cell}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (picked && !attempt) onSubmit(picked);
        }}
      >
        <fieldset className={`options${item.options ? "" : " options-letters"}`} disabled={Boolean(attempt) || busy}>
          <legend className="sr-only">Choose one answer for question {item.slot}</legend>
          {CHOICES.map((c) => {
            const mine = selected === c;
            const official = attempt?.correctChoice === c;
            return (
              <label key={c} className={`option${mine ? " is-selected" : ""}${official ? " is-official" : ""}`}>
                <input type="radio" name={`answer-${item.slot}`} value={c} checked={mine} onChange={() => setPicked(c)} />
                <span className="letter" aria-hidden="true">{c}</span>
                <span className="sr-only">{c}. </span>
                {item.options && <span className="option-text">{item.options[c]}</span>}
                {attempt && (mine || official) && (
                  <span className="option-tags">
                    {mine && <span className="tag">Your answer</span>}
                    {official && <span className="tag tag-official">✓ Official answer</span>}
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>

        {!attempt && (
          <div className="q-actions">
            <button type="submit" className="btn btn-lg" disabled={!picked || busy}>Submit answer</button>
            <PaperLink item={item}>Open paper</PaperLink>
          </div>
        )}
      </form>

      <div role="status" aria-live="polite">
        {attempt && (
          <div className="result">
            <Verdict attempt={attempt} />
            {attempt.official && (
              <div className="explain">
                <p className="kicker">Revise next</p>
                <p><strong>{attempt.official.topic}.</strong> {attempt.official.focus}</p>
                <p className="small muted">A study pointer, not an official explanation.</p>
                {attempt.official.keyUrl && <a className="small" href={attempt.official.keyUrl} target="_blank" rel="noreferrer">
                  Official UPSC answer key: {item.source.year} Prelims GS I, Series {item.source.series}, question {item.source.number} (key page {attempt.official.keyPage})
                </a>}
              </div>
            )}
            {attempt.study && attempt.correctChoice && <StudyNotes note={attempt.study} correct={attempt.correctChoice} selected={attempt.selected} />}
            <div className="explain">
              <p className="kicker">{attempt.study ? "From your books" : "Explanation"}</p>
              {attempt.explanation ? <p>{attempt.explanation}</p> : <BookNote day={item.day} slot={item.slot} />}
              <PaperLink item={item}>Read the original paper</PaperLink>
            </div>
          </div>
        )}
      </div>

      {attempt && (
        <div className="q-actions">
          <button type="button" className="btn btn-lg" onClick={onNext} disabled={busy}>
            {isLast ? "View summary" : "Next question"}
          </button>
        </div>
      )}
    </article>
  );
});
