import { useState } from "react";
import { REASON_TEXT, SYNC_TEXT, type Briefing, type BriefingState } from "../../shared/briefingTypes.ts";
import { istTime, longDate, shortDate } from "../../shared/format.ts";
import type { StoriesRecord } from "../../shared/studyTypes.ts";
import { linkDate } from "../../shared/visionLink.ts";
import { call } from "../quiz/api.ts";
import { useLoad } from "../useLoad.ts";
import { Markdown } from "./Markdown.tsx";

/** The daily briefing from the owner's Google Sheet. The browser talks only to this site, never to Google. */
export function BriefingPanel({ day, onChecked }: { day: string; onChecked: () => void }) {
  const { data, setData, missing, failed, load } = useLoad<BriefingState>("/api/briefing", day);
  const [older, setOlder] = useState<Briefing | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const latest = data?.latest ?? null;

  if (missing) return null; // the laptop version has no briefing
  if (failed) return <p className="notice notice-error" role="alert">The briefing could not be loaded. Reopen this tab to try again.</p>;
  if (!data) return <p className="muted">Loading the briefing…</p>;

  async function refresh() {
    setBusy(true);
    setMessage(null);
    try { setData(await call<BriefingState>("/api/briefing/refresh", {})); setMessage("Checked just now."); onChecked(); }
    catch (e) { setMessage((e as Error).message); void load(); }
    finally { setBusy(false); }
  }
  async function pick(date: string) {
    if (date === latest?.date) return setOlder(null);
    try { setOlder(await call<Briefing>(`/api/briefing/${date}`)); } catch (e) { setMessage((e as Error).message); }
  }

  const { sync } = data;
  const ready = latest?.date === data.day;
  const shown = older ?? latest;
  const listed = data.stories?.outcome === "published" || data.stories?.outcome === "partial";
  const reason = sync.reason ? REASON_TEXT[sync.reason] : null;
  return (
    <>
      <section className="card stack" aria-labelledby="briefing-title">
        <div>
          <h2 id="briefing-title">Today’s briefing</h2>
          <p className="muted">{longDate(data.day)}</p>
        </div>
        {sync.status === "SECURITY_BLOCKED" && <p className="notice notice-error" role="alert"><strong>{SYNC_TEXT.SECURITY_BLOCKED}</strong> {reason}</p>}
        {ready ? <p role="status">Today’s briefing is ready.</p> : (
          <p role="status">Today’s current affairs briefing is pending.<br />Last available briefing: {latest ? shortDate(latest.date) : "none yet"}.</p>
        )}
        {data.stories && <p className="small" role="status">{storiesText(data.stories)}</p>}
        <div className="sync">
          <p className="small muted">
            Last successful import: {sync.lastSuccessAt ? `${istTime(sync.lastSuccessAt)} IST` : "none yet"}<br />
            Last check: {sync.checkedAt ? `${istTime(sync.checkedAt)} IST` : "not checked yet"}
            {sync.status !== "SECURITY_BLOCKED" && sync.checkedAt && <><br />{SYNC_TEXT[sync.status]} {reason}</>}
          </p>
          <button type="button" className="btn" onClick={refresh} disabled={busy}>{busy ? "Checking…" : "Refresh Current Affairs"}</button>
          <p className="small" role="status">{message}</p>
        </div>
        {data.dates.length > 1 && (
          <label className="pick">Briefing to read
            <select value={shown?.date} onChange={(e) => void pick(e.target.value)}>{data.dates.map((d) => <option key={d} value={d}>{shortDate(d)}{d === data.day ? " (today)" : ""}</option>)}</select>
          </label>
        )}
      </section>
      {shown && (listed && !older ? (
        <details className="card">
          <summary>Read the full original briefing</summary>
          <Reader b={shown} today={data.day} />
        </details>
      ) : <Reader b={shown} today={data.day} />)}
    </>
  );
}

function storiesText(s: StoriesRecord): string {
  if (s.outcome === "published") return `${s.found} ${s.found === 1 ? "story" : "stories"} from this briefing ${s.found === 1 ? "is" : "are"} in the list below.`;
  if (s.outcome === "partial") return `${s.found} ${s.found === 1 ? "story" : "stories"} from this briefing ${s.found === 1 ? "is" : "are"} in the list below. ${s.refused} could not be matched (${s.reasons.join("; ")}). The full briefing has everything.`;
  if (s.outcome === "older") return "This briefing covers an older edition than the one below, so the list was not changed.";
  if (s.outcome === "failed") return "The stories could not be added to the list. The next check will try again. The full briefing is below.";
  return "Individual topics could not be matched to their articles, so the list was not changed. The full briefing is below.";
}

function Reader({ b, today }: { b: Briefing; today: string }) {
  return (
    <article className="card stack" aria-label={`Briefing for ${shortDate(b.date)}`}>
      <div className="q-meta">
        <span className="q-source">{b.date === today ? "TODAY’S BRIEFING" : "EARLIER BRIEFING"} / {longDate(b.date)}</span>
      </div>
      <p className="small muted">
        Written by ChatGPT from Vision IAS material. Not checked for accuracy by this website.
        {b.sourcePublicationDate && <> Vision IAS published it on {shortDate(b.sourcePublicationDate)}.</>}
      </p>
      {b.sourceChanged && <p className="notice notice-info">{REASON_TEXT["source-changed"]}</p>}
      <Markdown text={b.briefing} />
      <section aria-label="Sources">
        <h3>Vision IAS sources</h3>
        <ul className="md-list">{b.sourceUrls.map((u) => { const d = linkDate(u); return <li key={u}><span aria-hidden="true">•</span><span><a href={u} target="_blank" rel="noopener noreferrer">{u.replace(/^https:\/\//, "")}</a>{d && <span className="muted"> · {shortDate(d)}</span>}</span></li>; })}</ul>
      </section>
    </article>
  );
}
