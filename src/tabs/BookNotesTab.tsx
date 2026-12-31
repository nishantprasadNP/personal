import { useEffect, useRef, useState } from "react";
import type { TodayResponse } from "../../shared/calendar.ts";
import type { Subject } from "../../shared/calendarSchema.ts";
import type { BookHit, Citation, CitedLine, NotesState, NoteTopic } from "../../shared/studyTypes.ts";
import { EmptyState } from "../components/EmptyState.tsx";
import { SlotPanel } from "../components/SlotPanel.tsx";
import { SubjectFilter } from "../components/SubjectFilter.tsx";
import { ScanImage } from "../papers/ScanImage.tsx";
import { call } from "../quiz/api.ts";
import { useLoad } from "../useLoad.ts";

const pageText = (c: Citation) => `PDF page ${c.page}${c.label ? `, printed page ${c.label}` : ""}`;
const paperName = (p: string) => ({ MAINS_GS1: "GS I", MAINS_GS2: "GS II", MAINS_GS3: "GS III" })[p] ?? p;
type Open = { kind: "page"; cite: Citation } | { kind: "mains"; index: number; label: string };

export function BookNotesTab({ today }: { today: TodayResponse }) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const { data, missing, failed, load } = useLoad<NotesState>("/api/notes", today.day);
  const [open, setOpen] = useState<Open | null>(null);
  const [preparing, setPreparing] = useState(false);
  const back = useRef<HTMLElement | null>(null);

  // Finish today's notes one topic at a time. The server decides what is still due.
  const due = Boolean(data?.books.length && data.topics.some((t) => t.status === "waiting"));
  useEffect(() => {
    if (!due) return;
    let live = true;
    void (async () => {
      setPreparing(true);
      try {
        for (let n = 0; live && n < 10; n++) {
          const { more } = await call<{ more: boolean }>("/api/notes/prepare", {});
          if (live) await load();
          if (!more) break;
        }
      } catch { /* the topic keeps its waiting text */ } finally { if (live) setPreparing(false); }
    })();
    return () => { live = false; };
  }, [due, load]);

  const show = (next: Open) => { back.current = document.activeElement as HTMLElement; setOpen(next); };
  const close = () => { setOpen(null); requestAnimationFrame(() => back.current?.focus()); };
  const topics = (data?.topics ?? []).filter((t) => !subjects.length || subjects.includes(t.subject));

  return (
    <div className="lesson-grid">
      <div className="stack">
        {failed && <p className="notice notice-error" role="alert">Notes could not be loaded. Reopen this tab to try again.</p>}
        {open && <Viewer open={open} last={data?.books.find((b) => open.kind === "page" && b.ref === open.cite.book)?.pages ?? 0} onClose={close} />}
        {(missing || (data && data.books.length === 0)) && (
          <EmptyState title="Connect a basic book and a past question">
            <p>
              Each note starts from a real past UPSC question and is explained only from basic books you own,
              with a page reference for every fact. No books are connected yet, so no notes are shown.
            </p>
            <p className="next"><strong>Next step:</strong> {missing ? "books are added in the private online version." : "add a book with the import tool on your laptop. The steps are in the README."}</p>
            {data && topics.length > 0 && (
              <>
                <h3 className="kicker">Today’s questions will need</h3>
                <ul className="topic-list">{topics.map((t) => <li key={t.key}><strong>{t.topic}</strong> <span className="muted">{t.subject} · {t.questions.map((q) => `${q.year} Q${q.number}`).join(", ")}</span></li>)}</ul>
              </>
            )}
            {subjects.length > 0 && <p className="small muted">No notes match the filter yet, because no book is connected.</p>}
          </EmptyState>
        )}
        {data && data.books.length > 0 && (
          <>
            {topics.map((t) => <Note key={t.key} t={t} preparing={preparing} onOpen={show} />)}
            {topics.length === 0 && <EmptyState title="No notes to show"><p>{subjects.length ? "No topic from today’s ten matches the filter." : "Today’s ten questions are not ready, so there is nothing to explain yet."}</p></EmptyState>}
          </>
        )}
      </div>
      <SlotPanel tab="book-notes" today={today}>
        <SubjectFilter selected={subjects} onChange={setSubjects} />
        {data && data.books.length > 0 && <Shelf data={data} onOpen={show} />}
      </SlotPanel>
    </div>
  );
}

