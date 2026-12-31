import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { examCalendar } from "../config/exam-calendar.ts";
import { systemClock } from "../shared/clock.ts";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";
import { createPaperLibrary } from "./papers/library.ts";
import { folderSource } from "./quiz/source.ts";

const HOST = "127.0.0.1"; // loopback only: this app is never exposed to the network
const PORT = Number(process.env.PORT ?? 4317);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serveUi = process.argv.includes("--api-only") ? undefined : path.join(root, "dist");

// Private study data and the database live OUTSIDE the repository.
const dataDir = path.resolve(process.env.UPSC_DATA_DIR ?? path.join(os.homedir(), "UPSC-2027-data"));
if (dataDir === root || dataDir.startsWith(root + path.sep)) {
  console.error("UPSC_DATA_DIR must be outside the project folder, so private files never enter version control.");
  process.exit(1);
}
fs.mkdirSync(dataDir, { recursive: true });

// Original PYQ PDFs stay in their own private folder. PYQ_DIR must be an absolute path outside the project.
const pyqDir = process.env.PYQ_DIR || path.join(os.homedir(), "UPSC-Materials", "PYQs");
if (!path.isAbsolute(pyqDir) || path.resolve(pyqDir) === root || path.resolve(pyqDir).startsWith(root + path.sep)) {
  console.error("PYQ_DIR must be an absolute path outside the project folder.");
  process.exit(1);
}
const papers = createPaperLibrary({ folder: path.resolve(pyqDir), dataDir });
const db = openDatabase(path.join(dataDir, "app.sqlite"));

const app = createApp({
  clock: systemClock,
  calendar: examCalendar,
  staticDir: serveUi,
  db,
  papers,
  source: folderSource(dataDir),
});

const server = app.listen(PORT, HOST, () => {
  console.log(`UPSC 2027 running at http://${HOST}:${PORT} (data folder: ${dataDir})`);
});

// Clears the old day at 00:00 IST, or within a second of waking up. Every request checks the date too.
const rollover = setInterval(() => app.locals.expireDay(), 1000);

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(rollover);
  server.close();
  server.closeAllConnections();
  await papers.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
