import { describe, expect, it } from "vitest";
import type { NewsState } from "../../shared/studyTypes.ts";
import { createNews } from "../../worker/news.ts";
import type { Env } from "../../worker/env.ts";
import { brief as short, edition, story } from "../helpers/edition.ts";
import { DAY1, DAY2 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w } = workerSuite();
const at = (time: string, day = DAY1) => w.now(`${day}T${time}+05:30`);
const ai = (reply: unknown, key = "test-ai-reply") => w.target.MATERIALS.put(key, JSON.stringify(reply));

describe("current affairs", () => {
  const item = { url: "https://visionias.in/current-affairs/test/2026-12-28/polity/test-item", publishedOn: DAY1, subject: "Polity", title: "TEST village assembly", facts: ["The TEST assembly has 40 members.", "The TEST assembly checks local plans."], ownWords: true };
  const save = (over: object = {}) => w.post("/api/news", { ...item, ...over });
  const brief = { status: "ok", headline: "TEST village assembly", prelims: { text: "The TEST assembly has 40 members.", factIds: ["F1"] }, mains: { text: "Assemblies will transform India by 2030.", factIds: ["F2"] }, turns: [
    { speaker: "Asha", text: "How many members are there?", factIds: [] }, { speaker: "Kabir", text: "The TEST assembly has 40 members.", factIds: ["F1"] },
    { speaker: "Kabir", text: "It has 90 members in the TEST assembly.", factIds: ["F1"] }, { speaker: "Kabir", text: "The assembly checks local plans, as stated in fact F2.", factIds: ["F2"] }, { speaker: "Kabir", text: "The assembly checks plans.", factIds: ["F9"] } ] };
  it("accepts only an owner summary with a Vision IAS link", async () => {
    at("10:00:00");
    expect(await w.json("/api/news")).toEqual({ edition: null });
    for (const bad of [{ url: "https://evil.example/current-affairs/x" }, { url: "https://visionias.in.evil.example/current-affairs/x" }, { url: "http://visionias.in/current-affairs/x" }, { url: "https://a@visionias.in/current-affairs/x" }, { url: "https://visionias.in/other/x" },
      { ownWords: false }, { facts: [] }, { facts: ["<script>alert(1)</script> text"] }, { publishedOn: DAY2 }, { publishedOn: "2026-13-01" }, { subject: "Sports" }]) expect((await save(bad)).status, JSON.stringify(bad)).toBe(400);
    expect(await w.json("/api/news")).toEqual({ edition: null });
  });
  it("keeps one edition, checks every line, and keeps the real date when it is old", async () => {
    at("10:00:00");
    await save();
    await ai(brief, "test-news-reply");
    const news = { "x-test-ai": "news" };
    expect(await (await w.post("/api/news/prepare", {}, news)).json()).toEqual({ result: "ready" });
    expect(await (await w.post("/api/news/prepare", {}, news)).json()).toEqual({ result: "unchanged" });
    await save(); // the same item twice
    const { edition } = await w.json("/api/news") as Extract<NewsState, { edition: object }>;
    expect(edition).toMatchObject({ status: "ready", isToday: true, brief: { mains: null, prelims: { factIds: ["F1"] } } });
    expect(edition!.brief!.turns.map((t) => t.text)).toEqual(["How many members are there?", "The TEST assembly has 40 members.", "The assembly checks local plans."]);
    await save({ facts: ["The TEST assembly has 41 members."] }); // a correction
    expect(await w.json("/api/news")).toMatchObject({ edition: { status: "waiting", brief: null, items: [{ facts: ["The TEST assembly has 41 members."] }] } });
    expect(await (await w.post("/api/news/prepare", {}, { "x-test-ai": "quota" })).json()).toEqual({ result: "unavailable" });
    expect((await save({ publishedOn: "2026-12-27" })).status).toBe(409);
    at("09:00:00", DAY2);
    expect(await w.json("/api/news")).toMatchObject({ edition: { isToday: false, publishedOn: DAY1 } });
  });

  const load = (raw: unknown, day = DAY1) => createNews(w.target as unknown as Env, () => new Date(`${day}T12:00:00+05:30`), "Asia/Kolkata").importEdition(raw);
  const shown = async () => ((await w.json("/api/news")) as Extract<NewsState, { edition: object }>).edition!;
  const titles = async () => (await shown()).items.map((i) => i.title);
  const [one, two, three] = [1, 2, 3].map((n) => story(n, DAY1));

  it("holds one, two and three stories, and a repeated import changes nothing", async () => {
    at("12:00:00");
    expect(await load(edition(DAY1, one))).toMatchObject({ stored: 1, added: [one.title] });
    expect(await titles()).toEqual([one.title]);
    expect(await load(edition(DAY1, one, two))).toMatchObject({ stored: 2, added: [two.title], same: [one.title] });
    expect(await load(edition(DAY1, three))).toMatchObject({ stored: 3, added: [three.title] });
    const before = await shown();
    expect(await load(edition(DAY1, one, two, three))).toMatchObject({ stored: 3, added: [], refused: [] });
    expect(await shown()).toEqual(before);
    expect(before.items.map((i) => i.url)).toEqual([one.url, two.url, three.url]);
    expect(before.items[1]).toMatchObject({ facts: two.exchanges.map((e) => e.kabir), asks: two.exchanges.map((e) => ({ factId: e.factId, text: e.asha })) });
  });
  it("refuses only the bad story, and takes it once corrected", async () => {
    at("12:00:00");
    const bad = [{ url: "https://evil.example/current-affairs/x" }, { url: `https://visionias.in/current-affairs/test/${DAY2}/item-2` }, { url: `${one.url}/?utm_source=x` }, { exchanges: one.exchanges }, { exchanges: [] },
      { exchanges: [{ factId: "S2F1", asha: "Not a question", kabir: "This is a TEST answer." }] }, { title: "<b>bold title</b>" }, { subject: "Sports" }, { extra: 1 }];
    for (const over of bad) expect((await load(edition(DAY1, one, story(2, DAY1, over), three))).refused, JSON.stringify(over)).toMatchObject([{ story: 2 }]);
    expect(await titles()).toEqual([one.title, three.title]);
    expect((await shown()).missing).toBe(1);
    expect(await load(edition(DAY1, one, two, three))).toMatchObject({ added: [two.title], refused: [], stored: 3 });
    const kept = await shown();
    expect(kept.missing).toBe(0);
    await load(edition(DAY1, story(4, DAY1, { exchanges: [] }))); // nothing usable
    expect(await shown()).toEqual({ ...kept, missing: 1 });
    await expect(load(edition(DAY1))).rejects.toThrow(); // an empty feed
    expect(await shown()).toEqual({ ...kept, missing: 1 });
  });
  it("never replaces a newer edition or a later edit, and keeps siblings when one story is corrected", async () => {
    at("12:00:00");
    await load(edition(DAY1, one, two));
    await save({ url: `https://www.visionias.in/current-affairs/test/${DAY1}/item-1/?utm_source=x`, title: "TEST corrected by hand" });
    expect(await titles()).toEqual(["TEST corrected by hand", two.title]);
    expect(await load(edition(DAY1, one, two, three))).toMatchObject({ kept: [one.title], same: [two.title], added: [three.title] });
    expect(await titles()).toEqual(["TEST corrected by hand", two.title, three.title]);
    await expect(load(edition("2026-12-27", story(1, "2026-12-27")))).rejects.toMatchObject({ code: "older-edition" });
    await expect(load(edition(DAY2, story(1, DAY2)))).rejects.toMatchObject({ code: "bad-date" });
    expect(await titles()).toHaveLength(3);
    at("12:00:00", DAY2);
    expect(await load(edition(DAY2, story(1, DAY2)), DAY2)).toMatchObject({ stored: 1 });
    expect(await shown()).toMatchObject({ publishedOn: DAY2, isToday: true });
  });
  it("still shows a rejected five-fact record from before, and the planned checks use no AI", async () => {
    const items = [{ url: `https://visionias.in/current-affairs/test/${DAY1}/old?utm_source=chatgpt.com`, subject: "Environment", title: "TEST old record", facts: [1, 2, 3, 4, 5].map((n) => `TEST old fact number ${n}.`) }];
    await w.target.DB.prepare("INSERT INTO news (id, published_on, items_json, status, tries, updated_at) VALUES (1, ?, ?, 'insufficient', 1, ?)").bind(DAY1, JSON.stringify(items), `${DAY1}T10:00:00Z`).run();
    await ai({}, "test-ai-reply");
    for (const [cron, time] of [["30 2 * * *", "08:00:00"], ["30 12 * * *", "18:00:00"]]) await w.get("/", { headers: { "x-test-cron": cron, "x-test-now": `${DAY2}T${time}+05:30` } });
    expect(await w.target.MATERIALS.get("test-ai-input")).toBeNull();
    at("18:01:00", DAY2);
    expect(await shown()).toMatchObject({ isToday: false, publishedOn: DAY1, items });
    expect(await w.json("/api/status")).toMatchObject({ jobs: expect.arrayContaining([expect.objectContaining({ job: "news-evening", result: `waiting for a new briefing, last edition ${DAY1}, stories 1` })]) });
    w.fault("d1");
    const res = await w.get("/api/news");
    w.fault(null);
    expect([res.status, (await res.json() as { error: string }).error]).toEqual([503, "limit-reached"]);
    expect(await titles()).toEqual(["TEST old record"]);
  });
  it("grows from 3 to 25 stories, keeps old records and edits, and repeats without a write", async () => {
    at("12:00:00");
    await load(edition(DAY1, one, two, three)); // saved without a kind, as before this change
    await save({ url: two.url, title: "TEST corrected by hand" });
    const before = await shown();
    const all = edition(DAY1, ...[one, two, three].map((s) => ({ ...s, kind: "main" })), ...Array.from({ length: 22 }, (_, n) => short(n + 4, DAY1)));
    expect(await load(all)).toMatchObject({ supplied: 25, stored: 25, same: [one.title, three.title], kept: [two.title], refused: [] });
    const after = await shown();
    expect(after.items.slice(0, 3)).toEqual(before.items);
    expect(after.items.at(-1)).toMatchObject({ title: "TEST brief number 25", kind: "brief", sectionKey: "test-brief-25", subject: "Other" });
    const rows = () => w.target.DB.prepare("SELECT n.revision, n.updated_at, j.ran_at FROM news n, job_run j WHERE j.job = 'stories-private'").first();
    const saved = await rows();
    expect(await load(all)).toMatchObject({ added: [], stored: 25 });
    expect(await rows()).toEqual(saved);
    // A typed correction of one short item keeps its section and its neighbours on the same page.
    const { url } = short(25, DAY1) as { url: string };
    await save({ url, title: "TEST brief number 25", subject: "Other", facts: ["A corrected TEST fact."] });
    expect((await shown()).items).toHaveLength(25);
    expect((await shown()).items.at(-1)).toMatchObject({ sectionKey: "test-brief-25", facts: ["A corrected TEST fact."] });
    await save({ url, title: "TEST a new short item", subject: "Polity" });
    expect((await shown()).items.at(-1)).toMatchObject({ kind: "brief", sectionKey: "test-a-new-short-item" });
  });
  it("loses nothing when two imports run together", async () => {
    at("12:00:00");
    const parts = [0, 1, 2].map((p) => edition(DAY1, ...[1, 2, 3].map((n) => short(p * 3 + n, DAY1))));
    await Promise.all(parts.map((p) => load(p)));
    expect(new Set(await titles()).size).toBe(9);
  });
  it("counts stories that would not fit instead of dropping them quietly", async () => {
    at("12:00:00");
    const big = (n: number) => short(n, DAY1, { exchanges: Array.from({ length: 50 }, (_, k) => ({ factId: `S${n}F${k}`, asha: "What is TEST?", kabir: "x".repeat(1500) })) });
    const r = await load(edition(DAY1, ...Array.from({ length: 15 }, (_, n) => big(n + 1)), short(16, DAY1)));
    expect([r.stored + r.refused.length, r.refused[0].reason]).toEqual([16, "the edition is too large to store"]);
    expect(await shown()).toMatchObject({ missing: r.refused.length });
  });
});
