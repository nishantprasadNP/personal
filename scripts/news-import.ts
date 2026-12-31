// Add one reviewed Vision IAS edition. It only checks the file, unless --preview or --live is given.
//   npm run news:import -- --file "/path/edition.json" [--preview | --live]
// The file is JSON, or a document holding one ```json block. Titles, facts and links are never printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { getPlatformProxy } from "wrangler";
import { requireLockedSite, withRemote } from "../cloud/remote.ts";
import { examCalendar } from "../config/exam-calendar.ts";
import { HttpError, type Env } from "../worker/env.ts";
import { createNews, readEdition } from "../worker/news.ts";

const { values: v } = parseArgs({ options: { file: { type: "string" }, preview: { type: "boolean" }, live: { type: "boolean" } } });
if (!v.file || (v.preview && v.live)) throw new Error("Needed: --file, and at most one of --preview and --live.");
const text = fs.readFileSync(v.file, "utf8");
const blocks = [...text.matchAll(/^```json\s*\n([\s\S]*?)^```/gm)].map((m) => m[1]);
if (blocks.length > 1) throw new Error("The document holds more than one JSON block.");
const input: unknown = JSON.parse(blocks[0] ?? text);
const refusals = (list: { story: number; reason: string }[]) => list.forEach((r) => console.log(`Story ${r.story} refused: ${r.reason}.`));

const checked = readEdition(input);
console.log(`Edition ${checked.publishedOn}: ${checked.supplied} supplied, ${checked.stories.length} accepted, ${checked.stories.reduce((n, s) => n + s.item.facts.length, 0)} questions and answers.`);
if (!v.preview && !v.live) refusals(checked.refused);

async function send(env: Env, where: string) {
  const old = await env.DB.prepare("SELECT * FROM news WHERE id = 1").first<{ published_on: string; revision: number; items_json: string }>();
  console.log(`Before: ${old ? `edition ${old.published_on}, revision ${old.revision}, stories ${JSON.parse(old.items_json).length}` : "no edition"}.`);
  if (old && v.live) { // a new edition takes the place of the old one, so keep a private copy first
    const dir = path.join(path.resolve(process.env.UPSC_DATA_DIR ?? path.join(os.homedir(), "UPSC-2027-data")), "backups");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `news-${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify(old), { mode: 0o600 });
    console.log("The saved edition was copied to your private backups folder.");
  }
  const r = await createNews(env, () => new Date(), examCalendar.zone).importEdition(input).catch((e) => {
    if (!(e instanceof HttpError)) throw e;
    console.log(`Nothing was changed: ${e.message}`);
    process.exitCode = 1;
  });
  if (!r) return;
  console.log(`${where}: edition ${r.publishedOn}, added ${r.added.length}, already there ${r.same.length}, kept with later edits ${r.kept.length}, refused ${r.refused.length}, stored ${r.stored}.`);
  refusals(r.refused);
}
if (v.preview) {
  const proxy = await getPlatformProxy<Env & Record<string, unknown>>({ configPath: "wrangler.local.jsonc", persist: { path: ".wrangler/preview/v3" }, remoteBindings: false });
  try { await send(proxy.env, "Local preview"); } finally { await proxy.dispose(); }
}
if (v.live) await withRemote(async (env) => {
  await requireLockedSite(env, process.env.UPSC_SITE ?? "");
  await send(env, "Live site");
});
