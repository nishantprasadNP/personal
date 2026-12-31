import { useRef, useState } from "react";

const ZOOMS = [100, 150, 200];

/** An original page or question scan with zoom. A failed load offers a retry and never counts anything. */
/** `at` is the approximate place of a question on a whole page: column (0 or 1) and height (0 to 1). */
export function ScanImage({ src, alt, at }: { src: string; alt: string; at?: [column: number, height: number] | null }) {
  const [zoom, setZoom] = useState(at ? ZOOMS.length - 1 : 0);
  const view = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  return (
    <div className="scan">
      <div className="scan-tools" role="group" aria-label="Scan size">
        <button type="button" className="btn btn-quiet" onClick={() => setZoom(zoom - 1)} disabled={zoom === 0}>Zoom out</button>
        <span className="small" aria-live="polite">{ZOOMS[zoom]}%</span>
        <button type="button" className="btn btn-quiet" onClick={() => setZoom(zoom + 1)} disabled={zoom === ZOOMS.length - 1}>Zoom in</button>
      </div>
      {state === "loading" && <p className="small muted">Loading the original scan…</p>}
      {state === "failed" ? (
        <div className="notice notice-info" role="alert">
          <p>The scan could not be loaded. Nothing was counted.</p>
          <button type="button" className="btn" onClick={() => { setState("loading"); setAttempt(attempt + 1); }}>Try again</button>
        </div>
      ) : (
        <div className="scan-view" ref={view} tabIndex={0} role="region" aria-label="Original scan, scrollable">
          <img
            src={attempt ? `${src}?retry=${attempt}` : src}
            alt={alt}
            style={{ width: `${ZOOMS[zoom]}%` }}
            onLoad={(e) => {
              setState("ready");
              if (at && view.current) view.current.scrollTo({ left: at[0] ? e.currentTarget.offsetWidth * 0.48 : 0, top: Math.max(0, at[1] * e.currentTarget.offsetHeight - 24) });
            }}
            onError={() => setState("failed")}
          />
        </div>
      )}
    </div>
  );
}
