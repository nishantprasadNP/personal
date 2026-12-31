import { useState, type FormEvent } from "react";
import type { TodayResponse } from "../../shared/calendar.ts";
import { SUBJECTS, type Subject } from "../../shared/calendarSchema.ts";
import { longDate } from "../../shared/format.ts";
import type { NewsItem, NewsState, NewsSubject } from "../../shared/studyTypes.ts";
import { EmptyState } from "../components/EmptyState.tsx";
import { SlotPanel } from "../components/SlotPanel.tsx";
import { SubjectFilter } from "../components/SubjectFilter.tsx";
import { BriefingPanel } from "../news/BriefingPanel.tsx";
import { call } from "../quiz/api.ts";
import { storyKey } from "../../shared/stories.ts";
import { useLoad } from "../useLoad.ts";

export function CurrentAffairsTab({ today }: { today: TodayResponse }) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const { data, setData, missing, failed, reason, load } = useLoad<NewsState>("/api/news", today.day);
  const edition = data?.edition ?? null;
  const items = edition?.items.filter((i) => !subjects.length || (subjects as NewsSubject[]).includes(i.subject)) ?? [];

  return (
    <div className="lesson-grid">
      <div className="stack">
        <BriefingPanel day={today.day} onChecked={load} />
        {failed && <p className="notice notice-error" role="alert">The saved edition could not be loaded. {reason}</p>}
        {missing && (
          <EmptyState title="No Vision IAS edition loaded">
            <p>
              This tab shows a short current affairs lesson built only from Vision IAS. Nothing is shown until a real
              edition is loaded, and no news is made up.
            </p>
            <p>Vision IAS does not allow automatic copying without written permission, so automatic loading is off.</p>
            <p className="next"><strong>Next step:</strong> briefings and summaries are shown in the private online version.</p>
            {subjects.length > 0 && <p className="small muted">No items match the filter yet, because no edition is loaded.</p>}
          </EmptyState>
        )}
        {edition && <Edition key={edition.publishedOn} edition={edition} items={items} />}
        {data && <AddSummary day={today.day} onSaved={setData} />}
      </div>
      <SlotPanel tab="current-affairs" today={today}>
        <SubjectFilter selected={subjects} onChange={setSubjects} />
      </SlotPanel>
    </div>
  );
}

const originText = (i: NewsItem) =>
  i.from === "sheet" ? "From your daily briefing, written by ChatGPT. Not checked for accuracy by this website."
    : i.asks ? "Original study notes based on the linked article. These are not quotations from Vision IAS." : "Your own summary of the linked article.";

/** Every story of the edition, however many there are. Each title appears once, as the button that opens its story. */
function Edition({ edition, items }: { edition: NonNullable<NewsState["edition"]>; items: NewsItem[] }) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const core = items.filter((i) => i.subject !== "Other"), other = items.filter((i) => i.subject === "Other");
  const first = [...core, ...other][0];
  const total = edition.items.length;
  const story = (i: NewsItem) => {
    const key = storyKey(i), id = `story-${edition.items.indexOf(i)}`, on = toggled[key] ?? i === first;
    return (
      <article key={key} className="story">
        <h3><button type="button" className="story-title" aria-expanded={on} aria-controls={on ? id : undefined} onClick={() => setToggled({ ...toggled, [key]: !on })}><span>{i.title}</span><span className="pill">{i.subject === "Other" ? "Other topic" : i.subject}</span></button></h3>
        {on && (
          <div id={id} className="stack">
            {i.asks ? <dl className="transcript">{i.facts.map((f, k) => <div key={i.asks![k].factId}><dt>{i.asks![k].text}</dt><dd>{f}</dd></div>)}</dl>
              : i.from === "sheet" ? <div className="prose">{i.facts.map((f, k) => <p key={k}>{f}</p>)}</div>
              : <ul className="bullets">{i.facts.map((f) => <li key={f}><span>{f}</span></li>)}</ul>}
            <p className="small muted">{originText(i)}</p>
            <a href={i.url} target="_blank" rel="noopener noreferrer">{i.kind === "brief" ? "Read Vision IAS short items page" : "Read Vision IAS article"}</a>
          </div>
        )}
      </article>
    );
  };
  return (
    <section className="card stack" aria-labelledby="edition-title">
      <div>
        <h2 id="edition-title">{edition.isToday ? "Today’s edition" : "Last available edition"}</h2>
        <p className="muted">{longDate(edition.publishedOn)} · {total === 1 ? "Only one story is available" : `${total} stories available`}</p>
        {!edition.isToday && <p role="status">Waiting for a new briefing.</p>}
      </div>
      {edition.missing > 0 && <p className="notice notice-info">This edition is incomplete: {edition.missing} supplied {edition.missing === 1 ? "part" : "parts"} could not be added. The other stories are below.</p>}
      {core.map(story)}
      {other.length > 0 && <h3 className="story-group">More from this edition</h3>}
      {other.map(story)}
      {items.length === 0 && <p className="small muted">No story in this edition matches the filter.</p>}
    </section>
  );
}

function AddSummary({ day, onSaved }: { day: string; onSaved: (n: NewsState) => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const text = (name: string) => String(f.get(name) ?? "").trim();
    setBusy(true);
    try {
      onSaved(await call<NewsState>("/api/news", {
        url: text("url"), publishedOn: text("publishedOn"), subject: text("subject"), title: text("title"),
        facts: text("facts").split("\n").map((l) => l.trim()).filter(Boolean), ownWords: f.get("ownWords") === "on",
      }));
      form.reset();
      setMessage("Saved.");
    } catch (err) {
      const text = (err as Error).message;
      setMessage(text === "Invalid request." ? "Please check the form: use a full https://visionias.in/current-affairs/… link and 1 to 10 facts of 10 to 400 letters, one on each line, without links." : text);
    } finally { setBusy(false); }
  }
  return (
    <details className="card">
      <summary>Add a Vision IAS summary</summary>
      <form className="news-form" onSubmit={submit}>
        <label>Article link<input name="url" type="url" required maxLength={500} placeholder="https://visionias.in/current-affairs/…" /></label>
        <label>Published on<input name="publishedOn" type="date" required max={day} defaultValue={day} /></label>
        <label>Subject<select name="subject">{SUBJECTS.map((s) => <option key={s}>{s}</option>)}<option value="Other">Other topic</option></select></label>
        <label>Short title<input name="title" required minLength={5} maxLength={160} /></label>
        <label>Facts, one on each line<textarea name="facts" required rows={5} maxLength={4200} /></label>
        <label className="check"><input name="ownWords" type="checkbox" required /> I wrote these facts in my own words.</label>
        <p className="small muted">A story with the same link is corrected; any other is added to the edition. To correct a short item, keep its title the same.</p>
        <button type="submit" className="btn btn-lg" disabled={busy}>Save summary</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
