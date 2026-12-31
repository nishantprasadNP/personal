import type { StudyNote } from "../../shared/bankTypes.ts";
import { CHOICES, type Choice } from "../../shared/quizTypes.ts";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
const outside = (url: string) => /^https:\/\//.test(url);

/** The reason for the keyed answer, then one line for each other option. Shown only after an answer. */
export function StudyNotes({ note, correct, selected }: { note: StudyNote; correct: Choice; selected: Choice }) {
  const same = note.options[correct].trim() === note.why.trim();
  return (
    <section className="explain" aria-label="Study explanation">
      <p className="kicker">Why {correct}</p>
      <p>{note.why}</p>
      <ul className="study-options">
        {CHOICES.filter((c) => c !== correct || !same).map((c) => (
          <li key={c}><strong>{c}</strong><span>{note.options[c]}{c === selected && c !== correct && <span className="muted"> (your answer)</span>}</span></li>
        ))}
      </ul>
      <p className="small muted">Written by ChatGPT, not by UPSC, and not reviewed by an expert. The answer letter comes from the key sheet.</p>
      <p className="small">
        {outside(note.keyUrl) && <a href={note.keyUrl} target="_blank" rel="noreferrer">Answer key</a>}{" "}
        <span className="muted">({note.keyHost})</span>
        {note.refs.filter(outside).map((r) => <span key={r}> · <a href={r} target="_blank" rel="noreferrer">{host(r)}</a></span>)}
      </p>
    </section>
  );
}
