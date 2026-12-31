import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { answerBody, slotBody } from "./schema.ts";
import { QuizError, type QuizService } from "./service.ts";


export function quizRouter(quiz: QuizService) {
  const r = express.Router();
  r.use(express.json({ limit: "2kb" }));

  r.get("/quiz", (_req, res) => {
    res.json(quiz.getState());
  });

  r.post("/quiz/reveal", async (req, res) => {
    const { day, slot } = slotBody.parse(req.body);
    res.json(await quiz.open(day, slot));
  });

  // Original scan of an opened question. Loading it again never counts anything.
  r.get("/quiz/scan/:day/:slot", async (req, res) => {
    const { day, slot } = slotBody.parse({ day: req.params.day, slot: Number(req.params.slot) });
    res.type("image/png").send(await quiz.scan(day, slot));
  });

  r.get("/progress", (_req, res) => {
    res.json(quiz.progress());
  });

  r.post("/quiz/answer", (req, res) => {
    const { day, slot, choice } = answerBody.parse(req.body);
    res.json(quiz.answer(day, slot, choice));
  });

  // Original paper PDF for a revealed question. Files outside the papers folder are refused.
  r.get("/quiz/paper/:slot", (req, res) => {
    const slot = Number(req.params.slot);
    const file = Number.isInteger(slot) ? quiz.paperPath(slot) : null;
    if (!file) return void res.status(404).json({ error: "no-paper", message: "Original paper file not connected." });
    res.type("application/pdf").sendFile(file);
  });

  r.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof QuizError) return void res.status(err.status).json({ error: err.code, message: err.message, ...err.extra });
    if (err instanceof z.ZodError || (err as { type?: string })?.type === "entity.parse.failed") {
      return void res.status(400).json({ error: "bad-request", message: "Invalid request." });
    }
    next(err);
  });
  return r;
}
