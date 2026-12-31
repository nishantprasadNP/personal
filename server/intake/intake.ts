import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDocument, renderParts, type Box, type Part, type PdfDocument, type PdfJob, type Turn } from "../../pyq-adapter/pdf.mjs";
import type { PaperBank } from "../../pyq-adapter/source.mjs";
import type { Subject } from "../../shared/calendarSchema.ts";
import type { IssueType, KeyRow, PaperIssue, PaperRow, RowStatus, SourcesView } from "../../shared/paperTypes.ts";
import type { ScanItem } from "../quiz/schema.ts";
import { resolveInside } from "../quiz/source.ts";
import { agreedKey, readCover, readKey, type KeyEntry } from "./keys.ts";
import { createManifestStore, listPdfs, writePrivate, type KeyFile, type Manifest, type PaperEntry } from "./manifest.ts";
import { improve, parsePaper, seriesFromCodes, toColumns, type PageWords, type ParsedQuestion } from "./parse.ts";
import { tagTopic } from "./topics.ts";
import { createOcr, pageReader, turnBox, type Lang, type Ocr, type ReadOptions, type Word } from "./words.ts";

/** Raise this when reading rules change, so papers are read again. */
const RULES = 1;
const SCAN_BOX: Box = [15, 91, 580, 813]; // the scan inside each Topicwise page, below its printed heading
const TOPICWISE_VERIFIED = "2025/Prelims/GS I"; // already checked by hand in the adapter
const MAX_PAGES = 120;

interface IndexedQuestion { number: number; parts: Part[]; subjects: Subject[]; topic: string; marks: number | null }
/** `clip` is set when the question comes from the Geography PDF: its parts are pages of that PDF. */
type UsableQuestion = IndexedQuestion & { clip?: number };
interface UnitRecord { source: string; rules: number; series: string | null; turns: Record<number, Turn>; questions: IndexedQuestion[]; issues: PaperIssue[]; usable: boolean }
interface KeyRecord { source: string; rules: number; answers: Record<number, KeyEntry>; problem: IssueType | null }
interface IndexFile { units: Record<string, UnitRecord>; keys: Record<string, KeyRecord> }

interface Unit {
  id: string; year: number; stage: "Prelims" | "Mains"; paper: string; origin: "Topicwise" | "Registered";
  pages: number[]; hints: Map<number, Set<string>>; entry?: PaperEntry; source: string;
}

export interface MainsReference { unit: string; year: number; paper: string; number: number; subjects: Subject[]; topic: string; marks: number | null; parts: Part[]; clip?: number }

export interface IntakeOptions {
  /** Approved private folder with the PDFs. */
  folder: string;
  dataDir: string;
  bank: () => PaperBank | null;
  ocr?: () => Ocr;
  workers?: number;
}
export type Intake = ReturnType<typeof createIntake>;

const PAPER_LABEL: Record<string, string> = { PRE_GS1: "GS I", MAINS_GS1: "GS I", MAINS_GS2: "GS II", MAINS_GS3: "GS III" };
const keyId = (k: { year: number; series: string }) => `key/${k.year}/${k.series}`;

/**
 * Reads the papers on this laptop and keeps a small private index: question numbers, page regions,
 * subjects and page problems. Question text and page images are used in memory and then dropped.
 */
