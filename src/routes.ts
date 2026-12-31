import { PLAN_MINUTES } from "../shared/calendar.ts";

export type TabId = "current-affairs" | "book-notes" | "question-papers" | "progress";

export interface Tab {
  id: TabId;
  label: string; // full name, always the accessible name
  short: string; // compact mobile label
  minutes: number;
}

/** Exactly four tabs, in daily order. Routes are hash URLs: #/<id>. */
export const TABS: readonly Tab[] = [
  { id: "current-affairs", label: "Current Affairs", short: "News", minutes: PLAN_MINUTES[0] },
  { id: "book-notes", label: "Daily Book Notes", short: "Books", minutes: PLAN_MINUTES[1] },
  { id: "question-papers", label: "Question Paper Notes", short: "PYQs", minutes: PLAN_MINUTES[2] },
  { id: "progress", label: "My Progress", short: "Progress", minutes: PLAN_MINUTES[3] },
];

export const DEFAULT_TAB: TabId = "progress";
export const hrefFor = (id: TabId) => `#/${id}`;

export function tabFromHash(hash: string): TabId | null {
  const id = hash.replace(/^#\/?/, "");
  return TABS.some((t) => t.id === id) ? (id as TabId) : null;
}
