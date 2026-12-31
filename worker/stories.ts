import { daySchema, SUBJECTS } from "../shared/calendarSchema.ts";
import { parseInline, parseMarkdown, plainText, type Block } from "../shared/markdown.ts";
import { articleKey, isSharedPage, sectionSlug, storyKey } from "../shared/stories.ts";
import type { NewsItem, NewsSubject } from "../shared/studyTypes.ts";
import { linkDate, visionLink } from "../shared/visionLink.ts";
import type { EditionInput } from "./news.ts";

/**
 * Finds the separate stories in one briefing from the sheet. A story needs its own heading, its own text and one link that
 * column C also lists. Nothing is guessed: what cannot be matched is counted, and the full briefing stays readable.
 */
interface Section { level: number; title: string; blocks: Block[]; children: Section[] }

const LEAD = String.raw`^(?:[\W\d_]|(?:story|item|main article)\s+\d+)*`;
/** Quiz, answers and older topics: never part of today's list. */
const SKIP = new RegExp(String.raw`${LEAD}(?:(?:quick|daily|prelims|mains|practice|today['’]?s|upsc|mini|weekly)\s+)*(?:quiz|mcqs?|practice|questions?|answers?|solutions?|revision|revise|recap|historical|history corner|previous|earlier|archive|from the archives?|past|flash ?cards?)\b`, "i");
/** A part of the story above it, not a story of its own. */
const PART = new RegExp(String.raw`${LEAD}(?:what (?:happened|is it|it means)|why (?:it matters|in (?:the )?news|upsc)|key (?:facts|points|terms|takeaways?)|(?:short )?summary|background|context|significance|takeaways?|(?:for )?(?:prelims|mains)(?: (?:angle|pointers?|facts?|relevance|focus))?|(?:vision ias )?(?:sources?|links?)(?: links?)?|read more|overview|introduction|in simple (?:words|english)|q\s?(?:&|and)\s?a|discussion)\s*:?\s*$`, "i");
/** Titles of the whole document or of a group, which are never a headline. */
const GROUP = /\b(?:briefing|current affairs|news today|daily news)\b|^\W*(?:also in (?:the )?news|short (?:items|news)|news in shorts?|briefs?|main (?:articles?|stories|news)|top stories)\W*$/i;

const texts = (b: Block): string[] => (b.t === "list" ? b.items.map((i) => i.text) : b.t === "table" ? [b.head, ...b.rows].map((r) => r.join(" | ")) : b.t === "hr" ? [] : [b.text]);
const linksIn = (text: string) => parseInline(text).flatMap((p) => (p.t === "link" ? [p.url] : p.t === "b" || p.t === "i" ? parseInline(p.text).flatMap((q) => (q.t === "link" ? [q.url] : [])) : []));
/** The words, without addresses that are printed as text. */
const words = (text: string) => plainText(text).replace(/https?:\/\/\S+/g, "").replace(/\(\s*\)/g, "").replace(/[ \t]+/g, " ").trim();

const EDITION = /^[\s*_#>-]*(?:vision ias\s+)?(?:source\s+)?edition(?:\s+date)?[\s*_]*:[\s*_]*(\d{4}-\d{2}-\d{2})\b/gim;
const META = /^(?:section key|subject|kind|type|(?:vision ias )?(?:sources?|links?|article)|read more|(?:source )?edition(?: date)?)\s*:/i;
const QUESTION = /^(?:q(?:uestion)?\s*\d*|asha)\s*[:.)]\s*/i, ANSWER = /^(?:a(?:ns(?:wer)?)?\s*\d*|kabir)\s*[:.)]\s*/i;

export type StoriesFound = EditionInput | { unmatched: true };

