import type { StudyNote } from "./bankTypes.ts";
import type { PaperProblem } from "./paperTypes.ts";

/** Shapes shared by the quiz API and the browser. Nothing here ever carries an answer key before submit. */
export const SET_SIZE = 10;
export const CHOICES = ["A", "B", "C", "D"] as const;
export type Choice = (typeof CHOICES)[number];

/** correct/incorrect are scored; pending (no official key yet) and withdrawn (dropped by UPSC) are not. */
export type Verdict = "correct" | "incorrect" | "pending" | "withdrawn";

export interface SourceRef {
  year: number;
  paper: "PRE_GS1";
  series: string;
  number: number;
  pdfPage: number;
  originalPage?: number; // page in the original exam PDF, for scanned items
  compilation?: "Geography" | "Topicwise" | "Registered"; // which supplied PDF the scan comes from
}

export interface DaySummary {
  shown: number;
  attempted: number;
  scored: number;
  correct: number;
  pending: number;
  withdrawn: number;
}

/** Cumulative totals that survive midnight. */
export type ProgressTotals = Pick<DaySummary, "shown" | "attempted" | "scored" | "correct">;

interface Base { day: string; size: number; hosted?: true }
interface NoSet extends Base { skipped: number; inputFolder: string; problem?: PaperProblem | null }

export type QuizState =
  | (NoSet & { status: "empty"; available: 0 })
  | (NoSet & { status: "shortfall"; available: number })
  /** Today was started with PDFs that are now missing or different. Nothing is remapped or lost. */
  | (Base & { status: "source-changed"; inputFolder: string })
  | (Base & { status: "ready"; shown: 0; summary: DaySummary })
  | (Base & { status: "revealed"; slot: number; shown: number; summary: DaySummary })
  | (Base & { status: "answered"; slot: number; selected: Choice; verdict: Verdict; shown: number; summary: DaySummary });

export interface AnswerResult {
  slot: number;
  selected: Choice;
  verdict: Verdict;
  correctChoice: Choice | null; // only for a verified official key
  explanation: string | null; // book-backed explanation arrives in Phase 4
  official?: { topic: string; focus?: string; keyUrl?: string; keyPage?: number }; // revision cue, not an explanation
  study?: StudyNote; // from the question bank, only beside the final answer it was written for
}

export interface RevealedItem {
  day: string;
  slot: number;
  size: number;
  source: SourceRef;
  subjects: string[];
  stem: string | null; // null when the original scan is shown instead
  table: string[][] | null;
  options: Record<Choice, string> | null;
  paperAvailable: boolean;
  attempt: AnswerResult | null; // present only once this slot was answered
}
