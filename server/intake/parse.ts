import type { Box, Part, Turn } from "../../pyq-adapter/pdf.mjs";
import type { IssueType } from "../../shared/paperTypes.ts";
import type { Word } from "./words.ts";

// Pure functions: positioned words in, question regions out. Paper text is only ever data here.

/** `turn` is set for pages scanned sideways or upside down; their box and words are in the readable position. */
export interface PageWords { page: number; box: Box; words: Word[]; turn?: Turn }
export interface ParsedQuestion { number: number; parts: Part[]; text: string; options: Record<"A" | "B" | "C" | "D", string> | null; marks: number | null }
export interface ParseIssue { type: IssueType; number: number | null; page: number }

interface Line { page: number; column: number; x0: number; x1: number; y0: number; y1: number; words: Word[] }
interface Column { page: number; left: number; right: number; bottom: number; lines: Line[] }

const DEVANAGARI = /[\u0900-\u097F]/;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
const lineText = (l: Line) => l.words.map((w) => w.text).join(" ");

/** Drop Hindi text and scan noise, so bilingual pages keep their English half. */
function englishWords(words: Word[]): Word[] {
  return words.filter((w) => !DEVANAGARI.test(w.text) && w.conf >= 25 && w.y1 - w.y0 < 60 && /[A-Za-z0-9()@¢]/.test(w.text));
}

/** The printed area of a page. Some scans use only half of the sheet. */
function printedArea(words: Word[], box: Box): Box {
  const solid = words.filter((w) => w.conf >= 60 && w.text.length > 1);
  if (solid.length < 30) return box;
  const at = (v: number[], q: number) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) * q)];
  // Question numbers are few but sit furthest left, so they always count.
  const left = Math.min(at(solid.map((w) => w.x0), 0.005), ...solid.filter((w) => ANCHOR.test(w.text)).map((w) => w.x0));
  return [
    Math.max(box[0], left - 14), Math.max(box[1], at(solid.map((w) => w.y0), 0) - 6),
    Math.min(box[2], at(solid.map((w) => w.x1), 1) + 8), Math.min(box[3], at(solid.map((w) => w.y1), 1) + 6),
  ];
}

/**
 * The x position of the gap between two columns, or null for one column. The first clear strip
 * from the left is the real gap; the next one is only the space after the right column's numbers.
 */
export function findGutter(words: Word[], box: Box): number | null {
  const width = box[2] - box[0];
  if (words.length < 30) return null;
  const limit = Math.max(1, words.length * 0.01);
  let from: number | null = null;
  for (let x = box[0] + width * 0.38; x <= box[0] + width * 0.62; x += 1) {
    const clear = words.filter((w) => w.x0 < x + 0.5 && w.x1 > x - 0.5).length <= limit;
    if (clear) { from ??= x; continue; }
    if (from !== null && x - from >= 5) return balanced(words, (from + x) / 2);
    from = null;
  }
  return null;
}

function balanced(words: Word[], x: number): number | null {
  const left = words.filter((w) => (w.x0 + w.x1) / 2 <= x).length;
  return left > words.length * 0.15 && left < words.length * 0.85 ? x : null;
}

