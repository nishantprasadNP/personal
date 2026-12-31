// `npm run papers:read`: the same local reading as the "Read papers" button, without a browser. Prints counts only.
import os from "node:os";
import path from "node:path";
import { createPaperLibrary } from "../server/papers/library.ts";

const folder = process.env.PYQ_DIR || path.join(os.homedir(), "UPSC-Materials", "PYQs");
const dataDir = path.resolve(process.env.UPSC_DATA_DIR ?? path.join(os.homedir(), "UPSC-2027-data"));
const library = createPaperLibrary({ folder, dataDir });
await library.ready();
const intake = library.intake!;
const show = () => { const { job } = intake.view(); console.log(`progress ${job.done} of about ${job.total} pages`); };
const stop = () => void intake.stop(); // finished papers are kept
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
intake.start();
const timer = setInterval(show, 60_000);
await intake.idle();
clearInterval(timer);
const { rows, job } = intake.view();
const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f);
const sum = (list: typeof rows) => list.reduce((n, r) => n + r.questions, 0);
console.log(JSON.stringify({
  unread: count((r) => r.status === "not-read").length, failed: job.failed,
  prelimsQuestions: sum(count((r) => r.stage === "Prelims")), mainsQuestions: sum(count((r) => r.stage === "Mains")),
  status: library.status().connected ? "connected" : "not connected",
}));
await library.close();
process.exit(0);
