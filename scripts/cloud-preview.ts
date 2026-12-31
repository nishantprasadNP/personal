// `npm run cloud:preview`: the Cloudflare version on this computer, with synthetic papers. Needs no account or sign-in.
import { spawn, spawnSync } from "node:child_process";

const CONFIG = ["-c", "wrangler.local.jsonc", "--persist-to", ".wrangler/preview"];
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" };
const run = (command: string, args: string[]) => {
  const { status } = spawnSync(command, args, { stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
};
run("npx", ["vite", "build"]);
run("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local", ...CONFIG]);
run("npx", ["tsx", "scripts/cloud-import.ts", "--store-local"]);
const port = process.env.PORT ?? "8787";
const child = spawn("npx", ["wrangler", "dev", "--local", "--ip", "127.0.0.1", "--port", port, "--show-interactive-dev-session=false", ...CONFIG], { stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
