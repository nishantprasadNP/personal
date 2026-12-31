import { SET_SIZE } from "../../shared/quizTypes.ts";
import { itemId, type Candidate, type QuizItem } from "./schema.ts";

/**
 * Stable ordered pool of eligible items: sorted by year then question number.
 * Withdrawn items are left out of new sets. Duplicates (same paper question or same stem)
 * and years that mix booklets are rejected, because one Prelims series per year is used.
 */
export function buildPool(candidates: Candidate[]): { items: Candidate[]; rejected: number } {
  let rejected = 0;
  const seenIds = new Set<string>();
  const seenStems = new Set<string>();
  const unique: Candidate[] = [];
  for (const c of candidates) {
    const stem = c.stem.replace(/\s+/g, " ").trim();
    if (seenIds.has(itemId(c)) || seenStems.has(stem)) { rejected += 1; continue; }
    seenIds.add(itemId(c));
    seenStems.add(stem);
    unique.push(c);
  }

  const seriesByYear = new Map<number, Set<string>>();
  for (const c of unique) {
    const s = seriesByYear.get(c.source.year) ?? new Set();
    s.add(c.source.series);
    seriesByYear.set(c.source.year, s);
  }
  const items: Candidate[] = [];
  for (const c of unique) {
    if (seriesByYear.get(c.source.year)!.size > 1) { rejected += 1; continue; }
    if (c.key.state === "withdrawn") continue;
    items.push(c);
  }
  items.sort((a, b) => a.source.year - b.source.year || a.source.number - b.source.number);
  return { items, rejected };
}

/** Exactly ten distinct items, starting at the rotation cursor and cycling round the pool. */
export function pickSet<T extends QuizItem>(pool: T[], cursor: number): T[] {
  if (pool.length < SET_SIZE) throw new Error("Pool is smaller than one set");
  const start = cursor % pool.length;
  const set = Array.from({ length: SET_SIZE }, (_, i) => pool[(start + i) % pool.length]);
  if (new Set(set.map(itemId)).size !== SET_SIZE) throw new Error("Duplicate item inside a set");
  return set;
}
