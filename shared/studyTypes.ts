import type { Subject } from "./calendarSchema.ts";

export interface StudyState { day: string; activeDays: number; totalSeconds: number; todaySeconds: number; running: boolean }

export interface QuestionRef { year: number; series: string; number: number }
export interface BookInfo { ref: string; title: string; edition: string; subject: Subject; pages: number; unread: number }
export interface Citation { book: string; title: string; edition: string; page: number; label: string | null }
export interface CitedLine { text: string; cite: Citation }
export type NoteStatus = "waiting" | "working" | "ready" | "insufficient" | "unavailable";
export interface NoteTopic {
  key: string; subject: Subject; topic: string; questions: QuestionRef[]; status: NoteStatus;
  core: CitedLine[]; context: CitedLine[]; mains: CitedLine | null;
  related: { year: number; paper: string; number: number; refIndex: number | null } | null;
}
export interface NotesState { day: string; books: BookInfo[]; topics: NoteTopic[] }
export interface BookHit { cite: Citation; snippet: string }

/** `asks` is present only for a supplied question-and-answer script: one question for each fact, in the same order. */
export interface NewsItem {
  url: string; subject: NewsSubject; title: string; facts: string[]; asks?: { factId: string; text: string }[];
  /** Missing means a main article. A brief is one named section of a page that several short items share. */
  kind?: "main" | "brief"; sectionKey?: string;
  /** Set when the story came from the owner's daily briefing. */
  from?: "sheet";
}
/** Other is only a heading on the news list. It is not one of the five study subjects. */
export type NewsSubject = Subject | "Other";
export interface NewsLine { text: string; factIds: string[] }
export interface NewsTurn extends NewsLine { speaker: "Asha" | "Kabir" }
export interface NewsBrief { headline: string; turns: NewsTurn[]; prelims: NewsLine | null; mains: NewsLine | null }
export type NewsState =
  | { edition: null }
  | { edition: { publishedOn: string; isToday: boolean; updatedAt: string; items: NewsItem[]; status: NoteStatus; brief: NewsBrief | null;
    /** Supplied stories that could not be added at the last import of this edition. */
    missing: number } };
/** What the last import did with its stories. Counts, dates and fixed reasons only. */
export interface StoriesRecord { day: string; edition: string | null; outcome: "published" | "partial" | "unmatched" | "older" | "failed"; found: number; refused: number; reasons: string[] }