function toLines(words: Word[], page: number, column: number): Line[] {
  const lines: Line[] = [];
  const height = median(words.map((w) => w.y1 - w.y0)) || 10;
  for (const w of [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1))) {
    const mid = (w.y0 + w.y1) / 2;
    const line = lines.findLast((l) => Math.abs((l.y0 + l.y1) / 2 - mid) < height * 0.6);
    if (line) {
      line.words.push(w);
      line.x0 = Math.min(line.x0, w.x0); line.x1 = Math.max(line.x1, w.x1);
      line.y0 = Math.min(line.y0, w.y0); line.y1 = Math.max(line.y1, w.y1);
    } else lines.push({ page, column, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
  return lines.sort((a, b) => a.y0 - b.y0);
}

/** Page furniture: booklet codes, page numbers and "P.T.O." near the top or bottom edge. */
function isFurniture(l: Line, box: Box): boolean {
  const edge = l.y0 > box[3] - 70 || l.y1 < box[1] + 25;
  if (!edge) return false;
  const t = lineText(l);
  if (OPTION.test(l.words[0].text)) return false;
  return t.length < 40 && (/P\.?\s*T\.?\s*O/i.test(t) || /[A-Z]{2,}[-–][A-Z0-9–-]+/.test(t) || /^\W*\(?\s*\d{1,3}\s*[-–]?\s*[A-D]?\s*\)?\W*$/.test(t) || !/[a-z]{3}/.test(t));
}

export function toColumns(p: PageWords, single = false): Column[] {
  const words = englishWords(p.words);
  const area = single ? p.box : printedArea(words, p.box);
  const gutter = single ? null : findGutter(words, area);
  const bounds: [number, number][] = gutter === null ? [[area[0], area[2]]] : [[area[0], gutter], [gutter, area[2]]];
  return bounds.map(([left, right], column) => {
    const lines = toLines(words.filter((w) => (w.x0 + w.x1) / 2 >= left && (w.x0 + w.x1) / 2 < right), p.page, column).filter((l) => !isFurniture(l, area));
    return { page: p.page, left, right, bottom: lines.at(-1)?.y1 ?? p.box[1], lines };
  });
}

const ANCHOR = /^[^\w(]?(?:Q\.?\s*)?(\d{1,3})\s*[.,:;)"]+$/;
const BARE_NUMBER = /^(\d{1,3})$/;
const ANCHOR_JOINED = /^[^\w]?(?:Q\.?\s*)?(\d{1,3})\s*[.,]\s*[A-Z‘“"'(]/;

interface Anchor { n: number; line: number; x: number; bare?: boolean }

function anchorsOf(cols: Column[], all: Line[]): Anchor[] {
  const found: Anchor[] = [];
  for (const col of cols) {
    const mine: Anchor[] = [];
    for (const l of col.lines) {
      const first = l.words[0].text;
      // "17 ." is sometimes read as two words.
      const m = ANCHOR.exec(first) ?? ANCHOR_JOINED.exec(first) ?? ANCHOR.exec(first + (l.words[1]?.text ?? ""));
      const bare = m ? null : BARE_NUMBER.exec(first);
      const n = m ?? bare;
      if (n) mine.push({ n: Number(n[1]), line: all.indexOf(l), x: l.words[0].x0, bare: Boolean(bare) });
      else if (first.length <= 2 && l.words[1]) {
        // A speck in the margin can be read as a word before the number.
        const late = ANCHOR.exec(l.words[1].text);
        if (late) mine.push({ n: Number(late[1]), line: all.indexOf(l), x: l.words[1].x0, bare: true });
      }
    }
    found.push(...mine);
  }
  return found;
}

/**
 * The question numbers, as the longest run that increases down the paper. Statement lists
 * ("1. 2. 3.") also look like numbers; they are indented and restart, so they lose.
 */
function pickSequence(cands: Anchor[], cols: Column[], all: Line[], max: number): Anchor[] {
  const margin = new Map<string, number>();
  for (const c of cols) margin.set(`${c.page}/${c.left}`, Math.min(...c.lines.map((l) => l.x0), Infinity));
  const lineCol = new Map<Line, Column>();
  for (const c of cols) for (const l of c.lines) lineCol.set(l, c);
  const usable = cands.filter((a) => a.n >= 1 && a.n <= max);
  const score = usable.map((a): number => {
    const c = lineCol.get(all[a.line])!;
    const indent = a.x - margin.get(`${c.page}/${c.left}`)!;
    return (indent < 14 ? 1 : indent < 30 ? 0.5 : 0.1) * (a.bare ? 0.3 : 1); // a number without its dot is weak evidence
  });
  const best = usable.map((_, i) => score[i]);
  const prev = usable.map(() => -1);
  for (let i = 0; i < usable.length; i++) {
    for (let j = 0; j < i; j++) {
      const gap = usable[i].n - usable[j].n;
      if (gap <= 0) continue;
      const s = best[j] + score[i] + (gap === 1 ? 0.6 : -0.15 * Math.min(gap - 2, 10));
      if (s > best[i]) { best[i] = s; prev[i] = j; }
    }
  }
  let at = best.indexOf(Math.max(...best));
  const run: Anchor[] = [];
  while (at >= 0 && usable.length) { run.unshift(usable[at]); at = prev[at]; }
  return run;
}

const OPTION = /^[^\w({\[]?(?:[({\[]{1,2}\s*(\S{1,2}?)\s*[)}\]]?|[ft](\S{1,2}?)[)}\]]|(\S{1,2}?)\s*[)}\]])[.,]?$/;
/** Usual OCR confusions. They count only where the order A, B, C, D already fits. */
const LOOKS_LIKE: Record<string, RegExp> = {
  A: /^([aA]|[aA][jyi]|@|¢a|a@|@a|4|8)$/,
  B: /^([bB]|b[bphy]|p|6|h|5|8|®)$/,
  C: /^([cC]|[ec]c|cj|e|o|0|¢|¢[c0]|c¢|€|©|G)$/,
  D: /^([dD]|dd|[ac]d|d[.,]|4|@|a|q|0)$/,
};

function readOptions(lines: Line[]): { options: ParsedQuestion["options"]; problem: boolean; none: boolean } {
  const marks: { raw: string; line: number; word: number }[] = [];
  lines.forEach((l, li) => l.words.forEach((w, wi) => {
    if (wi > 0 && l.words[wi - 1].x1 + 6 >= w.x0) return; // inside a sentence
    const m = OPTION.exec(w.text);
    if (m) marks.push({ raw: m[1] ?? m[2] ?? m[3], line: li, word: wi });
  }));
  // Ignore bracketed numerals such as "(i)" or "(2)" that are part of the question.
  const real = marks.filter((m) => Object.values(LOOKS_LIKE).some((r) => r.test(m.raw)));
  marks.splice(0, marks.length, ...real);
  if (!marks.length) return { options: null, problem: false, none: true };
  // Two options can share a row: (a) (c) above (b) (d) never occurs in UPSC papers, so reading order must be A–D.
  const letters = ["A", "B", "C", "D"];
  const exact = marks.filter((m, i) => m.raw.toUpperCase() === letters[i]).length;
  if (marks.length !== 4 || exact < 2 || !marks.every((m, i) => LOOKS_LIKE[letters[i]].test(m.raw))) return { options: null, problem: true, none: false };
  const flat = lines.flatMap((l, li) => l.words.map((w, wi) => ({ li, wi, text: w.text })));
  const at = marks.map((m) => flat.findIndex((f) => f.li === m.line && f.wi === m.word));
  const texts = at.map((s, i) => flat.slice(s, at[i + 1] ?? flat.length).map((f) => f.text).slice(1).join(" ").trim());
  return { options: { A: texts[0], B: texts[1], C: texts[2], D: texts[3] }, problem: false, none: false };
}

export interface ParseOptions { stage: "Prelims" | "Mains"; /** Highest question number the paper can have. */ max?: number }

/**
 * Split pages, given in paper order, into questions. Anything uncertain becomes an issue and is
 * left out: a question is accepted only when the next number is also found, so its end is known.
 */
export function parsePaper(pages: PageWords[], { stage, max = stage === "Prelims" ? 100 : 20 }: ParseOptions): { questions: ParsedQuestion[]; issues: ParseIssue[] } {
  const issues: ParseIssue[] = [];
  const cols: Column[] = [];
  for (const p of pages) {
    const c = toColumns(p, stage === "Mains"); // Mains papers are printed in one column
    if (c.reduce((n, x) => n + x.lines.length, 0) < 3) issues.push({ type: "blank-page", number: null, page: p.page });
    cols.push(...c);
  }
  const all = cols.flatMap((c) => c.lines);
  if (!all.length) return { questions: [], issues };
  const colOf = new Map<Line, Column>();
  for (const c of cols) for (const l of c.lines) colOf.set(l, c);

  const run = pickSequence(anchorsOf(cols, all), cols, all, max);
  const questions: ParsedQuestion[] = [];
  for (let n = 1; n < (run[0]?.n ?? 1); n++) issues.push({ type: "number-missing", number: n, page: pages[0].page });

  run.forEach((a, i) => {
    const next = run[i + 1];
    const page = all[a.line].page;
    for (let n = a.n + 1; next && n < next.n; n++) issues.push({ type: "number-missing", number: n, page });
    if (next ? next.n !== a.n + 1 : stage === "Prelims" && a.n !== max) {
      issues.push({ type: "end-unclear", number: a.n, page });
      return;
    }
    const lines = all.slice(a.line, next?.line ?? all.length);
    const { options, problem, none } = readOptions(lines);
    if (stage === "Prelims" && (problem || none)) {
      issues.push({ type: "options-broken", number: a.n, page });
      return;
    }
    const parts: Part[] = [];
    for (const c of cols) {
      const own = lines.filter((l) => colOf.get(l) === c);
      if (!own.length) continue;
      const startsHere = own[0] === lines[0];
      const lastIndex = c.lines.indexOf(own.at(-1)!);
      const below = c.lines[lastIndex + 1];
      const top = startsHere ? own[0].y0 - 5 : Math.min(own[0].y0 - 8, own[0].y0);
      const bottom = below ? Math.min(below.y0 - 2, own.at(-1)!.y1 + 40) : own.at(-1)!.y1 + 8;
      const { box: pageBox, turn } = pages.find((p) => p.page === c.page)!;
      const r = (v: number) => Math.round(v * 10) / 10;
      const area: Box = [r(c.left), r(Math.max(pageBox[1], top)), r(c.right), r(Math.min(pageBox[3], bottom))];
      parts.push(turn ? [c.page, area, turn] : [c.page, area]);
    }
    const text = lines.map(lineText).join("\n");
    const tail = /(?:^|\s)(10|12\.?5|15|20|25)\s*$/.exec(lineText(lines.at(-1)!));
    questions.push({ number: a.n, parts, text, options, marks: stage === "Mains" && tail ? Number(tail[1]) : null });
  });
  return { questions, issues };
}

const isMark = (w: Word) => ANCHOR.test(w.text) || (OPTION.test(w.text) && w.text.length <= 5);

/**
 * Add question numbers and option letters that another reading of the same page found and this one
 * missed. Only marks are added, only where nothing was read, so sentences never change.
 */
export function addMissedMarks(base: Word[], other: Word[]): Word[] {
  const added = other.filter((w) => isMark(w) && w.conf >= 40 && !base.some((b) => b.x0 < w.x1 && b.x1 > w.x0 && b.y0 < w.y1 - 2 && b.y1 > w.y0 + 2));
  return added.length ? [...base, ...added] : base;
}

/**
 * Try other readings of single pages and keep one only when the whole paper gains a question.
 * The acceptance rules stay the same, so a worse or inconsistent reading cannot add a wrong question.
 */
export async function improve(pages: PageWords[], others: Map<number, Word[]>, options: ParseOptions): Promise<{ pages: PageWords[]; result: ReturnType<typeof parsePaper> }> {
  let result = parsePaper(pages, options);
  for (let again = 0; again < 2; again++) {
    for (const [i, p] of pages.entries()) {
      const other = others.get(p.page);
      if (!other) continue;
      for (const words of [other, addMissedMarks(p.words, other), addMissedMarks(other, p.words)]) {
        const trial = pages.with(i, { ...p, words });
        const next = parsePaper(trial, options);
        await new Promise((r) => setImmediate(r)); // let the quiz answer requests in between
        if (next.questions.length > result.questions.length) { result = next; pages = trial; }
      }
    }
  }
  return { pages, result };
}

/** Booklet letters printed in page codes such as "ABC-D-EFG/12A". Returns the clear majority, or null. */
export function seriesFromCodes(pages: PageWords[]): string | null {
  const votes = new Map<string, number>();
  for (const p of pages) for (const w of p.words) {
    const m = /[A-Z]{2,}[-–—][A-Z0-9–—-]*\/\s?\d{1,3}\s?([A-D])\b/.exec(w.text);
    if (m) votes.set(m[1], (votes.get(m[1]) ?? 0) + 1);
  }
  const [first, second] = [...votes].sort((a, b) => b[1] - a[1]);
  return first && first[1] >= 3 && first[1] >= 4 * (second?.[1] ?? 0) ? first[0] : null;
}
