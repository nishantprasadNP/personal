import type { AnswerResult, Choice, ProgressTotals, QuizState, RevealedItem } from "../../shared/quizTypes.ts";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body: Record<string, unknown>) {
    super(message);
  }
}

export async function call<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error", data.message ?? "Something went wrong.", data);
  return data as T;
}

export const getQuiz = () => call<QuizState>("/api/quiz");
export const revealSlot = (day: string, slot: number) => call<RevealedItem>("/api/quiz/reveal", { day, slot });
export const submitAnswer = (day: string, slot: number, choice: Choice) =>
  call<AnswerResult>("/api/quiz/answer", { day, slot, choice });
export const getProgress = () => call<ProgressTotals>("/api/progress");
export const scanUrl = (day: string, slot: number) => `/api/quiz/scan/${day}/${slot}`;
export const paperUrl = (slot: number, page: number) => `/api/quiz/paper/${slot}#page=${page}`;