function Note({ t, preparing, onOpen }: { t: NoteTopic; preparing: boolean; onOpen: (o: Open) => void }) {
  const cited = (l: CitedLine, i: number) => (
    <li key={i}>
      <span>{l.text}</span>
      <button type="button" className="cite" onClick={() => onOpen({ kind: "page", cite: l.cite })} aria-label={`Open ${l.cite.title}, ${l.cite.edition}, ${pageText(l.cite)}`}>p. {l.cite.label ?? l.cite.page}</button>
    </li>
  );
  const r = t.related;
  return (
    <article className="card note" aria-label={t.topic}>
      <div className="q-meta">
        <span className="pill">{t.subject}</span>
        <span className="q-source">{t.questions.map((q) => `${q.year} PRELIMS / ${q.series} / Q${q.number}`).join(" · ")}</span>
      </div>
      <h2>{t.topic}</h2>
      {t.status === "ready" && (
        <>
          <p className="kicker">What the question tests</p>
          <ul className="bullets">{t.core.map(cited)}</ul>
          {t.context.length > 0 && <><p className="kicker">Useful context</p><ul className="bullets">{t.context.map(cited)}</ul></>}
          {t.mains && <><p className="kicker">For Mains</p><ul className="bullets">{cited(t.mains, 0)}</ul></>}
          <p className="small muted">Written by AI from the cited pages of your book. Open a page to check a point.</p>
        </>
      )}
      {(t.status === "waiting" || t.status === "working") && <p role="status">{preparing || t.status === "working" ? "Preparing this note from your books…" : "This note is not ready yet. Reopen this tab to try again."}</p>}
      {t.status === "insufficient" && <p><strong>Not covered in your supplied books.</strong> There is no verified page for this point.</p>}
      {t.status === "unavailable" && <p><strong>The free AI writer is not available right now.</strong> You can still search your books in the side panel. This note is tried again later today.</p>}
      {r && (
        <div className="explain">
          <p className="kicker">Mains connection</p>
          <p>{r.year} {paperName(r.paper)} · Q{r.number} <span className="muted">on the same broad topic, for reading only</span></p>
          {r.refIndex !== null && <button type="button" className="cite" onClick={() => onOpen({ kind: "mains", index: r.refIndex!, label: `${r.year} Mains ${paperName(r.paper)}, question ${r.number}` })}>Open Mains question</button>}
        </div>
      )}
    </article>
  );
}

function Viewer({ open, last, onClose }: { open: Open; last: number; onClose: () => void }) {
  const [page, setPage] = useState(open.kind === "page" ? open.cite.page : 0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { setPage(open.kind === "page" ? open.cite.page : 0); heading.current?.focus(); }, [open]);
  const cite = open.kind === "page" ? { ...open.cite, page, label: page === open.cite.page ? open.cite.label : null } : null;
  const title = cite ? `${cite.title}, ${cite.edition}` : (open as { label: string }).label;
  return (
    <section className="card viewer" aria-labelledby="viewer-title">
      <div className="card-head">
        <h2 id="viewer-title" ref={heading} tabIndex={-1}>{title}</h2>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Back to note</button>
      </div>
      {cite && (
        <div className="viewer-bar">
          <button type="button" className="btn btn-quiet" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous page</button>
          <span>{pageText(cite)}</span>
          <button type="button" className="btn btn-quiet" disabled={page >= last} onClick={() => setPage(page + 1)}>Next page</button>
        </div>
      )}
      <ScanImage key={cite ? page : "mains"} src={cite ? `/api/books/${cite.book}/${page}` : `/api/papers/references/${(open as { index: number }).index}`} alt={cite ? `${title}, ${pageText(cite)}` : `Scan of ${title}`} />
    </section>
  );
}

function Shelf({ data, onOpen }: { data: NotesState; onOpen: (o: Open) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<BookHit[] | null>(null);
  const [failed, setFailed] = useState(false);
  return (
    <section aria-labelledby="shelf-title" className="shelf">
      <h3 id="shelf-title" className="kicker">Your books</h3>
      <ul>{data.books.map((b) => <li key={b.ref}><strong>{b.title}</strong> <span className="small muted">{b.edition} · {b.subject} · {b.pages} pages{b.unread ? `, ${b.unread} without readable text` : ""}</span></li>)}</ul>
      <form onSubmit={(e) => { e.preventDefault(); call<BookHit[]>("/api/books/search", { q }).then((h) => { setHits(h); setFailed(false); }, () => setFailed(true)); }}>
        <label htmlFor="book-q" className="small">Search your books</label>
        <div className="search-row">
          <input id="book-q" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} maxLength={100} required />
          <button type="submit" className="btn">Search</button>
        </div>
      </form>
      <div role="status">
        {failed && <p className="small">Search did not work. Please try again.</p>}
        {hits?.length === 0 && <p className="small">No page mentions all of these words.</p>}
      </div>
      {hits && hits.length > 0 && <ul className="hits">{hits.map((h) => <li key={`${h.cite.book}/${h.cite.page}`}><button type="button" className="cite" onClick={() => onOpen({ kind: "page", cite: h.cite })}>{h.cite.title}, {pageText(h.cite)}</button><p className="small muted">{h.snippet}</p></li>)}</ul>}
    </section>
  );
}
