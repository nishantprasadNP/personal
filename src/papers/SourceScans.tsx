import { useState } from "react";
import type { PapersStatus, ReferenceScan } from "../../shared/paperTypes.ts";
import { getReferences, referenceUrl } from "./api.ts";
import { ScanImage } from "./ScanImage.tsx";

const SOURCE = { geo: "Geography", pages: "Topicwise" } as const;
const yearOf = (r: ReferenceScan) => (r.year === null ? "unknown" : String(r.year));

function describe(r: ReferenceScan): string {
  return [
    r.year ?? "Year unknown", [r.stage, r.paper].filter(Boolean).join(" "),
    r.number && `question ${r.number}`, r.originalPage && `exam paper page ${r.originalPage}`,
    `${SOURCE[r.source]} PDF page ${r.page}`,
  ].filter(Boolean).join(" · ");
}

/** Reading only: original scans from the connected PDFs. Browsing never affects the quiz or progress. */
export function SourceScans({ papers }: { papers: Extract<PapersStatus, { connected: true }> }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<ReferenceScan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState({ source: "", stage: "", year: "" });
  const [at, setAt] = useState(0);

  async function load() {
    setFailed(false);
    try { setAll(await getReferences()); } catch { setFailed(true); }
  }

  const list = (all ?? []).filter((r) =>
    (!filter.source || r.source === filter.source) && (!filter.stage || r.stage === filter.stage) && (!filter.year || yearOf(r) === filter.year));
  const years = [...new Set((all ?? []).map(yearOf))].sort().reverse();
  const scan = list[at];

  const select = (key: keyof typeof filter, label: string, options: [string, string][]) => (
    <label>
      <span className="kicker">{label}</span>
      <select value={filter[key]} onChange={(e) => { setFilter({ ...filter, [key]: e.target.value }); setAt(0); }}>
        <option value="">All</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <details
      className="card scans"
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (e.currentTarget.open && !all) void load();
      }}
    >
      <summary>Browse source scans</summary>
      {open && (
        <div className="scans-body">
          <p className="small muted">
            For reading only. {papers.referenceClips} Geography clips and {papers.referencePages} Topicwise pages, with some overlap.
            These are clips and pages, not a count of questions. Browsing does not change your progress.
          </p>
          {failed && (
            <div className="notice notice-info" role="alert">
              <p>The list of scans could not be loaded.</p>
              <button type="button" className="btn" onClick={() => void load()}>Try again</button>
            </div>
          )}
          {!all && !failed && <p className="small muted">Loading the list…</p>}
          {all && (
            <>
              <div className="scan-filters">
                {select("source", "Source", (["geo", "pages"] as const).filter((s) => all.some((r) => r.source === s)).map((s) => [s, SOURCE[s]]))}
                {select("stage", "Stage", [["Prelims", "Prelims"], ["Mains", "Mains"]])}
                {select("year", "Year", years.map((y) => [y, y === "unknown" ? "Unknown" : y]))}
              </div>
              <div className="scan-nav">
                <button type="button" className="btn btn-quiet" onClick={() => setAt(at - 1)} disabled={at === 0}>Previous scan</button>
                <span className="small" role="status">{list.length ? `Scan ${at + 1} of ${list.length}` : "No scans match these filters."}</span>
                <button type="button" className="btn btn-quiet" onClick={() => setAt(at + 1)} disabled={at >= list.length - 1}>Next scan</button>
              </div>
              {scan && (
                <>
                  <p className="small"><strong>{describe(scan)}</strong></p>
                  <p className="small muted">
                    Approximate topics: {scan.hints.map(([subject, topic]) => (topic ? `${subject} (${topic})` : subject)).join("; ")}
                  </p>
                  <ScanImage key={scan.index} src={referenceUrl(scan.index)} alt={`Original scan: ${describe(scan)}`} />
                </>
              )}
            </>
          )}
        </div>
      )}
    </details>
  );
}
