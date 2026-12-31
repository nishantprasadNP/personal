// The question bank in UPSC_Bank. Reads the pack and the private review file, and adds only what is missing.
//   npm run bank:import              counts only: compares with the live site and writes nothing
//   npm run bank:import -- --live    adds the missing scans and rows to your own Cloudflare storage. Safe to run again.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { importBank, planBank, readBank, type BankReview } from "../cloud/bank.ts";
import { requireLockedSite, withRemote } from "../cloud/remote.ts";

const args = process.argv.slice(2), live = args.includes("--live");
if (args.some((a) => a !== "--live")) throw new Error("Only --live is understood.");
const reviewDir = path.join(path.resolve(process.env.UPSC_DATA_DIR ?? path.join(os.homedir(), "UPSC-2027-data")), "bank");
const review = JSON.parse(fs.readFileSync(path.join(reviewDir, "review.json"), "utf8")) as BankReview;
const bank = await readBank(path.resolve("UPSC_Bank"), review, reviewDir);
await withRemote(async (env) => {
  const p = await planBank(env, bank);
  console.log(`Rows (papers, scans, questions, answers, links): stored ${p.have.join(", ")}; checked pack ${p.want.join(", ")}`);
  console.log(`Scans to add: ${p.newValues}, ${(p.newBytes / 1e6).toFixed(1)} MB. Storage after: ${(p.totalBytes / 1e6).toFixed(1)} MB of 1000 MB. ${p.fits ? "Fits the free limits." : "DOES NOT FIT."}`);
  if (!live) return console.log("Nothing was written.");
  await requireLockedSite(env, process.env.UPSC_SITE ?? "");
  const { remaining, added } = await importBank(env, bank);
  console.log(remaining ? `Paused at the free daily limit. ${remaining} scans are left; scoring is unchanged. Run again after 5:30 am India time.` : `Done. ${added} rows added, and everything was read back and matches.`);
});
