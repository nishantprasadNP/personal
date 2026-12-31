/** Checks that a generated sentence really comes from the evidence it cites. Strict on purpose: doubtful lines are dropped. */
const flat = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, "-").replace(/-\s*\n\s*/g, "").replace(/\s+/g, " ").trim();
const COMMON = new Set("about also because been being both could does from have into itself more most only other over same should some such than that their them then there these they this those through very what when where which while will with would your means called".split(" "));
const words = (s: string) => flat(s).match(/[a-z\u0900-\u097f]{4,}/g)?.filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 6)) ?? [];
const numbers = (s: string) => flat(s).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];

export function hasSpan(passage: string, span: string): boolean {
  return flat(span).split(" ").length >= 3 && flat(passage).includes(flat(span));
}

/** Links, markup and answer letters are never allowed in generated text. */
export const isPlain = (text: string) => !/https?:|www\.|[<>]|\b(?:option|answer|choice)\s*(?:is\s*)?\(?[a-d]\)?(?![a-z'])/i.test(text);

/** Every number, and at least 70% of the meaningful words, must appear in the evidence. */
export function isSupported(text: string, evidence: string): boolean {
  const known = new Set(numbers(evidence));
  if (!isPlain(text) || numbers(text).some((n) => !known.has(n))) return false;
  const source = new Set(words(evidence));
  const mine = words(text);
  return mine.length > 0 && mine.filter((w) => source.has(w)).length / mine.length >= 0.7;
}