export function storiesFrom(briefing: string, sourceUrls: string[], day: string): StoriesFound {
  const root: Section = { level: 0, title: "", blocks: [], children: [] };
  const path = [root];
  for (const b of parseMarkdown(briefing)) {
    if (b.t !== "h") { path.at(-1)!.blocks.push(b); continue; }
    while (path.at(-1)!.level >= b.level) path.pop();
    const s: Section = { level: b.level, title: words(b.text).replace(/^(?:\d{1,3}[.):]\s*|(?:story|item|main article)\s+\d+\s*[:.)–-]\s*)/i, ""), blocks: [{ t: "p", text: linksIn(b.text).join(" ") }], children: [] };
    path.at(-1)!.children.push(s);
    path.push(s);
  }

  const listed = new Map(sourceUrls.map((u) => [articleKey(u), u]));
  const linksOf = (blocks: Block[]) => [...new Set(blocks.flatMap(texts).flatMap(linksIn).map(visionLink).filter((u) => u !== null).map(articleKey).filter((k) => listed.has(k)))];
  /** A story's own blocks, with those of its parts such as "What happened". */
  const own = (s: Section): Block[] => [...s.blocks, ...s.children.filter((c) => PART.test(c.title)).flatMap(own)];
  const whole = (s: Section): Block[] => [...s.blocks, ...s.children.filter((c) => !SKIP.test(c.title)).flatMap(whole)];
  const hasText = (blocks: Block[]) => blocks.flatMap(texts).some((t) => words(t));

  const found: { title: string; link: string; blocks: Block[] }[] = [];
  const refused: string[] = [];
  function visit(s: Section, inherited: string | null) {
    const topics = s.children.filter((c) => !SKIP.test(c.title) && !PART.test(c.title));
    const group = s === root || GROUP.test(s.title);
    const links = linksOf(own(s));
    const link = links.length === 1 ? links[0] : null;
    const shared = link !== null && isSharedPage(listed.get(link)!);
    if (link && !group && !shared && linksOf(whole(s)).length === 1) return void found.push({ title: s.title, link, blocks: whole(s) });
    if (topics.length) return topics.forEach((c) => visit(c, s === root || /briefing|current affairs|news today|daily news/i.test(s.title) ? null : shared ? link : inherited));
    if (s === root) return;
    if (group) { if (hasText(own(s)) && links.length) refused.push("a group of items has no separate headings"); return; }
    if (links.length > 1) return void refused.push("more than one article link in one section");
    const use = link ?? inherited;
    if (use) found.push({ title: s.title, link: use, blocks: own(s) });
    else if (hasText(own(s))) refused.push("no listed article link in the section");
  }
  visit(root, null);

  // The edition date is written in the text, or all matched links agree on it. The sheet's own date is only when the job ran.
  const stated = new Set([...briefing.matchAll(EDITION)].map((m) => m[1]));
  const dated = new Set(found.map((f) => linkDate(listed.get(f.link)!)).filter((d) => d !== null));
  const date = stated.size ? (stated.size === 1 ? [...stated][0] : null) : dated.size === 1 ? [...dated][0] : null;
  if (!found.length || !date || !daySchema.safeParse(date).success || date > day || (dated.size > 0 && !dated.has(date))) return { unmatched: true };

  const stories: EditionInput["stories"] = [], seen = new Set<string>(), touched = new Set(found.map((f) => f.link));
  found.forEach((f, n) => {
    const url = listed.get(f.link)!, on = linkDate(url);
    const lines = linesOf(f.blocks);
    const meta = (name: string) => lines.find((l) => l.toLowerCase().startsWith(`${name}:`))?.slice(name.length + 1).trim();
    const sectionKey = isSharedPage(url) || meta("section key") ? sectionSlug(meta("section key") || f.title) : undefined;
    const item: NewsItem = { url, subject: subjectOf(meta("subject"), url), title: f.title.slice(0, 300), ...factsOf(lines.filter((l) => !META.test(l))), ...(sectionKey ? { kind: "brief" as const, sectionKey } : { kind: "main" as const }), from: "sheet" };
    if (on && on !== date) return void refused.push("the link has another date");
    if (!f.title || sectionKey === "") return void refused.push("the section has no usable heading");
    if (!item.facts.length) return void refused.push("the section has no text");
    if (seen.has(storyKey(item))) return void refused.push("the same story is in the briefing twice");
    seen.add(storyKey(item));
    stories.push({ story: n + 1, item });
  });
  for (const [key, url] of listed) if (linkDate(url) === date && !touched.has(key)) refused.push("a listed article has no matching section");
  if (!stories.length) return { unmatched: true };
  return { publishedOn: date, supplied: stories.length + refused.length, stories, refused: refused.map((reason) => ({ story: 0, reason })) };
}

/** Paragraphs and list items. A new line that starts with a label, such as "Q:", stays separate. */
function linesOf(blocks: Block[]): string[] {
  return blocks.flatMap(texts).flatMap((t) => {
    const out: string[] = [];
    for (const l of t.split("\n").map(words).filter(Boolean)) {
      if (!out.length || META.test(l) || META.test(out.at(-1)!) || QUESTION.test(l) || ANSWER.test(l)) out.push(l); else out[out.length - 1] += ` ${l}`;
    }
    return out;
  });
}

/** Questions and answers only when the whole text is written that way. Otherwise the supplied sentences, as they are. */
function factsOf(lines: string[]): Pick<NewsItem, "facts" | "asks"> {
  const asks: string[] = [], facts: string[] = [];
  let tidy = lines.length > 0 && QUESTION.test(lines[0]);
  for (const l of lines) {
    if (QUESTION.test(l)) { if (asks.length !== facts.length) tidy = false; asks.push(l.replace(QUESTION, "")); }
    else if (ANSWER.test(l) && facts.length < asks.length) facts.push(l.replace(ANSWER, ""));
    else if (facts.length && facts.length === asks.length) facts[facts.length - 1] += `\n${l}`;
    else tidy = false;
  }
  return tidy && asks.length === facts.length ? { facts, asks: asks.map((text, n) => ({ factId: `Q${n + 1}`, text })) } : { facts: lines };
}

/** The subject written in the briefing, or the article's own Vision IAS category. Anything else is Other. */
function subjectOf(written: string | undefined, url: string): NewsSubject {
  const named = SUBJECTS.find((s) => s.toLowerCase() === written?.toLowerCase().replace(/[^a-z]/g, ""));
  if (named || written) return named ?? "Other";
  const part = /\/\d{4}-\d{2}-\d{2}\/([a-z-]+)\/./.exec(new URL(url).pathname)?.[1] ?? "";
  return ({ "polity-and-governance": "Polity", polity: "Polity", economy: "Economics", economics: "Economics", environment: "Environment", geography: "Geography", history: "History" } as Record<string, NewsSubject>)[part] ?? "Other";
}
