/** Safe facts about the connected PYQ PDFs. No file names, paths, answers or question text. */
export type PaperProblem = "folder-missing" | "no-match" | "unreadable" | "not-imported";

export type PapersStatus =
  | { connected: false; problem: PaperProblem; inputFolder: string; hosted?: true }
  | {
      connected: true;
      /** Set by the private Cloudflare copy, where papers are changed with the import tool. */
      hosted?: true;
      inputFolder: string;
      geography: boolean;
      topicwise: boolean;
      ignored: number;
      graded: number;
      referenceClips: number;
      referencePages: number;
      coverage: Record<string, number>;
      /** Questions the quiz can use now, and the years whose answers are officially scored. */
      scored: number;
      unscored: number;
      scoredYears: number[];
    };

/** One scan for reading only. `year` is null when the clip has no reliable printed year. */
export interface ReferenceScan {
  index: number;
  source: "geo" | "pages";
  page: number;
  stage: "Prelims" | "Mains";
  year: number | null;
  paper?: string;
  originalPage?: number;
  number?: number | null;
  hints: [subject: string, topic: string | null][];
}

/** Why something was held back for a local check. Never includes paper text. */
export type IssueType =
  | "blank-page" | "number-missing" | "end-unclear" | "options-broken" | "topic-unclear" | "duplicate"
  | "cover-conflict" | "cover-unclear" | "not-readable" | "series-conflict" | "key-conflict";

export type RowStatus =
  | "verified" | "not-read" | "reading" | "booklet-needed" | "booklet-conflict" | "key-needed" | "key-problem" | "ready" | "key-provisional"
  | "for-notes" | "not-usable" | "replaced";

export interface PaperIssue { type: IssueType; number: number | null; page: number | null }

/** One paper in the source panel. Counts and page numbers only. */
export interface PaperRow {
  id: string;
  year: number;
  stage: "Prelims" | "Mains";
  paper: string;
  origin: "Topicwise" | "Registered";
  series: string | null;
  /** Where the booklet letter came from. */
  seriesFrom: "page codes" | "you" | "verified" | "bank" | null;
  status: RowStatus;
  pages: number;
  questions: number;
  scored: number;
  issues: PaperIssue[];
}
export interface KeyRow { id: string; year: number; series: string; answers: number; withdrawn: number; problem: IssueType | null; read: boolean }
export interface SourcesView {
  rows: PaperRow[];
  keys: KeyRow[];
  /** PDFs in the private folder that can be registered (names relative to it). */
  files: string[];
  job: { running: boolean; done: number; total: number; failed: boolean };
}
