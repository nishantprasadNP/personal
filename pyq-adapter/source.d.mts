// Types for the parts of source.mjs used by the app server. Node only.
import type { Part, PdfDocument } from "./pdf.mjs";

export interface PaperMeta {
  year: number; stage: "Prelims"; paper: "GS I"; series: "A"; number: number;
  subject: string; source: "geo" | "pages"; page: number; originalPage?: number;
}
export interface PaperReference {
  index: number; source: "geo" | "pages"; page: number; stage: "Prelims" | "Mains"; year: number | null;
  paper?: string; originalPage?: number; number?: number | null; hints: [subject: string, topic: string | null][];
}
export interface PaperGrade {
  correct: boolean; answer: "A" | "B" | "C" | "D"; topic: string; focus: string; key: string; keyPage: number; number: number;
}
export interface PaperBankStatus {
  geography: boolean; topicwise: boolean; ignored: number; graded: number;
  referenceClips: number; referencePages: number; coverage: Record<string, number>; poolVersion: string;
}
export interface GeographyQuestion {
  clip: number; year: number; stage: "Prelims" | "Mains"; paper: string; number: number; topic: string | null; parts: Part[];
}
export interface PaperBank {
  readonly status: Readonly<PaperBankStatus>;
  plan(totalShown: number): number[];
  describe(index: number): PaperMeta;
  render(index: number): Promise<Buffer>;
  grade(index: number, choice: string): PaperGrade;
  references(): PaperReference[];
  renderReference(index: number): Promise<Buffer>;
  geographyQuestions?(): GeographyQuestion[];
  document(source: "geo" | "pages"): Promise<PdfDocument> | null;
  renderParts(source: "geo" | "pages", parts: Part[], scale?: number): Promise<Buffer>;
  close(): Promise<void>;
}
export function identify(folder?: string): Promise<{ found: { geo?: string; pages?: string }; ignored: number }>;
export function openPapers(folder?: string): Promise<PaperBank>;
