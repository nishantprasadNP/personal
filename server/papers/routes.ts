import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { bookletSchema, registerSchema } from "../intake/manifest.ts";
import type { PaperLibrary } from "./library.ts";

/** Status, local retry and read-only reference scans. Nothing here touches progress. */
export function papersRouter(papers: PaperLibrary) {
  const r = express.Router();
  r.use(async (_req, _res, next) => { await papers.ready(); next(); });

  r.get("/papers", (_req, res) => { res.json(papers.status()); });

  // A JSON body is required so another website cannot trigger this with a plain form post.
  r.post("/papers/retry", async (req, res) => {
    if (!req.is("application/json")) return void res.status(400).json({ error: "bad-request", message: "Invalid request." });
    await papers.retry();
    res.json(papers.status());
  });

  r.get("/papers/references", (_req, res) => { res.json(papers.references()); });

  r.get("/papers/references/:index", async (req, res) => {
    const index = /^\d{1,6}$/.test(req.params.index) ? Number(req.params.index) : -1;
    let png: Buffer | null;
    try {
      png = await papers.renderReference(index);
    } catch {
      return void res.status(503).json({ error: "scan-failed", message: "Could not read this scan." });
    }
    if (!png) return void res.status(404).json({ error: "no-scan", message: "No such scan." });
    res.type("image/png").send(png);
  });

  const { intake } = papers;
  if (!intake) return r;
  const body = express.json({ limit: "2kb" });
  const view = (_req: Request, res: Response) => { res.json(intake.view()); };

  r.get("/papers/sources", view);
  r.post("/papers/read", body, (req, res) => { z.strictObject({}).parse(req.body); intake.start(); view(req, res); });
  r.post("/papers/read/stop", body, async (req, res) => { z.strictObject({}).parse(req.body); await intake.stop(); view(req, res); });
  r.post("/papers/register", body, (req, res) => {
    const problem = intake.register(registerSchema.parse(req.body));
    if (problem) {
      const message = problem === "file-missing" ? "That PDF was not found in your papers folder." : "The 2025 Prelims paper is already checked. No other booklet is needed.";
      return void res.status(409).json({ error: problem, message });
    }
    view(req, res);
  });
  r.post("/papers/unregister", body, (req, res) => {
    const { id } = z.strictObject({ id: z.string().max(100) }).parse(req.body);
    if (!intake.unregister(id)) return void res.status(404).json({ error: "no-entry", message: "This entry is no longer in the list." });
    view(req, res);
  });
  r.post("/papers/booklet", body, (req, res) => {
    const { year, series } = bookletSchema.parse(req.body);
    intake.chooseBooklet(year, series);
    view(req, res);
  });
  // One page of a listed paper, for checking a problem. Ids and pages are matched against the list.
  r.get("/papers/page", async (req, res) => {
    const { id, page } = z.object({ id: z.string().max(100), page: z.string().regex(/^\d{1,4}$/) }).parse(req.query);
    let png: Buffer | null;
    try { png = await intake.renderPage(id, Number(page)); } catch { return void res.status(503).json({ error: "scan-failed", message: "Could not read this page." }); }
    if (!png) return void res.status(404).json({ error: "no-scan", message: "No such page." });
    res.type("image/png").send(png);
  });

  r.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof z.ZodError || (err as { type?: string })?.type === "entity.parse.failed") return void res.status(400).json({ error: "bad-request", message: "Please check the details and try again." });
    next(err);
  });
  return r;
}
