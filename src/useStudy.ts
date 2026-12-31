import { useCallback, useEffect, useRef, useState } from "react";
import type { StudyState } from "../shared/studyTypes.ts";
import { ApiError, call } from "./quiz/api.ts";

const REPORT_MS = 60_000;
export interface Study {
  /** null while loading. `available` is false in the older laptop version, which has no timer. */
  data: StudyState | null;
  available: boolean;
  running: boolean;
  todaySeconds: number;
  notice: string | null;
  start: () => void;
  pause: () => void;
}

/** One deliberate study timer for the whole app. The server measures the time; this page only reports that it is open and visible. */
export function useStudy(day: string | undefined): Study {
  const session = useRef(crypto.randomUUID());
  const [data, setData] = useState<StudyState | null>(null);
  const [available, setAvailable] = useState(true);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [extra, setExtra] = useState(0); // seconds since the last report, for display only
  const since = useRef(0);
  const on = useRef(false);
  const set = (next: boolean) => { on.current = next; setRunning(next); };

  const accept = useCallback((s: StudyState & { mine?: boolean }) => {
    setData(s);
    since.current = Date.now();
    setExtra(0);
    if (on.current && s.mine === false) { set(false); setNotice("The timer stopped here because it was started somewhere else, a new day began, or the device was asleep."); }
  }, []);

  useEffect(() => {
    if (!day) return;
    let live = true;
    if (on.current) set(false); // a new day starts with a stopped timer
    call<StudyState>("/api/study").then((s) => { if (live) accept(s); }, (e) => { if (live && e instanceof ApiError && e.status === 404) setAvailable(false); });
    return () => { live = false; };
  }, [day, accept]);

  const report = useCallback((action: "beat" | "stop") => {
    fetch("/api/study", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, session: session.current }) })
      .then(async (r) => { if (!r.ok) throw new Error(); accept({ ...(await r.json()), ...(action === "stop" ? { mine: undefined } : {}) }); })
      .catch(() => { set(false); setNotice("The last minute could not be saved. Check your connection, then resume."); });
  }, [accept]);

  useEffect(() => {
    if (!running) return;
    const beat = window.setInterval(() => report("beat"), REPORT_MS);
    const tick = window.setInterval(() => setExtra(Math.min(REPORT_MS / 1000, Math.floor((Date.now() - since.current) / 1000))), 1000);
    const leave = () => {
      if (!on.current) return;
      set(false);
      setNotice("Paused because this page was hidden.");
      report("stop");
    };
    const hidden = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    return () => {
      window.clearInterval(beat);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
    };
  }, [running, report]);

  const start = useCallback(() => {
    setNotice(null);
    call<StudyState & { mine: boolean }>("/api/study", { action: "start", session: session.current })
      .then((s) => { accept(s); set(true); }, () => setNotice("The timer could not start. Please try again."));
  }, [accept]);
  const pause = useCallback(() => { set(false); report("stop"); }, [report]);

  return { data, available, running, todaySeconds: (data?.todaySeconds ?? 0) + (running ? extra : 0), notice, start, pause };
}
