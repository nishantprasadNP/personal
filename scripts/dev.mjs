// `npm run dev`: starts the API (127.0.0.1:4317) and Vite (127.0.0.1:5173) together.
import { spawn } from "node:child_process";

const run = (args) => spawn("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
const children = [run(["tsx", "watch", "server/index.ts", "--api-only"]), run(["vite"])];
const stop = () => children.forEach((c) => c.kill());
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
children.forEach((c) => c.on("exit", (code) => { stop(); process.exitCode = code ?? 0; }));
