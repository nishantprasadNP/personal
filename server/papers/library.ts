import os from "node:os";
import path from "node:path";
import { openPapers, type PaperBank } from "../../pyq-adapter/source.mjs";
import type { PaperProblem, PapersStatus, ReferenceScan } from "../../shared/paperTypes.ts";
import type { Subject } from "../../shared/calendarSchema.ts";
import type { ScanItem } from "../quiz/schema.ts";
import { createIntake, type IntakeOptions } from "../intake/intake.ts";
import type { ScanSource } from "../quiz/source.ts";

export interface LibraryOptions {
  /** Private folder with the original PDFs. Server setting only, never from a request. */
  folder: string;
  open?: (folder: string) => Promise<PaperBank>;
  /** Private folder for papers.json and the reading index. Without it only the verified questions are used. */
  dataDir?: string;
  ocr?: IntakeOptions["ocr"];
}
export type PaperLibrary = ReturnType<typeof createPaperLibrary>;

/** Show a home folder as "~" so the UI never receives a full private path. */
function folderLabel(folder: string): string {
  const rel = path.relative(os.homedir(), folder);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? `~/${rel.split(path.sep).join("/")}` : "the folder set in PYQ_DIR";
}

function problemOf(e: unknown): PaperProblem {
  const code = (e as NodeJS.ErrnoException)?.code;
  if (code === "ENOENT" || code === "ENOTDIR") return "folder-missing";
  return code ? "unreadable" : "no-match";
}

/** Holds one open PYQ bank. Files are checked when opened and on retry, never per request. */
export function createPaperLibrary({ folder, open = openPapers, dataDir, ocr }: LibraryOptions) {
  const inputFolder = folderLabel(folder);
  let bank: PaperBank | null = null;
  let problem: PaperProblem = "no-match";
  let opening: Promise<void> | null = null;
  let closed = false;

  function retry(): Promise<void> {
    opening ??= (async () => {
      const old = bank;
      try {
        const next = await open(folder);
        if (closed) return void (await next.close());
        bank = next;
      } catch (e) {
        bank = null;
        problem = problemOf(e);
      }
      if (old && old !== bank) { await intake?.stop(); await old.close(); }
    })().finally(() => { opening = null; });
    return opening;
  }

  const first = retry();
  const intake = dataDir ? createIntake({ folder, dataDir, bank: () => bank, ocr }) : null;
  const isBank = (ref: ScanItem["scan"]) => bank !== null && ref.version === bank.status.poolVersion && ref.index < bank.status.graded;

  /** The questions verified by hand in the adapter, in the adapter's order. */
  function verifiedItems(): ScanItem[] {
    if (!bank) return [];
    const b = bank;
    const version = b.status.poolVersion;
    return Array.from({ length: b.status.graded }, (_, index): ScanItem => {
      const m = b.describe(index);
      return {
        scan: { index, version },
        source: {
          year: m.year, paper: "PRE_GS1", series: m.series, number: m.number, pdfPage: m.page,
          originalPage: m.originalPage, compilation: m.source === "geo" ? "Geography" : "Topicwise",
        },
        subjects: [m.subject as Subject],
      };
    });
  }

  const scans: ScanSource = {
    problem: () => (bank ? null : problem),
    load() {
      // Verified questions stay first and in place, so adding papers never moves them.
      const items = [...verifiedItems(), ...(intake?.items() ?? [])];
      return items.length ? { items } : null;
    },
    has: (ref) => isBank(ref) || Boolean(intake?.has(ref)),
    async render(ref) {
      if (isBank(ref)) return bank!.render(ref.index);
      if (!intake) throw new Error("PYQ papers are not connected");
      return intake.render(ref);
    },
    grade(ref, choice) {
      if (isBank(ref)) {
        const g = bank!.grade(ref.index, choice);
        return { key: { state: "verified", choice: g.answer }, official: { topic: g.topic, focus: g.focus, keyUrl: g.key, keyPage: g.keyPage } };
      }
      const found = intake?.key(ref) ?? { key: { state: "pending" as const }, topic: null };
      return { key: found.key, ...(found.topic ? { official: { topic: found.topic } } : {}) };
    },
  };

  return {
    scans,
    intake,
    inputFolder,
    ready: () => first,
    retry,
    status(): PapersStatus {
      if (!bank) return { connected: false, problem, inputFolder };
      const { poolVersion: _version, ...counts } = bank.status;
      const extra = intake?.view().rows.filter((r) => r.stage === "Prelims" && r.status !== "verified" && r.status !== "replaced") ?? [];
      const scoredYears = [...(counts.graded ? [2025] : []), ...extra.filter((r) => r.scored).map((r) => r.year)].sort();
      const total = scans.load()?.items.length ?? 0;
      const scored = counts.graded + extra.reduce((n, r) => n + r.scored, 0);
      return { connected: true, inputFolder, ...counts, scored, unscored: total - scored, scoredYears };
    },
    references: (): ReferenceScan[] => bank?.references() ?? [],
    /** null when there is no such scan. */
    async renderReference(index: number): Promise<Buffer | null> {
      const b = bank;
      if (!b || !Number.isSafeInteger(index) || index < 0 || index >= b.status.referenceClips + b.status.referencePages) return null;
      const r = b.references()[index];
      // Pages scanned sideways are turned once the reader has found the right direction.
      if (intake && r.source === "pages" && r.year && r.paper && intake.turnOf(r.page)) return intake.renderPage(`topicwise/${r.year}/${r.stage}/${r.paper}`, r.page);
      return b.renderReference(index);
    },
    async close() {
      closed = true;
      await opening;
      await intake?.close();
      await bank?.close();
      bank = null;
    },
  };
}
