// `npm run cloud:pilot`: a small live check of KV, D1 and Workers AI with invented facts only. Uses a little of the free allowance.
import { withRemote } from "../cloud/remote.ts";
import { askJson, neurons } from "../worker/ai.ts";
import * as news from "../worker/news.ts";
import * as notes from "../worker/notes.ts";

const cite = { book: "pilot", title: "INVENTED", edition: "INVENTED", page: 1, label: null };
const text = "On the invented island of Zorba, a blue flag means that the harbour is open. A red flag means that the harbour is closed. " +
  "The harbour council, which has twelve members, decides the colour of the flag each morning. During a storm the council always raises the red flag, even when ships are waiting.";
const items = [{ url: "https://visionias.in/current-affairs/invented", subject: "Polity" as const, title: "Invented island of Zorba changes its harbour council",
  facts: ["The invented island of Zorba has a harbour council with twelve members.", "The council decides each morning whether the harbour is open or closed.", "From January 2027 the council must publish its decision on a public notice board."] }];

await withRemote(async (env) => {
  const key = `pilot/${crypto.randomUUID()}`;
  await env.MATERIALS.put(key, "invented", { expirationTtl: 60 });
  console.log(`KV write and read: ${(await env.MATERIALS.get(key)) === "invented" ? "pass" : "not readable yet"}`);
  await env.MATERIALS.delete(key);
  console.log(`D1: ${(await env.DB.prepare("SELECT COUNT(*) n FROM totals").first<{ n: number }>())?.n === 1 ? "pass" : "fail"}`);
  const run = async (name: string, ask: () => Promise<unknown>) => {
    try { console.log(name, JSON.stringify(await ask())); } catch (e) { console.log(name, "FAILED", (e as Error).constructor.name); }
  };
  const passages = [{ token: "T1", text, cite }];
  await Promise.all([
    run("Note, supported:", async () => {
      const raw = await askJson(env, new Date(), notes.INSTRUCTION, { concept: "Harbour flags", subject: "Polity", pyq: [], mainsReference: null, passages: [{ pageToken: "T1", text }] }, notes.SCHEMA, 700);
      return { model: raw, kept: notes.checkNote(raw, passages, false) };
    }),
    run("Note, not covered:", async () => {
      const raw = await askJson(env, new Date(), notes.INSTRUCTION, { concept: "Monsoon winds", subject: "Geography", pyq: [], mainsReference: null, passages: [{ pageToken: "T1", text }] }, notes.SCHEMA, 700);
      return { model: raw, kept: notes.checkNote(raw, passages, false) };
    }),
    run("Discussion:", async () => {
      const raw = await askJson(env, new Date(), news.INSTRUCTION, { publishedOn: "2026-12-28", title: items[0].title, facts: news.factsOf(items) }, news.SCHEMA, 1100);
      return { model: raw, kept: news.checkBrief(raw, items) };
    }),
  ]);
  const use = await env.DB.prepare("SELECT calls, tokens_in, tokens_out FROM ai_day ORDER BY day DESC LIMIT 1").first<{ calls: number; tokens_in: number; tokens_out: number }>();
  console.log(`AI today: ${use?.calls} calls, about ${use && neurons(use)} of 10,000 free neurons`);
});
