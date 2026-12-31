// `npm run cloud:owner`: connect the site to your Cloudflare Access sign-in, after you have turned Access on in the dashboard.
// It reads the public sign-in address, asks for your email here in the Terminal, and stores three Worker secrets.
import { spawnSync } from "node:child_process";
import readline from "node:readline/promises";

const site = process.env.UPSC_SITE ?? "";
if (!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(site)) throw new Error("Set UPSC_SITE to the site address first.");
const res = await fetch(`${site}/api/progress`, { redirect: "manual" });
const login = res.headers.get("location");
const url = login ? new URL(login) : null;
const audience = url?.searchParams.get("kid") ?? "";
if (res.status !== 302 || !url || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(url.host) || !/^[0-9a-f]{64}$/.test(audience)) {
  console.log("Cloudflare Access is not on for this site yet. Turn it on in the dashboard for All traffic, wait a minute, and run this again.");
  process.exit(1);
}
const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
const email = (await ask.question("Your sign-in email (the same one as in the Access policy): ")).trim();
ask.close();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That is not an email address. Nothing was changed.");
const { status } = spawnSync("npx", ["wrangler", "secret", "bulk"], {
  input: JSON.stringify({ ACCESS_TEAM_DOMAIN: `https://${url.host}`, ACCESS_AUD: audience, OWNER_EMAIL: email }), stdio: ["pipe", "ignore", "inherit"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
console.log(status === 0 ? "Done. Open the site and sign in with that email." : "The settings could not be saved. The site stays locked.");
process.exit(status ?? 1);
