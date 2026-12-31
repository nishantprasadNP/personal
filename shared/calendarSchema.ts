import { z } from "zod";

export const SUBJECTS = ["Geography", "Polity", "Economics", "History", "Environment"] as const;
export type Subject = (typeof SUBJECTS)[number];

const isRealDay = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};

export const daySchema = z.string().refine(isRealDay, "Expected a real date as YYYY-MM-DD");

const sourceSchema = z.object({ label: z.string().min(1), url: z.url() });

export const examCalendarSchema = z
  .object({
    zone: z.literal("Asia/Kolkata"),
    cycle: z.number().int(),
    checkedOn: daySchema,
    notice: daySchema,
    applyBy: daySchema,
    prelims: daySchema,
    mains: daySchema,
    syllabusEdition: z.number().int(),
    provisional: z.boolean(),
    subjects: z.array(z.enum(SUBJECTS)).length(5),
    sources: z.object({ dates: sourceSchema, syllabus: sourceSchema }),
  })
  .refine((c) => c.notice < c.applyBy && c.applyBy < c.prelims && c.prelims < c.mains, {
    message: "Dates must be in order: notice < applyBy < prelims < mains",
  });

export type ExamCalendar = z.infer<typeof examCalendarSchema>;

export function parseExamCalendar(input: unknown): ExamCalendar {
  return examCalendarSchema.parse(input);
}
