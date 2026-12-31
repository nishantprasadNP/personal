import type { Choice, Verdict } from "./quizTypes.ts";

/** The complete past-paper bank. Lists never carry an answer; only a checked answer does. */
export type BankStatus = "scored" | "dropped" | "provisional" | "reading";
export interface BankPaper { id: string; year: number; stage: "Prelims" | "Mains"; paper: string; series: string | null; questions: number; source: string }
export interface BankQuestion { number: number; status: BankStatus; pages: number[]; at: [column: number, height: number] | null }

/** Study notes that came with the bank. Written by ChatGPT, not by UPSC, and not reviewed by an expert. */
export interface StudyNote { why: string; options: Record<Choice, string>; refs: string[]; keyUrl: string; keyHost: string }
export interface BankCheck { selected: Choice; verdict: Verdict; correctChoice: Choice | null; study: StudyNote | null }