export function createIntake({ folder, dataDir, bank, ocr: makeOcr = createOcr, workers = Math.min(4, Math.max(1, Math.floor(os.availableParallelism() / 2))) }: IntakeOptions) {
  const manifests = createManifestStore(dataDir);
  const indexPath = path.join(dataDir, "source-index.json");
  let manifest: Manifest = manifests.load();
  let index: IndexFile = { units: {}, keys: {} };
  try { index = JSON.parse(fs.readFileSync(indexPath, "utf8")) as IndexFile; } catch { /* first run, or read again */ }
  const job = { running: false, done: 0, total: 0, failed: false };
  let stopRequested = false;
  let work: Promise<void> | null = null;
  const docs = new Map<string, { job: PdfJob; stamp: string }>();

  // ---------- files ----------

  const stamp = (file: string): string | null => {
    const full = resolveInside(folder, file);
    if (!full) return null;
    const s = fs.statSync(full);
    return createHash("sha256").update(`${file}:${s.size}:${s.mtimeMs}`).digest("hex").slice(0, 12);
  };

  async function registeredDoc(file: string): Promise<PdfDocument> {
    const full = resolveInside(folder, file);
    const now = stamp(file);
    if (!full || !now) throw new Error("file-missing");
    const open = docs.get(file);
    if (open?.stamp === now) return open.job.promise;
    await open?.job.destroy();
    const next = await openDocument(full);
    docs.set(file, { job: next, stamp: now });
    return next.promise;
  }

  const documentOf = (u: Unit): Promise<PdfDocument> => {
    if (u.entry) return registeredDoc(u.entry.file);
    const doc = bank()?.document("pages");
    if (!doc) throw new Error("file-missing");
    return doc;
  };

  // ---------- papers ----------

  /** Papers inside the Topicwise PDF, from the adapter's page list, plus registered files. */
  let compiled: { bank: PaperBank; units: Unit[] } | null = null;
  function compilationUnits(): Unit[] {
    const b = bank();
    if (!b) return [];
    if (compiled?.bank === b) return compiled.units;
    const units = new Map<string, Unit>();
    const order = new Map<number, number>();
    for (const r of b.references()) {
      if (r.source !== "pages" || !r.year || !r.paper) continue;
      const name = `${r.year}/${r.stage}/${r.paper}`;
      const id = `topicwise/${name}`;
      let u = units.get(id);
      if (!u) units.set(id, u = { id, year: r.year, stage: r.stage, paper: r.paper, origin: "Topicwise", pages: [], hints: new Map(), source: b.status.poolVersion });
      u.pages.push(r.page);
      order.set(r.page, r.originalPage ?? 0); // paper order, not compilation order
      u.hints.set(r.page, new Set(r.hints.map(([s]) => s)));
    }
    for (const u of units.values()) u.pages.sort((x, y) => order.get(x)! - order.get(y)!);
    // The verified paper is always listed: its questions can come from either supplied PDF.
    const verified = `topicwise/${TOPICWISE_VERIFIED}`;
    if (b.status.graded && !units.has(verified)) {
      units.set(verified, { id: verified, year: 2025, stage: "Prelims", paper: "GS I", origin: "Topicwise", pages: [], hints: new Map(), source: b.status.poolVersion });
    }
    compiled = { bank: b, units: [...units.values()] };
    return compiled.units;
  }

  function allUnits(): Unit[] {
    const units = new Map(compilationUnits().map((u) => [u.id, u]));
    for (const entry of manifest.papers) {
      const stage = entry.kind === "prelims" ? "Prelims" : "Mains";
      const id = `file/${entry.year}/${stage}/${PAPER_LABEL[entry.paper]}`;
      units.set(id, { id, year: entry.year, stage, paper: PAPER_LABEL[entry.paper], origin: "Registered", pages: [], hints: new Map(), entry, source: stamp(entry.file) ?? "missing" });
    }
    return [...units.values()].sort((a, b2) => a.year - b2.year || b2.stage.localeCompare(a.stage) || a.paper.localeCompare(b2.paper));
  }

  const isVerified = (u: Unit) => u.id === `topicwise/${TOPICWISE_VERIFIED}`;
  const sourceOf = (u: Unit) => `${u.source}${u.entry && u.entry.kind === "prelims" ? `:${u.entry.series}` : ""}`;
  const recordOf = (u: Unit): UnitRecord | null => {
    const r = index.units[u.id];
    return r && r.rules === RULES && r.source === sourceOf(u) ? r : null;
  };
  const keyRecord = (k: KeyFile): KeyRecord | null => {
    const r = index.keys[keyId(k)];
    return r && r.rules === RULES && r.source === stamp(k.file) ? r : null;
  };

  function bookletOf(u: Unit, rec: UnitRecord | null): { series: string | null; from: PaperRow["seriesFrom"]; conflict: boolean } {
    if (u.stage === "Mains") return { series: null, from: null, conflict: false };
    if (isVerified(u)) return { series: "A", from: "verified", conflict: false };
    if (u.entry?.kind === "prelims") {
      const unclear = rec?.issues.some((i) => i.type === "cover-unclear") && !u.entry.confirmed;
      return { series: u.entry.series, from: "you", conflict: Boolean(unclear) };
    }
    const chosen = manifest.booklets[u.year] ?? null;
    const printed = rec?.series ?? null;
    if (printed && chosen && printed !== chosen) return { series: chosen, from: "you", conflict: true };
    return printed ? { series: printed, from: "page codes", conflict: false } : { series: chosen, from: chosen ? "you" : null, conflict: false };
  }

  /** The official answer for exactly this year, booklet and number. Anything else is pending. */
  function keyFor(u: Unit, rec: UnitRecord, number: number): { state: "verified"; choice: "A" | "B" | "C" | "D" } | { state: "pending" } | { state: "withdrawn" } {
    const booklet = bookletOf(u, rec);
    if (!booklet.series || booklet.conflict) return { state: "pending" };
    const k = manifest.keys.find((x) => x.year === u.year && x.series === booklet.series);
    const found = k && keyRecord(k);
    const a = found && !found.problem ? found.answers[number] : undefined;
    if (!a || a === "conflict") return { state: "pending" };
    return a === "withdrawn" ? { state: "withdrawn" } : { state: "verified", choice: a };
  }

  const versionOf = (u: Unit) => `${u.id}#${createHash("sha256").update(sourceOf(u) + RULES).digest("hex").slice(0, 8)}`;

  /** Prelims papers that can feed the quiz. One booklet per year: a registered paper replaces the compilation's. */
  function quizUnits(): { unit: Unit; rec: UnitRecord }[] {
    const units = allUnits().filter((u) => u.stage === "Prelims" && !isVerified(u));
    const ready = units.flatMap((unit) => { const rec = recordOf(unit); return rec?.usable ? [{ unit, rec }] : []; });
    const registered = new Set(ready.filter((r) => r.unit.entry).map((r) => r.unit.year));
    return ready.filter((r) => r.unit.entry || !registered.has(r.unit.year));
  }

  /** What the reader accepted, plus proven Geography clips for numbers it could not use. A clip never replaces a question. */
  function questionsOf(u: Unit, rec: UnitRecord | null): UsableQuestion[] {
    const own = rec?.questions ?? [];
    if (u.entry || !rec || isVerified(u)) return own; // another booklet can have another order
    const have = new Set(own.map((q) => q.number));
    const clips = (bank()?.geographyQuestions?.() ?? []).filter((g) => g.year === u.year && g.stage === u.stage && g.paper === u.paper && !have.has(g.number));
    return [...own, ...clips.map((g): UsableQuestion => ({ number: g.number, parts: g.parts, subjects: ["Geography"], topic: g.topic ?? "Geography", marks: null, clip: g.clip }))];
  }

  function find(ref: ScanItem["scan"]) {
    const hit = quizUnits().find((r) => versionOf(r.unit) === ref.version);
    const q = hit && questionsOf(hit.unit, hit.rec).find((x) => x.number === ref.index);
    return hit && q ? { ...hit, q } : null;
  }

  // ---------- reading ----------

  const save = () => writePrivate(indexPath, index);

  async function readUnit(u: Unit, readers: { ocr: Ocr; read: ReturnType<typeof pageReader> }[]) {
    const source = sourceOf(u);
    const issues: PaperIssue[] = [];
    const keep = (r: Omit<UnitRecord, "source" | "rules">) => { index.units[u.id] = { source, rules: RULES, ...r }; save(); };
    const doc = await documentOf(u);
    let pages = u.pages;
    let boxes = (_p: number): Box => SCAN_BOX;
    const langs: Lang[] = u.entry || u.stage === "Mains" ? ["eng", "hin"] : ["eng"];

    if (u.entry) {
      if (doc.numPages > MAX_PAGES) return keep({ series: null, turns: {}, questions: [], issues: [{ type: "not-readable", number: null, page: null }], usable: false });
      const view = (await doc.getPage(1)).view;
      boxes = () => [0, 0, view[2] - view[0], view[3] - view[1]];
      pages = Array.from({ length: doc.numPages }, (_, i) => i + 1);
    }

    const read: PageWords[] = new Array(pages.length);
    await share(readers, pages, async (r, page, i) => {
      const { words, box, turn } = await r.read(doc, page, boxes(page), langs);
      read[i] = { page, box, words, turn };
      job.done += 1;
    });
    if (stopRequested) return;

    if (u.entry) {
      const cover = readCover(read.slice(0, 2));
      const wants = u.entry.kind === "prelims" ? u.entry.series : null;
      const wrong = (cover.years.length > 0 && !cover.years.includes(u.year)) || (cover.stage !== null && cover.stage !== u.stage) ||
        (cover.paper !== null && cover.paper !== u.paper.replace("GS ", ""));
      const wrongSeries = wants !== null && cover.series.length > 0 && !cover.series.includes(wants);
      if (wrong || wrongSeries) {
        return keep({ series: cover.series[0] ?? null, turns: {}, questions: [], issues: [{ type: wrongSeries && !wrong ? "series-conflict" : "cover-conflict", number: null, page: 1 }], usable: false });
      }
      if (!cover.years.length || !cover.stage || (wants && !cover.series.includes(wants))) issues.push({ type: "cover-unclear", number: null, page: 1 });
    }

    // Hindi-only pages of a bilingual booklet repeat the same numbers, so only the English pages are parsed.
    let english = read.filter((p, i) => !(u.entry && i === 0) && !mostlyHindi(p));
    const options = { stage: u.stage };
    let result = parsePaper(english, options);

    // Look again at scanned pages with a problem: first sharper, then one column at a time.
    for (const how of [{ scale: 4 }, { column: true }] satisfies ReadOptions[]) {
      const doubtful = new Set(result.issues.filter((i) => i.type !== "blank-page").map((i) => i.page));
      const retry = english.filter((p, i) => (doubtful.has(p.page) || doubtful.has(english[i - 1]?.page)) && p.words.some((w) => w.conf < 100));
      job.total += retry.length;
      const others = new Map<number, Word[]>();
      await share(readers, retry, async (r, p) => {
        const areas: Box[] = "column" in how ? toColumns(p, u.stage === "Mains").map((c) => [c.left, p.box[1], c.right, p.box[3]]) : [p.box];
        const words: Word[] = [];
        for (const area of areas) words.push(...await r.ocr.read(doc, p.page, area, langs, p.turn ?? 0, how));
        others.set(p.page, words);
        job.done += 1;
      });
      if (stopRequested) return;
      ({ pages: english, result } = await improve(english, others, options));
    }

    const questions: IndexedQuestion[] = [];
    for (const q of result.questions) {
      const tag = acceptTag(q, u);
      if (tag) questions.push({ number: q.number, parts: q.parts, subjects: tag.subjects, topic: tag.topic, marks: q.marks });
      else issues.push({ type: "topic-unclear", number: q.number, page: q.parts[0][0] });
    }
    issues.push(...result.issues);
    const turns = Object.fromEntries(read.filter((p) => p.turn).map((p) => [p.page, p.turn!]));
    keep({ series: u.entry ? null : seriesFromCodes(read), turns, questions, issues, usable: questions.length > 0 });
  }

  function acceptTag(q: ParsedQuestion, u: Unit) {
    const tag = tagTopic(q.text);
    if (!tag) return null;
    const onPage = q.parts.some(([page]) => tag.subjects.some((s) => u.hints.get(page)?.has(s)));
    return tag.strong || onPage ? tag : null;
  }

  async function readKeyFile(k: KeyFile, reader: { ocr: Ocr }) {
    const source = stamp(k.file);
    if (!source) return;
    const keep = (answers: KeyRecord["answers"], problem: KeyRecord["problem"]) => { index.keys[keyId(k)] = { source, rules: RULES, answers, problem }; save(); };
    const doc = await registeredDoc(k.file);
    if (doc.numPages > 20) return keep({}, "not-readable");
    const read = pageReader(reader.ocr);
    const first: PageWords[] = [];
    let scanned = false;
    for (let page = 1; page <= doc.numPages; page++) {
      const { view } = await doc.getPage(page);
      const own = await read(doc, page, [0, 0, view[2] - view[0], view[3] - view[1]], ["eng"]);
      scanned ||= own.ocr;
      first.push({ page, box: own.box, words: own.words, turn: own.turn });
    }
    const cover = readCover(first);
    if (cover.stage === "Mains" || (cover.years.length > 0 && !cover.years.includes(k.year)) || (cover.paper !== null && cover.paper !== "I")) return keep({}, "cover-conflict");
    if (!cover.years.length) return keep({}, "cover-unclear");
    const reads = [readKey(first, k.series)];
    // A single misread letter would score a right answer as wrong, so scanned keys are read three times.
    if (scanned) for (const scale of [4, 5]) {
      const more: PageWords[] = [];
      for (const p of first) more.push({ ...p, words: await reader.ocr.read(doc, p.page, p.box, ["eng"], p.turn ?? 0, { scale }) });
      reads.push(readKey(more, k.series));
    }
    const { found, otherSeries, answers } = scanned ? agreedKey(reads) : reads[0];
    if (!found) return keep({}, otherSeries.length ? "series-conflict" : "cover-unclear");
    keep(answers, Object.keys(answers).length ? null : "not-readable");
  }

  async function share<R, T>(readers: R[], items: T[], fn: (r: R, item: T, i: number) => Promise<void>) {
    let next = 0;
    await Promise.all(readers.map(async (r) => {
      while (next < items.length && !stopRequested) { const i = next++; await fn(r, items[i], i); }
    }));
  }

  /** Read everything that is new or changed. Finished papers are saved one by one, so stopping loses little. */
  function start(): void {
    if (work) return;
    const units = allUnits().filter((u) => !isVerified(u) && !recordOf(u) && u.source !== "missing");
    const keys = manifest.keys.filter((k) => !keyRecord(k) && stamp(k.file));
    if (!units.length && !keys.length) return;
    stopRequested = false;
    Object.assign(job, { running: true, failed: false, done: 0, total: units.reduce((n, u) => n + u.pages.length, 0) });
    work = (async () => {
      const readers = Array.from({ length: workers }, () => { const ocr = makeOcr(); return { ocr, read: pageReader(ocr) }; });
      try {
        for (const k of keys) if (!stopRequested) await guard(() => readKeyFile(k, readers[0]), () => { index.keys[keyId(k)] = { source: stamp(k.file) ?? "missing", rules: RULES, answers: {}, problem: "not-readable" }; });
        for (const u of units) if (!stopRequested) await guard(() => readUnit(u, readers), () => {
          // A damaged registered file is reported; the compilation is simply tried again next time.
          if (u.entry) index.units[u.id] = { source: sourceOf(u), rules: RULES, series: null, turns: {}, questions: [], issues: [{ type: "not-readable", number: null, page: null }], usable: false };
        });
      } finally {
        await Promise.all(readers.map((r) => r.ocr.close()));
      }
    })().catch(() => { job.failed = true; }).finally(() => { job.running = false; work = null; });
  }

  async function guard(run: () => Promise<void>, onError: () => void) {
    try { await run(); } catch { onError(); job.failed = true; save(); }
  }

  async function stop() { stopRequested = true; await work; }

  // ---------- views ----------

  function statusOf(u: Unit, rec: UnitRecord | null, scored: number, replaced: boolean): RowStatus {
    if (isVerified(u)) return "verified";
    if (!rec) return u.source === "missing" ? "not-usable" : job.running ? "reading" : "not-read";
    if (rec.issues.some((i) => i.type === "series-conflict")) return "booklet-conflict";
    if (!rec.usable) return "not-usable";
    if (replaced) return "replaced";
    if (u.stage === "Mains") return "for-notes";
    const b = bookletOf(u, rec);
    if (b.conflict) return "booklet-conflict";
    if (!b.series) return "booklet-needed";
    const k = manifest.keys.find((x) => x.year === u.year && x.series === b.series);
    if (!k) return "key-needed";
    if (keyRecord(k)?.problem) return "key-problem";
    return scored ? "ready" : "key-needed";
  }

  function rows(): PaperRow[] {
    const inQuiz = new Set(quizUnits().map((r) => r.unit.id));
    return allUnits().map((u) => {
      const rec = recordOf(u);
      const b = bookletOf(u, rec);
      const verified = bank()?.status.graded ?? 0;
      const clipped = new Set<number | null>(questionsOf(u, rec).flatMap((q) => (q.clip === undefined ? [] : [q.number])));
      const scored = isVerified(u) ? verified : u.stage === "Prelims" && rec && inQuiz.has(u.id) ? questionsOf(u, rec).filter((q) => keyFor(u, rec, q.number).state === "verified").length : 0;
      return {
        id: u.id, year: u.year, stage: u.stage, paper: u.paper, origin: u.origin,
        series: rec?.issues.some((i) => i.type === "series-conflict") ? rec.series : b.series, seriesFrom: b.from,
        status: statusOf(u, rec, scored, Boolean(u.stage === "Prelims" && rec?.usable && !inQuiz.has(u.id))),
        pages: u.pages.length, questions: isVerified(u) ? verified : questionsOf(u, rec).length, scored,
        issues: isVerified(u) ? [] : (rec?.issues ?? []).filter((i) => !clipped.has(i.number)),
      };
    });
  }

  const keyRows = (): KeyRow[] => manifest.keys.map((k) => {
    const r = keyRecord(k);
    const all = Object.values(r?.answers ?? {});
    return { id: keyId(k), year: k.year, series: k.series, answers: all.filter((a) => /^[A-D]$/.test(a)).length, withdrawn: all.filter((a) => a === "withdrawn").length, problem: r?.problem ?? null, read: Boolean(r) };
  });

  function change(edit: (m: Manifest) => Manifest) {
    const next = edit(structuredClone(manifest));
    manifests.save(next);
    manifest = manifests.load();
  }

  return {
    view: (): SourcesView => ({ rows: rows(), keys: keyRows(), files: listPdfs(folder), job: { ...job } }),
    start,
    stop,
    idle: async () => { await work; },
    /** Add or replace one file. Returns a problem code instead of guessing. */
    register(entry: PaperEntry | (KeyFile & { kind: "key" })): "file-missing" | "already-verified" | null {
      if (!stamp(entry.file)) return "file-missing";
      if (entry.kind === "prelims" && entry.year === 2025 && bank()) return "already-verified";
      change((m) => {
        if (entry.kind === "key") {
          const { kind: _kind, ...k } = entry;
          m.keys = [...m.keys.filter((x) => keyId(x) !== keyId(k)), k];
        } else m.papers = [...m.papers.filter((x) => !(x.year === entry.year && x.paper === entry.paper)), entry];
        return m;
      });
      return null;
    },
    unregister(id: string): boolean {
      const units = new Map(allUnits().filter((u) => u.entry).map((u) => [u.id, u.entry!]));
      const entry = units.get(id);
      const isKey = manifest.keys.some((k) => keyId(k) === id);
      if (!entry && !isKey) return false;
      change((m) => {
        m.keys = m.keys.filter((k) => keyId(k) !== id);
        if (entry) m.papers = m.papers.filter((p) => !(p.year === entry.year && p.paper === entry.paper));
        return m;
      });
      delete index.units[id];
      delete index.keys[id];
      save();
      return true;
    },
    chooseBooklet(year: number, series: "A" | "B" | "C" | "D" | null) {
      change((m) => { if (series) m.booklets[year] = series; else delete m.booklets[year]; return m; });
    },
    /** Quiz items, oldest year first, then question number. Withdrawn questions are left out. */
    items(): ScanItem[] {
      return quizUnits().flatMap(({ unit, rec }) => {
        const { series } = bookletOf(unit, rec);
        const version = versionOf(unit);
        return questionsOf(unit, rec).sort((a, b) => a.number - b.number)
          .filter((q) => keyFor(unit, rec, q.number).state !== "withdrawn")
          .map((q): ScanItem => ({
            scan: { index: q.number, version },
            source: { year: unit.year, paper: "PRE_GS1", series: series ?? "?", number: q.number, pdfPage: q.parts[0][0], compilation: q.clip === undefined ? unit.origin : "Geography" },
            subjects: q.subjects,
          }));
      });
    },
    has: (ref: ScanItem["scan"]) => find(ref) !== null,
    async render(ref: ScanItem["scan"]): Promise<Buffer> {
      const hit = find(ref);
      if (!hit) throw new Error("no-scan");
      return hit.unit.entry ? renderParts(await documentOf(hit.unit), hit.q.parts, 3) : bank()!.renderParts(hit.q.clip === undefined ? "pages" : "geo", hit.q.parts);
    },
    key(ref: ScanItem["scan"]) {
      const hit = find(ref);
      return { key: hit ? keyFor(hit.unit, hit.rec, hit.q.number) : { state: "pending" as const }, topic: hit?.q.topic ?? null };
    },
    /** A whole page for checking a problem, turned the right way up. null if it is not part of this paper. */
    async renderPage(id: string, page: number): Promise<Buffer | null> {
      const u = allUnits().find((x) => x.id === id);
      if (!u) return null;
      const doc = await documentOf(u);
      if (u.entry ? page < 1 || page > doc.numPages : !u.pages.includes(page)) return null;
      const { view } = await doc.getPage(page);
      const [w, h] = [view[2] - view[0], view[3] - view[1]];
      const turn = recordOf(u)?.turns[page] ?? 0;
      return renderParts(doc, [[page, turnBox(u.entry ? [0, 0, w, h] : SCAN_BOX, turn, w, h), turn]], 2);
    },
    turnOf: (page: number): Turn => {
      for (const u of allUnits()) if (!u.entry && u.pages.includes(page)) return recordOf(u)?.turns[page] ?? 0;
      return 0;
    },
    /** For Phase 4: Mains questions with a clear topic. Reading only, never part of the ten. */
    mainsReferences(): MainsReference[] {
      return allUnits().filter((u) => u.stage === "Mains").flatMap((u) => questionsOf(u, recordOf(u)).map((q) => ({ unit: u.id, year: u.year, paper: u.paper, ...q })));
    },
    async close() {
      await stop();
      for (const d of docs.values()) await d.job.destroy();
      docs.clear();
    },
  };
}

function mostlyHindi(p: PageWords): boolean {
  const hindi = p.words.filter((w) => /[\u0900-\u097F]{2}/.test(w.text)).length;
  const english = p.words.filter((w) => /^[A-Za-z]{3,}/.test(w.text)).length;
  return hindi > 20 && hindi > english * 2;
}
