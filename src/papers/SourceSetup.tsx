import { useEffect, useState, type FormEvent } from "react";
import type { IssueType, KeyRow, PaperIssue, PaperRow, RowStatus, SourcesView } from "../../shared/paperTypes.ts";
import { chooseBooklet, getSources, paperPageUrl, registerFile, startReading, stopReading, unregisterFile, type Register } from "./api.ts";
import { ScanImage } from "./ScanImage.tsx";

const YEARS = Array.from({ length: 11 }, (_, i) => 2026 - i);
const STATUS: Record<RowStatus, { text: string; warn?: boolean }> = {
  verified: { text: "Checked and scored" },
  "not-read": { text: "Not read yet", warn: true },
  reading: { text: "Waiting to be read" },
  "booklet-needed": { text: "Choose booklet", warn: true },
  "booklet-conflict": { text: "Check booklet series", warn: true },
  "key-needed": { text: "Key needed", warn: true },
  "key-problem": { text: "Check the key", warn: true },
  ready: { text: "Scored with your key" },
  "key-provisional": { text: "Provisional key, not scored", warn: true },
  "for-notes": { text: "For notes" },
  "not-usable": { text: "Cannot be used", warn: true },
  replaced: { text: "Your own PDF is used" },
};
const ISSUE: Record<IssueType, string> = {
  "blank-page": "Page looks blank",
  "number-missing": "Question number not found",
  "end-unclear": "End of question unclear",
  "options-broken": "Options A to D unclear",
  "topic-unclear": "Subject unclear",
  duplicate: "Duplicate question",
  "cover-conflict": "The cover shows a different year, exam or paper",
  "cover-unclear": "The cover details could not be read",
  "not-readable": "The file could not be read",
  "series-conflict": "The file is for a different booklet series",
  "key-conflict": "The key has two answers",
};

function Issues({ row }: { row: PaperRow }) {
  const [shown, setShown] = useState<PaperIssue | null>(null);
  return (
    <div className="setup-issues">
      <p className="small muted">
        These were left out because the scan was not clear enough. Nothing was guessed. Topicwise pages can hold more than one question.
      </p>
      <ul>
        {row.issues.map((i, n) => (
          <li key={n}>
            <span>{i.number !== null && <strong>Q{i.number}: </strong>}{ISSUE[i.type]}</span>
            {i.page !== null && (
              <button type="button" className="btn btn-quiet" aria-expanded={shown === i} onClick={() => setShown(shown === i ? null : i)}>
                {shown === i ? "Hide" : "View"} PDF page {i.page}
              </button>
            )}
          </li>
        ))}
      </ul>
      {shown?.page != null && (
        <ScanImage key={`${row.id}-${shown.page}`} src={paperPageUrl(row.id, shown.page)} alt={`${row.year} ${row.stage} ${row.paper}, PDF page ${shown.page}`} />
      )}
    </div>
  );
}

interface FormProps { files: string[]; start: { kind: Register["kind"]; year: number; series: string }; busy: boolean; onSave: (r: Register) => void; onClose: () => void }

