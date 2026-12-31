import { describe, expect, it } from "vitest";
import { importBook, type BookBundle } from "../../cloud/store.ts";
import type { NotesState } from "../../shared/studyTypes.ts";
import { DAY1, DAY2 } from "./harness.ts";
import { workerSuite } from "./suite.ts";

const { w, sets, load, state, totals } = workerSuite();
const at = (time: string, day = DAY1) => w.now(`${day}T${time}+05:30`);
const ai = (reply: unknown, key = "test-ai-reply") => w.target.MATERIALS.put(key, JSON.stringify(reply));

const PAGE = "TEST PAGE. Label K means blue. Label R means red. Label K was first used in 1950.";
async function book(topic: string, subject: string, ref = "test-book"): Promise<BookBundle> {
  const scan = sets.bundle.pieces[0]; // any small stored image will do as a page
  return {
    ref, title: "TEST BOOK", edition: "TEST EDITION", subject, unread: 0, read: sets.bundle.read, pieces: [scan],
    pages: [{ page: 1, label: null, text: "An unrelated chapter about nothing", asset: scan.sha256 }, { page: 2, label: "1", text: `${topic}. ${PAGE}`, asset: scan.sha256 }],
  };
}
const good = {
  status: "ok", mains: null, context: [],
  core: [{ text: "Label K means blue.", pageToken: "T1", supportSpan: "Label K means blue." }, { text: "Label R means red.", pageToken: "T1", supportSpan: "Label R means red" }],
};
const prepareAll = async () => { for (let n = 0; n < 12; n++) if (!((await (await w.post("/api/notes/prepare", {})).json()) as { more: boolean }).more) break; };

describe("book notes", () => {
  it("makes no AI call without a book, and never opens a question", async () => {
    await load(sets.bundle);
    at("10:00:00");
    const notes = await w.json("/api/notes") as NotesState;
    expect(notes.books).toEqual([]);
    expect(notes.topics.length).toBeGreaterThan(0);
    expect(JSON.stringify(notes)).not.toMatch(/focus|correct|keyUrl|"choice"/);
    await prepareAll();
    expect(await w.target.MATERIALS.get("test-ai-input")).toBeNull();
    expect(await state()).toMatchObject({ status: "ready" });
    expect(await totals()).toMatchObject({ shown: 0 });
  });

  it("shows only claims backed by a real page, opens that page, and clears at midnight", async () => {
    await load(sets.bundle);
    at("10:00:00");
    const [first] = (await w.json("/api/notes") as NotesState).topics;
    await importBook(w.target, await book(first.topic, first.subject));
    await ai({ ...good, core: [...good.core, { text: "Label Z means green.", pageToken: "T9", supportSpan: "Label Z means green" }, { text: "Label K was first used in 1951.", pageToken: "T1", supportSpan: "Label K was first used in 1950" }],
      context: [{ text: "Label Z means green.", pageToken: "T1", supportSpan: "Label Z means green" }, { text: "See https://evil.example for blue labels.", pageToken: "T1", supportSpan: "Label K means blue" }],
      mains: { text: "Label K means blue.", pageToken: "T1", supportSpan: "a made-up quote here" } });
    await prepareAll();
    const notes = await w.json("/api/notes") as NotesState;
    const note = notes.topics.find((t) => t.key === first.key)!;
    expect(note).toMatchObject({ status: "ready", context: [], mains: null });
    expect(note.core.map((c) => c.text)).toEqual(["Label K means blue.", "Label R means red."]);
    expect(note.core[0].cite).toEqual({ book: "test-book", title: "TEST BOOK", edition: "TEST EDITION", page: 2, label: "1" });
    expect((await w.get("/api/books/test-book/2")).status).toBe(200);
    expect((await w.get("/api/books/test-book/3")).status).toBe(404);
    expect(notes.topics.filter((t) => t.status === "ready" && t.key !== first.key && t.subject !== first.subject)).toEqual([]);
    const sent = (await w.target.MATERIALS.get("test-ai-input"))!;
    expect(JSON.parse(sent).messages[1].content).not.toMatch(/focus|correct|unrelated chapter|"shown"|owner/);
    // After the answer, the question points to the note.
    await w.reveal(1);
    expect(await w.json(`/api/quiz/note/${DAY1}/1`)).toEqual({ topic: null });
    await w.answer(1);
    expect(await w.json(`/api/quiz/note/${DAY1}/1`)).toEqual({ topic: first.topic });
    expect(await (await w.post("/api/books/search", { q: 'label" OR zebra' })).json()).toMatchObject([]);
    expect(await (await w.post("/api/books/search", { q: "red label" })).json()).toMatchObject([{ cite: { page: 2 } }]);
    at("00:00:01", DAY2);
    await w.json("/api/notes");
    expect(await w.target.DB.prepare("SELECT COUNT(*) n FROM note WHERE day < ?").bind(DAY2).first()).toEqual({ n: 0 });
  });

  it("says so when support is thin or the free AI allowance is used up", async () => {
    await load(sets.bundle);
    at("10:00:00");
    const [first] = (await w.json("/api/notes") as NotesState).topics;
    await importBook(w.target, await book(first.topic, first.subject));
    const status = async () => (await w.json("/api/notes") as NotesState).topics.find((t) => t.key === first.key)!.status;
    for (let n = 0; n < 3; n++) await w.post("/api/notes/prepare", {}, { "x-test-ai": "quota" });
    expect(await status()).toBe("unavailable");
    const calls = async () => (await w.target.DB.prepare("SELECT calls FROM ai_day").first<{ calls: number }>())!.calls;
    const before = await calls();
    await prepareAll();
    expect(await calls()).toBeLessThanOrEqual(before + 9); // the failed topic is not tried again at once
    await ai({ ...good, core: good.core.slice(0, 1) });
    at("10:31:00");
    await prepareAll();
    expect(await status()).toBe("insufficient");
    expect(await w.json("/api/quiz")).toMatchObject({ status: "ready" });
  });
});
