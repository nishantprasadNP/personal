import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createWorker, OEM, PSM } from "tesseract.js";
import { renderParts, type Box, type PdfDocument, type Turn } from "../../pyq-adapter/pdf.mjs";

/** One word in PDF points from the top left of its page. `conf` is 0–100 (100 for a text layer). */
export interface Word { text: string; x0: number; y0: number; x1: number; y1: number; conf: number }
export type Lang = "eng" | "hin";
export type ReadPage = (doc: PdfDocument, page: number, box: Box, langs: Lang[]) => Promise<{ words: Word[]; ocr: boolean; box: Box; turn: Turn }>;

const SCALE = 3; // about 216 dpi
const ENOUGH_LETTERS = 600; // less than this is a page header, not a readable page

export async function textLayer(doc: PdfDocument, pageNo: number, box: Box): Promise<Word[]> {
  const page = await doc.getPage(pageNo);
  try {
    const [vx, , , top] = page.view;
    const words: Word[] = [];
    for (const item of (await page.getTextContent()).items) {
      const [, , , size, x, y] = item.transform;
      const height = item.height || Math.abs(size) || 10;
      const step = item.str.length ? item.width / item.str.length : 0;
      for (const m of item.str.matchAll(/\S+/g)) {
        const x0 = x - vx + m.index * step;
        const w = { text: m[0], x0, x1: x0 + m[0].length * step, y0: top - y - height, y1: top - y, conf: 100 };
        if (w.x0 >= box[0] && w.x1 <= box[2] + 5 && w.y0 >= box[1] && w.y1 <= box[3] + 5) words.push(w);
      }
    }
    return words;
  } finally { page.cleanup(); }
}

const require = createRequire(import.meta.url);
/**
 * Language data comes from the installed npm packages, so OCR never uses the network.
 * tesseract.js reads one folder, so both files are copied into a temporary one.
 */
function languageFolder(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upsc-ocr-"));
  for (const code of ["eng", "hin"] satisfies Lang[]) {
    const pkg = path.dirname(require.resolve(`@tesseract.js-data/${code}/package.json`));
    fs.copyFileSync(path.join(pkg, "4.0.0_best_int", `${code}.traineddata.gz`), path.join(dir, `${code}.traineddata.gz`));
  }
  return dir;
}

export interface ReadOptions { scale?: number; column?: boolean }

/** Local OCR. Page images exist only in memory and are released after each page. */
export function createOcr() {
  const workers = new Map<string, Promise<Awaited<ReturnType<typeof createWorker>>>>();
  let folder: string | null = null;
  const start = async (langs: Lang[]) => {
    const w = await createWorker(langs, OEM.LSTM_ONLY, { langPath: (folder ??= languageFolder()), cacheMethod: "none", errorHandler: () => {} });
    return w;
  };
  return {
    async read(doc: PdfDocument, page: number, box: Box, langs: Lang[], turn: Turn = 0, { scale = SCALE, column = false }: ReadOptions = {}): Promise<Word[]> {
      const id = langs.join("+");
      if (!workers.has(id)) workers.set(id, start(langs));
      const worker = await workers.get(id)!;
      // One column at a time keeps lone question numbers that a full-page reading drops.
      await worker.setParameters({ tessedit_pageseg_mode: column ? PSM.SINGLE_COLUMN : PSM.AUTO, user_defined_dpi: String(Math.round(scale * 72)) });
      const image = await renderParts(doc, [[page, box, turn]], scale);
      const { data } = await worker.recognize(image, {}, { blocks: true, text: false });
      const words: Word[] = [];
      for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
        if (!w.text.trim()) continue;
        const q = w.bbox;
        words.push({ text: w.text.trim(), conf: w.confidence, x0: box[0] + q.x0 / scale, x1: box[0] + q.x1 / scale, y0: box[1] + q.y0 / scale, y1: box[1] + q.y1 / scale });
      }
      return words;
    },
    async close() {
      for (const w of workers.values()) await (await w).terminate();
      workers.clear();
      if (folder) fs.rmSync(folder, { recursive: true, force: true });
      folder = null;
    },
  };
}
export type Ocr = ReturnType<typeof createOcr>;

const confidence = (words: Word[]) => (words.length ? words.reduce((n, w) => n + w.conf, 0) / words.length : 0);
/** OCR can read text that runs up the page, but its lines are then in the wrong order. */
function runsAcross(words: Word[]): boolean {
  const long = words.filter((w) => w.text.length >= 5);
  return long.filter((w) => w.x1 - w.x0 > w.y1 - w.y0).length >= long.length * 0.7;
}
const readsWell = (words: Word[]) => confidence(words) >= 55 && runsAcross(words);

/** The same area of a page after turning the page clockwise. */
export function turnBox([l, t, r, b]: Box, turn: Turn, w: number, h: number): Box {
  if (turn === 90) return [h - b, l, h - t, r];
  if (turn === 180) return [w - r, h - b, w - l, h - t];
  if (turn === 270) return [t, w - r, b, w - l];
  return [l, t, r, b];
}

/** Use the PDF's own text when there is enough of it, otherwise OCR. A page that reads badly is tried in the other directions. */
export const pageReader = (ocr: Ocr): ReadPage => async (doc, page, box, langs) => {
  const own = await textLayer(doc, page, box);
  if ((own.map((w) => w.text).join("").match(/[A-Za-z]/g)?.length ?? 0) >= ENOUGH_LETTERS) return { words: own, ocr: false, box, turn: 0 };
  const words = await ocr.read(doc, page, box, langs);
  if (words.length > 20 && !readsWell(words)) {
    const p = await doc.getPage(page);
    const [x0, y0, x1, y1] = p.view;
    p.cleanup();
    for (const turn of [90, 180, 270] as const) {
      const turned = turnBox(box, turn, x1 - x0, y1 - y0);
      const again = await ocr.read(doc, page, turned, langs, turn);
      if (readsWell(again) && confidence(again) > confidence(words) + 10) return { words: again, ocr: true, box: turned, turn };
    }
  }
  return { words, ocr: true, box, turn: 0 };
};
