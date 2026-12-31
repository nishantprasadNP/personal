import { z } from "zod";
import { daySchema, SUBJECTS, type Subject } from "../../shared/calendarSchema.ts";
import { CHOICES, SET_SIZE, type SourceRef } from "../../shared/quizTypes.ts";

const text = z.string().trim().min(1);

/** Request bodies, shared by the local server and the Worker. */
export const slotBody = z.strictObject({ day: daySchema, slot: z.number().int().min(1).max(SET_SIZE) });
export const answerBody = slotBody.extend({ choice: z.enum(CHOICES) });

/**
 * Structural shape of one Prelims MCQ record. Test doubles are checked only against this.
 * Real records must also pass `realCandidateSchema` below.
 */
export const candidateSchema = z.strictObject({
  source: z.strictObject({
    year: z.number().int(),
    paper: z.literal("PRE_GS1"),
    series: z.enum(["A", "B", "C", "D"]),
    number: z.number().int().min(1).max(100),
    pdfPage: z.number().int().min(1),
    file: z.string().min(1).optional(), // original paper PDF, relative to the papers folder
  }),
  subjects: z.array(z.enum(SUBJECTS)).min(1),
  stem: text, // verbatim; statement order and line breaks are kept as written
  table: z.array(z.array(z.string())).optional(),
  requiresFigure: z.boolean().optional(),
  options: z.strictObject({ A: text, B: text, C: text, D: text }), // an option E is rejected
  key: z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("verified"), choice: z.enum(CHOICES) }),
    z.strictObject({ state: z.literal("pending") }),
    z.strictObject({ state: z.literal("withdrawn") }),
  ]),
  sourcePageAvailable: z.boolean(),
});

export type Candidate = z.infer<typeof candidateSchema>;

const PLACEHOLDER = /^(TEST|SLOT)/;
function hasPlaceholder(value: unknown): boolean {
  if (typeof value === "string") return PLACEHOLDER.test(value);
  if (Array.isArray(value)) return value.some(hasPlaceholder);
  if (value && typeof value === "object") return Object.values(value).some(hasPlaceholder);
  return false;
}

/** Production gate: real UPSC Prelims GS I papers 2017–2026 only, no test tokens. */
export const realCandidateSchema = candidateSchema
  .refine((c) => c.source.year >= 2017 && c.source.year <= 2026, "Source year must be 2017–2026")
  .refine((c) => c.sourcePageAvailable, "The original source page must be available")
  .refine((c) => !c.requiresFigure, "Items that need a diagram are held back until diagrams can be shown")
  .refine((c) => !hasPlaceholder(c), "Test-only strings are not allowed in real data")
  .refine((c) => !c.source.file || !/(^|[\\/])\.\.([\\/]|$)/.test(c.source.file), "Paper file must stay inside the papers folder");

/** A question shown as an original scan. Only its position is kept: no text, image or answer. */
export interface ScanItem {
  scan: { index: number; version: string };
  source: SourceRef;
  subjects: Subject[];
}
export type QuizItem = Candidate | ScanItem;

export const itemId = (c: { source: SourceRef }) => `${c.source.year}-${c.source.paper}-${c.source.series}-${c.source.number}`;
