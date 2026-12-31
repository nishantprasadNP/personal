import type { Choice } from "../../shared/quizTypes.ts";
import type { PageWords } from "./parse.ts";
import type { Word } from "./words.ts";

export type KeyEntry = Choice | "withdrawn" | "conflict";
export interface CoverFacts { years: number[]; stage: "Prelims" | "Mains" | null; paper: string | null; series: string[] }

const SERIES = /\b(?:series|booklet|set)\b[^A-Za-z0-9]{0,6}(?:series\b[^A-Za-z0-9]{0,6})?["'“‘(\[]?([A-D])\b(?!\s*,?\s*[B-D]\b)/gi;
const DROPPED = /^(x|\*+|#+|drop(ped)?|cancell?ed|deleted|withdrawn)$/i;
const ROMAN: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV", L: "I", LI: "II", LL: "II" };

/** Rows of words, top to bottom, across the full width of the page. */
function rows(words: Word[]): Word[][] {
  const out: Word[][] = [];
  for (const w of [...words].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1))) {
    const mid = (w.y0 + w.y1) / 2;
    const row = out.findLast((r) => mid > r[0].y0 && mid < r[0].y1);
    if (row) row.push(w); else out.push([w]);
  }
  return out.map((r) => r.sort((a, b) => a.x0 - b.x0));
}
const textOf = (r: Word[]) => r.map((w) => w.text).join(" ");

/** What a cover (or key heading) says. Only facts that are printed; nothing is assumed. */
export function readCover(pages: PageWords[]): CoverFacts {
  const words = pages.flatMap((p) => p.words);
  const text = pages.map((p) => rows(p.words).map(textOf).join("\n")).join("\n");
  const years = [...new Set([...text.matchAll(/\b(20[12]\d)\b/g)].map((m) => Number(m[1])))];
  const prelims = /preliminary|prelims/i.test(text);
  const mains = /\(\s*main\s*\)|\bmains?\s+exam/i.test(text);
  const paper = /paper\s*[-–—:]?\s*\(?\s*(IV|I{1,3}|L{1,2}|LI|[1-4])\b/i.exec(text)?.[1].toUpperCase();
  const series = new Set([...text.matchAll(SERIES)].map((m) => m[1].toUpperCase()));
  // The booklet letter is often printed alone in a large box.
  const heights = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const usual = heights[Math.floor(heights.length / 2)] ?? 0;
  for (const w of words) if (/^[A-D]$/.test(w.text) && w.conf >= 70 && w.y1 - w.y0 > usual * 1.8) series.add(w.text);
  return { years, stage: prelims === mains ? null : prelims ? "Prelims" : "Mains", paper: paper ? ROMAN[paper] ?? paper : null, series: [...series] };
}

/**
 * Official answers for one booklet series. Reads only the section headed with that series.
 * Supports "1 B 26 C" pairs, a row of numbers above a row of letters, and one column per series.
 * A letter that OCR was not sure about is left out, so it stays pending instead of guessed.
 */
export function readKey(pages: PageWords[], series: string): { found: boolean; otherSeries: string[]; answers: Record<number, KeyEntry> } {
  const answers: Record<number, KeyEntry> = {};
  const seen = new Set<string>();
  let current: string | null = null;
  let columns: { letter: string; x: number }[] | null = null;
  let numbers: Word[] | null = null;
  let page = 0;
  const pageOf = new Map<number, number>();

  const put = (n: number, w: Word | undefined, extra = false) => {
    if (n < 1 || n > 100 || !w) return;
    const dropped = DROPPED.test(w.text);
    if (!dropped && w.conf < 80) return;
    const value: KeyEntry = extra ? "conflict" : dropped ? "withdrawn" : (w.text.toUpperCase() as Choice);
    pageOf.set(n, page);
    answers[n] = answers[n] && answers[n] !== value ? "conflict" : value;
  };
  const isNumber = (w: Word) => /^\d{1,3}[.)]?$/.test(w.text);
  const isAnswer = (w: Word) => /^\(?[A-Da-d]\)?$/.test(w.text) || DROPPED.test(w.text);
  const clean = (w: Word): Word => ({ ...w, text: DROPPED.test(w.text) ? w.text : w.text.replace(/[()]/g, "") });

  for (const p of pages) for (const row of rows(p.words)) {
    page = p.page;
    const text = textOf(row);
    // "Series A B C D": one column per series.
    const letters = row.filter((w) => /^[A-D]$/.test(w.text));
    if (/series|booklet|set/i.test(text) && letters.length >= 2 && !row.some(isNumber)) {
      columns = letters.map((w) => ({ letter: w.text, x: (w.x0 + w.x1) / 2 }));
      columns.forEach((c) => seen.add(c.letter));
      numbers = null;
      continue;
    }
    const heading = [...text.matchAll(SERIES)].map((m) => m[1].toUpperCase());
    // Numbers that start again on a later page belong to another table whose heading was not read.
    if (!heading.length && row.some((w) => isNumber(w) && (pageOf.get(parseInt(w.text)) ?? p.page) !== p.page)) current = null;
    if (heading.length) { current = heading.at(-1)!; seen.add(current); columns = null; numbers = null; }

    if (columns) {
      const n = row.find(isNumber);
      const col = columns.find((c) => c.letter === series);
      if (n && col) {
        const near = row.filter(isAnswer).sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - col.x) - Math.abs((b.x0 + b.x1) / 2 - col.x))[0];
        const gap = Math.min(...columns.filter((c) => c !== col).map((c) => Math.abs(c.x - col.x)));
        if (near && Math.abs((near.x0 + near.x1) / 2 - col.x) < gap / 2) put(parseInt(n.text), clean(near));
      }
      continue;
    }
    if (current !== series) continue;
    const nums = row.filter(isNumber);
    const ans = row.filter(isAnswer);
    if (nums.length >= 3 && !ans.length) { numbers = nums; continue; }
    if (numbers && ans.length && !nums.length) {
      const pitch = numbers.length > 1 ? (numbers.at(-1)!.x0 - numbers[0].x0) / (numbers.length - 1) : 40;
      for (const a of ans) {
        const mid = (a.x0 + a.x1) / 2;
        const n = [...numbers].sort((x, y) => Math.abs((x.x0 + x.x1) / 2 - mid) - Math.abs((y.x0 + y.x1) / 2 - mid))[0];
        if (Math.abs((n.x0 + n.x1) / 2 - mid) < pitch / 2) put(parseInt(n.text), clean(a));
      }
      numbers = null;
      continue;
    }
    // Pairs on one row. Two different letters for one number is a conflict, not a choice.
    row.forEach((w, i) => {
      if (!isNumber(w) || !row[i + 1] || !isAnswer(row[i + 1])) return;
      const second = row[i + 2] && isAnswer(row[i + 2]) && !/^\*+$/.test(row[i + 2].text);
      put(parseInt(w.text), clean(row[i + 1]), Boolean(second));
    });
  }
  return { found: seen.has(series), otherSeries: [...seen].filter((s) => s !== series), answers };
}

/** Combine separate OCR reads: an answer counts only if two reads agree and none disagrees. */
export function agreedKey(reads: ReturnType<typeof readKey>[]): ReturnType<typeof readKey> {
  const answers: Record<number, KeyEntry> = {};
  for (let n = 1; n <= 100; n++) {
    const got = reads.map((r) => r.answers[n]).filter((a) => a !== undefined);
    if (new Set(got).size === 1 && got.length >= Math.min(2, reads.length)) answers[n] = got[0];
  }
  return { found: reads.some((r) => r.found), otherSeries: [...new Set(reads.flatMap((r) => r.otherSeries))], answers };
}
