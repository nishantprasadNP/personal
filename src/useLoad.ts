import { useCallback, useEffect, useState } from "react";
import { ApiError, call } from "./quiz/api.ts";

/** Load private data for a tab. `missing` means this version of the app does not have the feature. */
export function useLoad<T>(url: string, day: string) {
  const [data, setData] = useState<T | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState("");
  const load = useCallback(() => call<T>(url).then(
    (d) => { setData(d); setFailed(false); },
    (e) => { if (e instanceof ApiError && e.status === 404) setMissing(true); else { setFailed(true); setReason(e instanceof ApiError ? e.message : "The site could not be reached."); } },
  ), [url]);
  useEffect(() => { setData(null); void load(); }, [load, day]);
  return { data, setData, missing, failed, reason, load };
}
