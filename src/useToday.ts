import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { dayInZone, type TodayResponse } from "../shared/calendar.ts";

// Light shape check of the server answer. The server is the only source of "today".
const todaySchema = z.object({
  day: z.string(),
  mode: z.string(),
  prelimsDays: z.number().int().nonnegative(),
  mainsDays: z.number().int().nonnegative(),
  revisionStarts: z.array(z.string()).length(2),
  minutes: z.array(z.number()).length(4),
  prelims: z.object({ date: z.string(), state: z.string() }),
  mains: z.object({ date: z.string(), state: z.string() }),
  calendar: z.object({}).loose(),
}).loose();

export interface TodayState {
  today: TodayResponse | null;
  error: boolean;
  reload: () => void;
}

const REFRESH_MS = 60_000; // regular check with the server

// This browser's own date, compared only with itself to notice midnight or waking up. The server decides the day.
const localIstDay = () => dayInZone(new Date(), "Asia/Kolkata");

export function useToday(): TodayState {
  const [today, setToday] = useState<TodayResponse | null>(null);
  const [error, setError] = useState(false);
  const loadedOn = useRef(localIstDay());

  const reload = useCallback(async () => {
    const localDay = localIstDay();
    if (localDay !== loadedOn.current) {
      loadedOn.current = localDay;
      setToday(null); // remove yesterday's questions and answers from the page before anything else
    }
    try {
      const res = await fetch("/api/today", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = todaySchema.parse(await res.json()) as unknown as TodayResponse;
      setToday((prev) => (prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void reload();
    const onVisible = () => document.visibilityState === "visible" && void reload();
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    window.addEventListener("pageshow", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onFocus, REFRESH_MS);
    const midnight = window.setInterval(() => localIstDay() !== loadedOn.current && onFocus(), 1000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      window.removeEventListener("pageshow", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      window.clearInterval(midnight);
    };
  }, [reload]);

  return { today, error, reload };
}
