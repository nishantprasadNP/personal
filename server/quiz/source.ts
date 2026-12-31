import fs from "node:fs";
import path from "node:path";
import type { PaperProblem } from "../../shared/paperTypes.ts";
import type { AnswerResult, Choice } from "../../shared/quizTypes.ts";
import { realCandidateSchema, type Candidate, type ScanItem } from "./schema.ts";

/** Questions shown as original scans, in a stable order: the 78 verified ones first, then other years. */
export interface ScanSource {
  load(): { items: ScanItem[] } | null;
  /** False when the PDF behind an item of today's set is missing or different. */
  has(ref: ScanItem["scan"]): boolean;
  problem(): PaperProblem | null;
  render(ref: ScanItem["scan"]): Promise<Buffer>;
  /** Server only. Call after a valid submission. */
  grade(ref: ScanItem["scan"], choice: Choice): { key: Candidate["key"]; official?: AnswerResult["official"] };
}

/**
 * The candidate interface Phase 3's paper reader must implement.
 * `load` returns every record that passed validation (withdrawn items included, so they can
 * be recognised later); invalid records are only counted, never shown or logged.
 */
export interface CandidateSource {
  load(): { candidates: Candidate[]; skipped: number };
  /** Absolute path of an original paper inside the registered papers folder, or null. */
  resolvePaper(file: string): string | null;
  /** Folder where the learner adds records (a location, never file contents). */
  inputFolder: string;
  scans?: ScanSource;
}

/** Resolve `file` inside `root`, refusing anything that escapes it (including via symlinks). */
export function resolveInside(root: string, file: string): string | null {
  try {
    const realRoot = fs.realpathSync(root);
    const real = fs.realpathSync(path.resolve(realRoot, file));
    if (!real.startsWith(realRoot + path.sep) || !fs.statSync(real).isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

/**
 * Interim source until the paper reader exists: checked JSON records in a private folder
 * outside the repository (`<dataDir>/questions/*.json`, one record or an array per file),
 * with original PDFs in `<dataDir>/papers/`.
 */
export function folderSource(dataDir: string): CandidateSource {
  const questionsDir = path.join(dataDir, "questions");
  const papersDir = path.join(dataDir, "papers");
  return {
    inputFolder: questionsDir,
    load() {
      const candidates: Candidate[] = [];
      let skipped = 0;
      if (!fs.existsSync(questionsDir)) return { candidates, skipped };
      for (const name of fs.readdirSync(questionsDir).filter((n) => n.endsWith(".json")).sort()) {
        let records: unknown[];
        try {
          const parsed: unknown = JSON.parse(fs.readFileSync(path.join(questionsDir, name), "utf8"));
          records = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          skipped += 1;
          continue;
        }
        for (const r of records) {
          const ok = realCandidateSchema.safeParse(r);
          if (ok.success) candidates.push(ok.data);
          else skipped += 1;
        }
      }
      return { candidates, skipped };
    },
    resolvePaper: (file) => resolveInside(papersDir, file),
  };
}
