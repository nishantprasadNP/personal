import express from "express";
import fs from "node:fs";
import path from "node:path";
import { computeToday } from "../shared/calendar.ts";
import type { ExamCalendar } from "../shared/calendarSchema.ts";
import type { Clock } from "../shared/clock.ts";
import type { Db } from "./db.ts";
import type { PaperLibrary } from "./papers/library.ts";
import { papersRouter } from "./papers/routes.ts";
import { quizRouter } from "./quiz/routes.ts";
import { createQuizService } from "./quiz/service.ts";
import type { CandidateSource } from "./quiz/source.ts";

export interface AppOptions {
  clock: Clock;
  calendar: ExamCalendar;
  db: Db;
  /** Where eligible Prelims questions come from (folder records now, the paper reader in Phase 3). */
  source: CandidateSource;
  /** The local PYQ PDFs. When connected, their scans supply the daily set. */
  papers?: PaperLibrary;
  /** Built browser files (dist/). Omit in development, where Vite serves the UI. */
  staticDir?: string;
}

export function createApp({ clock, calendar, staticDir, db, source, papers }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");

  // Loopback names only, so another website cannot reach the private scans through its own domain.
  app.use((req, res, next) => {
    if (req.hostname === "127.0.0.1" || req.hostname === "localhost") return next();
    res.status(403).json({ error: "forbidden" });
  });

  app.use("/api", (_req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" });
    next();
  });

  // Query parameters are ignored on purpose: the client cannot change the date.
  app.get("/api/today", (_req, res) => {
    res.json(computeToday(calendar, clock()));
  });

  const quizSource = papers ? { ...source, inputFolder: papers.inputFolder, scans: papers.scans, load: () => source.load() } : source;
  const quiz = createQuizService({ db, source: quizSource, clock, zone: calendar.zone });
  app.locals.expireDay = quiz.expire; // server/index.ts calls this at midnight IST

  if (papers) app.use("/api", papersRouter(papers)); // also waits for the first file check
  app.use("/api", quizRouter(quiz));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  if (staticDir && fs.existsSync(path.join(staticDir, "index.html"))) {
    app.use(express.static(staticDir, { index: "index.html" }));
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  return app;
}
