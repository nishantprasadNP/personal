import { describe, expect, it } from "vitest";
import { sectionSlug, storyKey } from "../shared/stories.ts";
import { MAX_BYTES, readEdition } from "../worker/news.ts";
import { storiesFrom } from "../worker/stories.ts";
import { bigBriefing } from "./helpers/bigBriefing.ts";
import { brief, edition, story } from "./helpers/edition.ts";
import { BODY, LINK } from "./helpers/fakeSheet.ts";

const DAY = "2026-12-30";
const { body, links, mains, shared } = bigBriefing(DAY);
const from = (b: string, l = links, day = DAY) => { const r = storiesFrom(b, l.split("\n"), day); return "unmatched" in r ? null : r; };

describe("separate stories in one sheet row", () => {
  it("finds 5 main stories and 9 named briefs on 6 links, and nothing from older topics or the quiz", () => {
    const r = from(body)!;
    expect(r).toMatchObject({ publishedOn: DAY, supplied: 14, refused: [] });
    const items = r.stories.map((s) => s.item);
    expect([items.length, new Set(items.map(storyKey)).size, new Set(items.map((i) => i.url)).size, items.filter((i) => i.kind === "brief").length]).toEqual([14, 14, 6, 9]);
    expect(items.map((i) => i.subject).slice(0, 7)).toEqual(["Environment", "Economics", "Polity", "Other", "Other", "Other", "Geography"]);
    expect(items[5]).toMatchObject({ title: "GDP back series", sectionKey: "gdp-back-series", url: shared, facts: ["A single made-up sentence number 1."] });
    expect(items[1]).toMatchObject({ title: "FIXTURE main 2", url: mains[1], facts: ["The FIXTURE body 2 met.", "It has 20 members.", "It is only a test."] });
    expect(items[1].asks).toBeUndefined();
  });
  it("keeps written questions and answers, and never makes any up", () => {
    const qa = `Edition date: ${DAY}\n\n## FIXTURE one\n\nQ: What is it?\nA: A made-up body.\n\nAsha: Who runs it?\nKabir: Nobody.\n\nSource: ${mains[0]}`;
    expect(from(qa, mains[0])!.stories[0].item).toMatchObject({ facts: ["A made-up body.", "Nobody."], asks: [{ text: "What is it?" }, { text: "Who runs it?" }] });
    expect(from(qa.replace("Q: What", "Intro. What"), mains[0])!.stories[0].item.asks).toBeUndefined();
  });
  it("leaves unclear text alone: no headings, no links in sections, only column C, or no single edition date", () => {
    const [a, b] = mains;
    for (const [text, l] of [[BODY, LINK], ["Plain text about many things.", links], [`${a}\n${b}\n\nBoth in one paragraph.`, links], [`# News\n\n## One\n\nText.\n\n## Two\n\nText.\n\n## Sources\n\n- ${a}\n- ${b}`, links],
      [`## One\n\nText. ${a}\n\n## Two\n\nText. ${b.replace(DAY, "2026-12-29")}`, `${a}\n${b.replace(DAY, "2026-12-29")}`], [body.replace(DAY, "2026-12-29"), links], [`## Also in news\n\n- First thing.\n- Second thing. ${shared}`, links], [`## One\n\nText. https://visionias.in/current-affairs/news-today/${DAY}/not-in-column-c`, links]]) expect(from(text, l), text.slice(0, 60)).toBeNull();
    expect(from(body, links, "2026-12-29")).toBeNull(); // from the future
  });
  it("counts what it cannot match, and keeps the rest", () => {
    const r = from(bigBriefing(DAY, { broken: true }).body)!;
    expect(r.stories).toHaveLength(13);
    expect(r.refused.map((x) => x.reason).sort()).toEqual(["a listed article has no matching section", "no listed article link in the section"]);
    const twice = from(`${body}\n\n## Also in News\n\n### GDP back series\n\nAgain. ${shared}`)!;
    expect([twice.stories.length, twice.refused[0].reason]).toEqual([14, "the same story is in the briefing twice"]);
  });
  it("makes the same key from a heading as the private import uses", () => {
    expect(["GDP back series", "FIXTURE Agreement and Zorba’s 2035 targets", "**Café** & co."].map(sectionSlug)).toEqual(["gdp-back-series", "fixture-agreement-and-zorbas-2035-targets", "cafe-co"]);
  });
  it("stays quick on a full cell", () => {
    const long = Array.from({ length: 400 }, (_, n) => `## FIXTURE ${n}\n\n${"word ".repeat(10)}${shared}`).join("\n\n");
    const t = Date.now();
    expect(from(long)!.stories).toHaveLength(400);
    for (const s of ["## ", "Q: ", "1 ", "## a\n", "today's "]) from(s.repeat(50_000 / s.length));
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe("the private edition file", () => {
  it("takes any number of stories, with several named briefs on one page", () => {
    const many = edition(DAY, ...Array.from({ length: 25 }, (_, n) => (n < 10 ? story(n + 1, DAY) : brief(n + 1, DAY))));
    expect(readEdition(many)).toMatchObject({ supplied: 25, refused: [] });
    expect(new Set(readEdition(many).stories.map((s) => storyKey(s.item))).size).toBe(25);
    expect(MAX_BYTES).toBeLessThan(2_000_000);
  });
  it("refuses a page without a section, a repeated section and mixed-up kinds", () => {
    for (const bad of [brief(1, DAY, { sectionKey: undefined }), brief(1, DAY, { kind: "main" }), brief(1, DAY, { kind: "main", sectionKey: undefined }), story(1, DAY, { sectionKey: "x" }), brief(1, DAY, { sectionKey: "Not A Key" }), brief(2, DAY)]) {
      expect(readEdition(edition(DAY, JSON.parse(JSON.stringify(brief(2, DAY))), JSON.parse(JSON.stringify(bad)))).refused, JSON.stringify(bad)).toMatchObject([{ story: 2 }]);
    }
    expect(() => readEdition(edition(DAY))).toThrow();
  });
});
