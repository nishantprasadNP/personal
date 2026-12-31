import { SUBJECTS, type Subject } from "../../shared/calendarSchema.ts";

interface Props {
  selected: Subject[];
  onChange: (next: Subject[]) => void;
}

/** Narrows which notes or news are visible. It never changes the daily quiz. */
export function SubjectFilter({ selected, onChange }: Props) {
  const toggle = (s: Subject) =>
    onChange(selected.includes(s) ? selected.filter((x) => x !== s) : SUBJECTS.filter((x) => x === s || selected.includes(x)));

  return (
    <fieldset className="filter">
      <legend className="kicker">Subjects</legend>
      <div className="chips">
        {SUBJECTS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={selected.includes(s)} onClick={() => toggle(s)}>
            {selected.includes(s) && <span aria-hidden="true">✓ </span>}
            {s}
          </button>
        ))}
      </div>
      <div className="filter-foot">
        <p className="small muted" role="status" aria-live="polite">
          {selected.length === 0 ? "Showing all five subjects." : `Showing: ${selected.join(", ")}.`}
        </p>
        {selected.length > 0 && (
          <button type="button" className="btn btn-quiet" onClick={() => onChange([])}>Clear filter</button>
        )}
      </div>
    </fieldset>
  );
}