function AddForm({ files, start, busy, onSave, onClose }: FormProps) {
  const [kind, setKind] = useState(start.kind);
  const [year, setYear] = useState(start.year);
  const [series, setSeries] = useState(start.series);
  const [paper, setPaper] = useState("MAINS_GS1");
  const [file, setFile] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (kind === "mains") onSave({ kind, year, paper, file });
    else if (kind === "key") onSave({ kind, year, paper: "PRE_GS1", series, file });
    else onSave({ kind, year, paper: "PRE_GS1", series, file, confirmed });
  }

  return (
    <form className="setup-form" onSubmit={submit} aria-label="Add local PDF">
      <label><span className="kicker">What is it?</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as Register["kind"])}>
          <option value="key">Official Prelims GS I answer key</option>
          <option value="prelims">Prelims GS I paper</option>
          <option value="mains">Mains paper</option>
        </select>
      </label>
      <label><span className="kicker">Exam year</span>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y}>{y}</option>)}</select>
      </label>
      {kind === "mains" ? (
        <label><span className="kicker">Paper</span>
          <select value={paper} onChange={(e) => setPaper(e.target.value)}>
            <option value="MAINS_GS1">GS I</option><option value="MAINS_GS2">GS II</option><option value="MAINS_GS3">GS III</option>
          </select>
        </label>
      ) : (
        <label><span className="kicker">Booklet series</span>
          <select value={series} onChange={(e) => setSeries(e.target.value)}>{["A", "B", "C", "D"].map((s) => <option key={s}>{s}</option>)}</select>
        </label>
      )}
      <label className="wide"><span className="kicker">PDF in your papers folder</span>
        <select value={file} onChange={(e) => setFile(e.target.value)} required>
          <option value="">Choose a file</option>
          {files.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </label>
      {kind === "prelims" && (
        <label className="wide check">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>I checked that the cover shows booklet series {series}.</span>
        </label>
      )}
      <div className="q-actions wide">
        <button type="submit" className="btn" disabled={busy || !file}>Add this PDF</button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

/** Source panel: which papers and keys are connected, what is missing, and pages that need a look. */
export function SourceSetup({ inputFolder, hosted = false, onChange }: { inputFolder: string; hosted?: boolean; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SourcesView | null>(null);
  const [stage, setStage] = useState<"Prelims" | "Mains">("Prelims");
  const [form, setForm] = useState<FormProps["start"] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function act(action: () => Promise<SourcesView>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      setView(await action());
      if (done) setMessage(done);
      onChange();
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const running = view?.job.running ?? false;
  useEffect(() => {
    if (!open || !running) return;
    const timer = window.setInterval(() => {
      getSources().then((v) => { setView(v); if (!v.job.running) onChange(); }, () => { /* the next check tries again */ });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [open, running, onChange]);

  const rows = (view?.rows ?? []).filter((r) => r.stage === stage);
  const unread = (view?.rows ?? []).filter((r) => r.status === "not-read").length + (view?.keys ?? []).filter((k) => !k.read).length;

  const remove = (id: string, name: string) => (
    <button type="button" className="btn btn-quiet" disabled={busy || running} aria-label={`Remove ${name} from the list`} onClick={() => void act(() => unregisterFile(id), "Removed from the list. The PDF itself was not deleted.")}>Remove</button>
  );

  function action(r: PaperRow) {
    return (
      <div className="setup-actions">
        {!hosted && r.stage === "Prelims" && r.origin === "Topicwise" && r.seriesFrom !== "verified" && r.seriesFrom !== "page codes" && r.questions > 0 && (
          <select aria-label={`Booklet series for ${r.year}`} value={r.series ?? ""} disabled={busy} onChange={(e) => void act(() => chooseBooklet(r.year, e.target.value || null))}>
            <option value="">Booklet?</option>
            {["A", "B", "C", "D"].map((s) => <option key={s} value={s}>Series {s}</option>)}
          </select>
        )}
        {!hosted && (r.status === "key-needed" || r.status === "key-problem") && r.series && (
          <button type="button" className="btn btn-quiet" onClick={() => setForm({ kind: "key", year: r.year, series: r.series! })} aria-label={`Add key for ${r.year}`}>Add key</button>
        )}
        {r.issues.length > 0 && (
          <button type="button" className="btn btn-quiet" aria-expanded={expanded === r.id} onClick={() => setExpanded(expanded === r.id ? null : r.id)} aria-label={`Check ${r.issues.length} problems in ${r.year} ${r.stage} ${r.paper}`}>
            Check {r.issues.length}
          </button>
        )}
        {r.origin === "Registered" && r.status !== "not-usable" && (
          <a className="btn btn-quiet" href={paperPageUrl(r.id, 1)} target="_blank" rel="noreferrer" aria-label={`View first page of ${r.year} ${r.stage} ${r.paper}`}>View file</a>
        )}
        {!hosted && r.origin === "Registered" && remove(r.id, `${r.year} ${r.stage} ${r.paper}`)}
      </div>
    );
  }

  const keyText = (k: KeyRow) => {
    if (!k.read) return "Not read yet";
    if (k.problem) return ISSUE[k.problem];
    return `${k.answers} of 100 answers read clearly${k.withdrawn ? `, ${k.withdrawn} withdrawn by UPSC` : ""}`;
  };

  return (
    <details
      className="card scans"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (e.currentTarget.open && !view) void act(getSources);
      }}
    >
      <summary>Past papers and answer keys</summary>
      {open && (
        <div className="scans-body">
          {message && <p className="notice notice-info" role="status">{message}</p>}
          {!view && !message && <p className="small muted">Loading the list…</p>}
          {view && (
            <>
              <div className="card-head">
                <span className="pill">2016–2026</span>
                {!hosted && <button type="button" className="btn" onClick={() => setForm(form ? null : { kind: "key", year: 2024, series: "A" })} aria-expanded={form !== null}>Add local PDF</button>}
              </div>
              {form && (
                <AddForm
                  key={`${form.kind}-${form.year}-${form.series}`} files={view.files} start={form} busy={busy} onClose={() => setForm(null)}
                  onSave={(r) => void act(() => registerFile(r), "Added. Choose Read papers to check it.").then((ok) => { if (ok) setForm(null); })}
                />
              )}

              {running ? (
                <div className="notice notice-info">
                  <div className="grow">
                    <p>Reading your scans on this laptop: {view.job.done} of about {view.job.total} pages. You can keep studying.</p>
                    <div className="bar" role="progressbar" aria-label="Pages read" aria-valuemin={0} aria-valuemax={view.job.total} aria-valuenow={view.job.done}>
                      <span style={{ width: `${view.job.total ? (view.job.done / view.job.total) * 100 : 0}%` }} />
                    </div>
                  </div>
                  <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void act(stopReading, "Stopped. Finished papers are kept.")}>Stop</button>
                </div>
              ) : !hosted && unread > 0 && (
                <div className="notice notice-info">
                  <p>{unread} {unread === 1 ? "file or paper has" : "papers have"} not been read yet. Reading runs only on this laptop. All years together can take about half an hour.</p>
                  <button type="button" className="btn" disabled={busy} onClick={() => void act(startReading)}>Read papers</button>
                </div>
              )}
              {!running && view.job.failed && <p className="small" role="alert">Some files could not be read. They are marked below.</p>}

              <div className="chips" role="group" aria-label="Exam stage">
                {(["Prelims", "Mains"] as const).map((s) => (
                  <button key={s} type="button" className="chip" aria-pressed={stage === s} onClick={() => { setStage(s); setExpanded(null); }}>{s}</button>
                ))}
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label={`${stage} papers, scrollable`}>
                {/* Explicit roles: narrow screens stack the rows, which would otherwise drop the table meaning. */}
                <table className="q-table setup-table" role="table">
                  <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Year</th><th role="columnheader" scope="col">Paper</th><th role="columnheader" scope="col">Series</th><th role="columnheader" scope="col">Questions</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Action</th></tr></thead>
                  <tbody role="rowgroup">
                    {rows.map((r) => (
                      <tr role="row" key={r.id}>
                        <th role="rowheader" scope="row">{r.year}</th>
                        <td role="cell" data-label="Paper"><span>{r.paper}{r.origin === "Registered" && <span className="small muted"> (your PDF)</span>}</span></td>
                        <td role="cell" data-label="Series">{r.stage === "Mains" ? "—" : r.series ?? "Unknown"}</td>
                        <td role="cell" data-label="Questions">{r.questions || "—"}{r.scored > 0 && r.scored < r.questions && <span className="small muted"> ({r.scored} scored)</span>}</td>
                        <td role="cell" data-label="Status"><span className={`tag${STATUS[r.status].warn ? " tag-warn" : ""}`}>{r.status === "ready" && r.seriesFrom === "bank" ? "Scored with a checked key" : STATUS[r.status].text}</span></td>
                        <td role="cell">{action(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rows.filter((r) => r.id === expanded).map((r) => (
                <section key={r.id} aria-label={`Problems in ${r.year} ${r.stage} ${r.paper}`}>
                  <h3>{r.year} {r.stage} {r.paper}: {r.issues.length} to check</h3>
                  <Issues row={r} />
                </section>
              ))}

              {view.keys.length > 0 && (
                <ul className="setup-keys" aria-label="Answer keys">
                  {view.keys.map((k) => (
                    <li key={k.id}><span><strong>{k.year} key, Series {k.series}:</strong> {keyText(k)}</span>{!hosted && remove(k.id, `${k.year} key`)}</li>
                  ))}
                </ul>
              )}

              <div className="next small">
                {hosted
                  ? <p><strong>This is a private copy for reading.</strong> To add papers, keys or a booklet letter, use the app on your laptop, then import again.</p>
                  : <p><strong>Your original files stay on this laptop.</strong> Put new PDFs in <code className="path">{inputFolder}</code>, then add them here.</p>}
                <p>
                  Questions count towards accuracy only when the official UPSC key for the same year and booklet is added.
                  A question list from a scan can be incomplete, so no year is marked complete.
                  Adding or changing papers can make some questions repeat early.
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </details>
  );
}
