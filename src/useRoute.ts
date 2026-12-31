import { useEffect, useState } from "react";
import { DEFAULT_TAB, hrefFor, tabFromHash, type TabId } from "./routes.ts";

/** Hash routing. An empty or unknown hash opens My Progress (replaced, so Back works). */
export function useRoute(): TabId {
  const read = () => tabFromHash(window.location.hash);
  const [tab, setTab] = useState<TabId>(() => read() ?? DEFAULT_TAB);

  useEffect(() => {
    if (!read()) history.replaceState(null, "", hrefFor(DEFAULT_TAB));
    const onHash = () => {
      const next = read();
      if (next) setTab(next);
      else history.replaceState(null, "", hrefFor(DEFAULT_TAB)), setTab(DEFAULT_TAB);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return tab;
}
