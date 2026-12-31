import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";
import type { Env } from "../worker/env.ts";

/**
 * The owner's real D1, KV and Workers AI, through the existing Wrangler sign-in. No upload address is created.
 * The remote switch exists only in a temporary copy of the settings, so normal local commands cannot reach real data.
 */
export async function withRemote<T>(use: (env: Env) => Promise<T>): Promise<T> {
  const settings = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, ""));
  if (/set-in-step-b/.test(JSON.stringify(settings))) throw new Error("The Cloudflare database and storage do not exist yet.");
  const remote = (list: object[]) => list.map((b) => ({ ...b, remote: true }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upsc-remote-"));
  const configPath = path.join(dir, "wrangler.json");
  fs.writeFileSync(configPath, JSON.stringify({
    name: `${settings.name}-import`, compatibility_date: settings.compatibility_date, send_metrics: false,
    d1_databases: remote(settings.d1_databases.map(({ migrations_dir: _m, ...d }: { migrations_dir?: string }) => d)), kv_namespaces: remote(settings.kv_namespaces), ai: { ...settings.ai, remote: true },
  }), { mode: 0o600 });
  const proxy = await getPlatformProxy<Env & Record<string, unknown>>({ configPath, persist: false, remoteBindings: true });
  try { return await use(proxy.env); } finally {
    await proxy.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Real data moves only after the owner has signed in through Access and a stranger has been turned away. */
export async function requireLockedSite(env: Env, site: string): Promise<void> {
  if (!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(site)) throw new Error("Set UPSC_SITE to the site address, for example https://upsc-2027.<name>.workers.dev");
  for (const page of ["/", "/api/progress", "/api/papers/references/0", "/index.html"]) {
    const res = await fetch(site + page, { redirect: "manual" });
    const to = res.headers.get("location") ?? "";
    if (res.status !== 302 || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com\//.test(to)) throw new Error("Cloudflare Access is not protecting the site yet. Nothing was sent.");
  }
  const row = await env.DB.prepare("SELECT owner_seen_at FROM app_state WHERE id = 1").first<{ owner_seen_at: string | null }>();
  if (!row?.owner_seen_at) throw new Error("Open the site once and sign in as the owner first. Nothing was sent.");
}
