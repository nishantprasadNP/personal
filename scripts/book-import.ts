// Add one book you own. Counts and sizes only, unless --live is given.
//   npm run book:import -- --file "/path/book.pdf" --title "Title" --edition "Edition" --subject Polity [--printed-from 15] [--live]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildBook } from "../cloud/book.ts";
import { requireLockedSite, withRemote } from "../cloud/remote.ts";
import { importBook } from "../cloud/store.ts";
import { SUBJECTS, type Subject } from "../shared/calendarSchema.ts";

const { values: v } = parseArgs({ options: { file: { type: "string" }, title: { type: "string" }, edition: { type: "string" }, subject: { type: "string" }, "printed-from": { type: "string" }, live: { type: "boolean" } } });
if (!v.file || !v.title || !v.edition || !SUBJECTS.includes(v.subject as Subject)) throw new Error(`Needed: --file, --title, --edition and --subject (${SUBJECTS.join(", ")}).`);
if (!/\.pdf$/i.test(v.file) || !fs.statSync(v.file).isFile()) throw new Error("The file must be a PDF.");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "upsc-book-"));
try {
  const book = await buildBook({ file: v.file, title: v.title, edition: v.edition, subject: v.subject as Subject, printedFrom: v["printed-from"] ? Number(v["printed-from"]) : undefined }, work,
    { onPage: (n, all) => { if (n % 50 === 0) console.log(`page ${n} of ${all}`); } });
  const bytes = book.pieces.reduce((n, p) => n + p.bytes, 0);
  console.log(`Pages: ${book.pages.length}, of which ${book.unread} have no readable text\nStorage: ${book.pieces.length} values, ${(bytes / 1e6).toFixed(1)} MB (${bytes} bytes)`);
  if (v.live) await withRemote(async (env) => {
    await requireLockedSite(env, process.env.UPSC_SITE ?? "");
    const { remaining } = await importBook(env, book);
    console.log(remaining ? `Paused at the free daily limit. ${remaining} values are left. Run the same command after 5:30 am India time tomorrow.` : "The book is active.");
  });
} finally { fs.rmSync(work, { recursive: true, force: true }); }
