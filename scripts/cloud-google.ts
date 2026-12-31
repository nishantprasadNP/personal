// `npm run cloud:google -- "/path/to/key.json"`: store the dedicated Google service account key as two Worker secrets.
// It reads the file Google gave you, checks it, and passes it straight to Cloudflare. Nothing in it is printed or copied.
import { spawnSync } from "node:child_process";
import { createPrivateKey } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const stop = (why: string): never => { console.log(`${why} Nothing was changed.`); process.exit(1); };
const file = process.argv[2];
if (!file || !fs.existsSync(file)) stop('Give the path of the downloaded key: npm run cloud:google -- "/Users/you/Downloads/key.json".');
if (!path.relative(process.cwd(), fs.realpathSync(file)).startsWith("..")) stop("Keep the key file outside the project folder.");
let key: { type?: string; client_email?: string; private_key?: string } = {};
try { key = JSON.parse(fs.readFileSync(file, "utf8")); createPrivateKey(key.private_key ?? ""); } catch { stop("That file is not a Google service account key."); }
if (key.type !== "service_account" || !/^upsc-sheets-reader[a-z0-9-]*@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(key.client_email ?? "")) stop("That is not the upsc-sheets-reader service account key.");
const { status } = spawnSync("npx", ["wrangler", "secret", "bulk"], {
  input: JSON.stringify({ GOOGLE_SERVICE_ACCOUNT_EMAIL: key.client_email, GOOGLE_PRIVATE_KEY: key.private_key }), stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
console.log(status === 0 ? "Done. Both secrets are stored in Cloudflare. Now delete the downloaded key file and empty the Trash." : "Cloudflare did not accept the settings. Run `npx wrangler whoami` to check you are signed in, then try again.");
process.exit(status ?? 1);
