// The private import tool. Without --live or --store-local it only measures.
//   npm run cloud:dry-run                       synthetic set, sizes only
//   npm run cloud:dry-run -- --real             your papers as already read by the app: counts and sizes only
//   npm run cloud:dry-run -- --real --originals the same, including the original PDFs
//   npm run cloud:import                        real papers and progress to your own Cloudflare storage. Run again to continue.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { getPlatformProxy } from "wrangler";
import { buildBundle, cachedBundle, type SourceBundle } from "../cloud/bundle.ts";
import { requireLockedSite, withRemote } from "../cloud/remote.ts";
import { activateImport, carryToday, carryTotals, planImport, stageImport, storedValues, type LocalSlot, type Plan, type Target } from "../cloud/store.ts";
import { createPaperLibrary } from "../server/papers/library.ts";
import { dayInZone } from "../shared/calendar.ts";
import { syntheticBundle } from "../tests/helpers/synthetic.ts";

const FLAGS = ["--real", "--originals", "--store-local", "--live"];
const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const unknown = args.filter((a) => !FLAGS.includes(a));
if (unknown.length) throw new Error(`Unknown option ${unknown[0]}.`);
if (has("--real") && has("--store-local")) throw new Error("The local preview uses synthetic papers only.");
if (has("--live") && !has("--real")) throw new Error("Only your real papers can be sent. Use npm run cloud:import.");

const dataDir = path.resolve(process.env.UPSC_DATA_DIR ?? path.join(os.homedir(), "UPSC-2027-data"));
const cache = path.join(dataDir, "import-cache"); // private scans, removed when the import is complete
const work = fs.mkdtempSync(path.join(os.tmpdir(), "upsc-import-")); // private to this user; deleted below
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
try {
  const bundle = has("--real") ? await realBundle() : await syntheticBundle(work, { originals: has("--originals") });
  if (!has("--live")) show(planImport(bundle), bundle);
  if (has("--store-local")) {
    const proxy = await getPlatformProxy<Target & Record<string, unknown>>({ configPath: "wrangler.local.jsonc", persist: { path: ".wrangler/preview/v3" }, remoteBindings: false });
    try {
      const { remaining } = await stageImport(proxy.env, bundle);
      if (remaining) throw new Error(`${remaining} values are left for another day.`);
      await activateImport(proxy.env, bundle.version);
      console.log("Synthetic papers are active in the local preview.");
    } finally { await proxy.dispose(); }
  }
  if (has("--live")) await withRemote(async (env) => {
    await requireLockedSite(env, process.env.UPSC_SITE ?? "");
    show(planImport(bundle, await storedValues(env)), bundle);
    const { remaining } = await stageImport(env, bundle);
    if (remaining) return console.log(`Paused at the free daily limit. ${remaining} values are left. The site still uses its current papers.\nRun the same command after 5:30 am India time tomorrow.`);
    await activateImport(env, bundle.version);
    console.log("All values were read back and match. Your papers are active.");
    console.log(await carryProgress(env));
    fs.rmSync(cache, { recursive: true, force: true });
  });
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

function show(plan: Plan, b: SourceBundle) {
  console.log([
    `Source: ${has("--real") ? "your papers" : "SYNTHETIC TEST DATA"}`,
    `Questions: ${plan.items}, of which ${plan.scored} have an official key`,
    `Mains references: ${b.mains.length}. Scans for reading: ${plan.readingScans}`,
    `KV: ${plan.values} values, ${b.pieces.filter((p) => p.original).length} of them pieces of originals. Scans ${mb(plan.scanBytes)}, original PDFs ${mb(plan.originalBytes)} (${plan.originalBytes} bytes)`,
    `KV in use after this import: ${mb(plan.totalBytes)}. Still to write: ${plan.newValues} values`,
    `Database: about ${mb(plan.databaseBytes)}`,
    `Free daily KV writes: ${plan.writeDays} day(s) needed`,
    plan.fits ? "Fits the free limits." : `DOES NOT FIT. ${plan.problems.join(" ")}${plan.fitsWithoutOriginals ? " It fits without the original PDFs." : ""}`,
  ].join("\n"));
}

/** Uses the questions the app has already read. It never starts OCR. */
async function realBundle(): Promise<SourceBundle> {
  const folder = process.env.PYQ_DIR || path.join(os.homedir(), "UPSC-Materials", "PYQs");
  const library = createPaperLibrary({ folder, dataDir });
  try {
    await library.ready();
    const unread = library.intake!.view().rows.filter((r) => r.status === "not-read").length;
    if (unread && has("--live")) throw new Error(`${unread} papers have not been read yet. Run npm run papers:read first.`);
    if (unread) console.log(`Note: ${unread} papers have not been read yet, so the counts below are too small.`);
    const originals: Record<string, string> = {};
    if (has("--originals")) {
      const { identify } = await import("../pyq-adapter/source.mjs");
      Object.assign(originals, (await identify(folder)).found);
    }
    const inputs = [path.join(dataDir, "source-index.json"), path.join(dataDir, "papers.json"),
      // The question lists and official answers of the adapter: a correction must never be hidden by an older cache.
      ...["quiz", "geography", "geography-links", "pages"].map((f) => path.resolve(`pyq-adapter/${f}.json`)), ...Object.values(originals)];
    return await cachedBundle(cache, inputs, originals, (workDir) => buildBundle({ library, workDir, originals }));
  } finally { await library.close(); }
}

/** A consistent, checked copy of the laptop database is the only thing read. It stays beside the original as a backup. */
async function carryProgress(env: Target): Promise<string> {
  const file = path.join(dataDir, "app.sqlite");
  if (!fs.existsSync(file)) return "No earlier progress to bring over.";
  const backups = path.join(dataDir, "backups");
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  const copy = path.join(backups, `app-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
  const live = new Database(file, { readonly: true });
  try { await live.backup(copy); } finally { live.close(); }
  const db = new Database(copy);
  try {
    if (db.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("The backup of your progress is damaged. No progress was copied.");
    const today = dayInZone(new Date(), "Asia/Kolkata");
    const t = db.prepare("SELECT shown, attempted, scored, correct, pool_cursor AS poolCursor FROM totals WHERE id = 1").get() as Parameters<typeof carryTotals>[1];
    // Questions opened on an earlier day move the rotation on, as they would at midnight.
    t.poolCursor += (db.prepare("SELECT COUNT(*) n FROM quiz_slot WHERE day < ? AND revealed_at IS NOT NULL").get(today) as { n: number }).n;
    const slots = db.prepare("SELECT slot, item_id AS itemId, revealed_at AS revealedAt, choice, verdict, correct_choice AS correctChoice, answered_at AS answeredAt FROM quiz_slot WHERE day = ? ORDER BY slot").all(today) as LocalSlot[];
    const opened = slots.some((s) => s.revealedAt);
    if (!(await carryTotals(env, t))) return "Progress was already brought over, or the site is already in use. Nothing was changed on either side.";
    const day = opened ? await carryToday(env, today, slots) : true;
    const now = await env.DB.prepare("SELECT shown, attempted, scored, correct, pool_cursor AS poolCursor FROM totals WHERE id = 1").first();
    const same = JSON.stringify(now) === JSON.stringify(t);
    return `Progress ${same ? "matches the laptop" : "DOES NOT MATCH the laptop"}. ${opened ? (day ? "Today’s set continues where you stopped." : "Today’s set could not be continued; a new set starts from the next question.") : "No question was open today."}`;
  } finally { db.close(); }
}
