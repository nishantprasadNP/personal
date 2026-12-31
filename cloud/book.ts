import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { openDocument, renderParts, type Box } from "../pyq-adapter/pdf.mjs";
import { createOcr, pageReader, type Ocr } from "../server/intake/words.ts";
import type { Subject } from "../shared/calendarSchema.ts";
import { splitFile, toWebp, type AssetPiece } from "./bundle.ts";
import type { BookBundle } from "./store.ts";

export interface BookInput { file: string; title: string; edition: string; subject: Subject; /** PDF page that carries printed page 1. */ printedFrom?: number }
const READABLE = 80; // letters

/** Read one book the owner named. OCR runs here only, for pages without usable text. */
export async function buildBook({ file, title, edition, subject, printedFrom }: BookInput, workDir: string, { ocr = createOcr(), onPage = (_done: number, _all: number) => {} }: { ocr?: Ocr; onPage?: (done: number, all: number) => void } = {}): Promise<BookBundle> {
  const pieces = new Map<string, AssetPiece>();
  const add = (piece: AssetPiece, data: Buffer) => {
    if (pieces.has(piece.key)) return;
    fs.writeFileSync(path.join(workDir, piece.sha256), data, { mode: 0o600 });
    pieces.set(piece.key, piece);
  };
  const whole = createHash("sha256");
  const parts: { piece: AssetPiece; data: Buffer }[] = [];
  for (const part of splitFile("book", file)) { whole.update(part.data); parts.push(part); }
  const ref = whole.digest("hex").slice(0, 16); // a renamed copy is the same book
  for (const { piece, data } of parts) add({ ...piece, key: piece.key.replace("original/book/", `original/book-${ref}/`), original: `book-${ref}` }, data);

  const read = pageReader(ocr);
  const job = await openDocument(file);
  const pages: BookBundle["pages"] = [];
  let unread = 0;
  try {
    const doc = await job.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const p = await doc.getPage(n);
      const [x0, y0, x1, y1] = p.view;
      p.cleanup();
      const box: Box = [0, 0, x1 - x0, y1 - y0];
      const { words, box: used, turn } = await read(doc, n, box, ["eng"]);
      const text = words.map((w) => w.text).join(" ");
      if ((text.match(/[A-Za-z]/g)?.length ?? 0) < READABLE) unread++;
      const data = await toWebp(await renderParts(doc, [[n, used, turn]], 1.6), 75);
      const asset = createHash("sha256").update(data).digest("hex");
      add({ key: `scan/${asset}`, sha256: asset, bytes: data.length, original: null, seq: 0 }, data);
      pages.push({ page: n, label: printedFrom && n >= printedFrom ? String(n - printedFrom + 1) : null, text, asset });
      onPage(n, doc.numPages);
    }
  } finally {
    await job.destroy();
    await ocr.close();
  }
  return { ref, title, edition, subject, unread, pages, pieces: [...pieces.values()], read: (p) => fs.readFileSync(path.join(workDir, p.sha256)) };
}
