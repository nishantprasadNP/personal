// TEST DOUBLE ONLY. Builds tiny PDFs with invented text, either as real text or as a scanned picture.
import { createRequire } from "node:module";
import path from "node:path";
import { deflateSync } from "node:zlib";

export interface TextAt { x: number; y: number; text: string; size?: number }
export interface TestPage { text?: TextAt[]; /** Draw the same text as a picture, turned by this many degrees. */ scan?: TextAt[]; turn?: 0 | 90 }

const { createCanvas } = createRequire(path.resolve("pyq-adapter/source.mjs"))("@napi-rs/canvas");
const W = 595, H = 842;

function picture(items: TextAt[], turn: number): { width: number; height: number; data: Buffer } {
  const s = 3;
  const c = createCanvas(W * s, H * s);
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  // A page that needs a clockwise quarter turn to read is drawn turned the other way.
  if (turn === 90) { x.translate(0, H * s); x.rotate(-Math.PI / 2); }
  x.fillStyle = "#111";
  for (const t of items) { x.font = `${(t.size ?? 11) * s}px serif`; x.fillText(t.text, t.x * s, t.y * s); }
  const rgba = x.getImageData(0, 0, c.width, c.height).data as Uint8ClampedArray;
  const grey = Buffer.alloc(c.width * c.height);
  for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4];
  return { width: c.width, height: c.height, data: deflateSync(grey) };
}

export function makePdf(pages: TestPage[]): Buffer {
  const objects: Buffer[] = [];
  const add = (b: Buffer | string) => { objects.push(Buffer.isBuffer(b) ? b : Buffer.from(b, "latin1")); return objects.length; };
  const stream = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from("\nendstream")]);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("placeholder");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  for (const p of pages) {
    let content = "";
    let xobject = "";
    if (p.scan) {
      const img = picture(p.scan, p.turn ?? 0);
      const id = add(stream(`/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, img.data));
      xobject = `/XObject << /Im ${id} 0 R >>`;
      content += `q ${W} 0 0 ${H} 0 0 cm /Im Do Q\n`;
    }
    for (const t of p.text ?? []) content += `BT /F ${t.size ?? 9} Tf ${t.x} ${H - t.y} Td (${t.text.replace(/[()\\]/g, "\\$&")}) Tj ET\n`;
    const body = add(stream("", Buffer.from(content, "latin1")));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F ${font} 0 R >> ${xobject} >> /Contents ${body} 0 R >>`));
  }
  objects[1] = Buffer.from(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`);
  const out: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const at: number[] = [];
  let size = out[0].length;
  objects.forEach((o, i) => { const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]); at.push(size); size += b.length; out.push(b); });
  out.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF`));
  return Buffer.concat(out);
}

/** An invented question. Tokens such as TESTSTEM can never be mistaken for a real paper. */
export function testQuestion(n: number, x: number, y: number, { topic = "parliament and the constitution", options = ["a", "b", "c", "d"] } = {}): TextAt[] {
  return [
    { x, y, text: `${n}.` }, { x: x + 20, y, text: `TESTSTEM${n} invented words about` }, { x: x + 20, y: y + 11, text: `${topic} for a check only` },
    ...options.map((o, i) => ({ x: x + 20, y: y + 24 + i * 11, text: `(${o}) TESTOPTION${o} ${n}` })),
  ];
}

export const cover = ({ year = 2018, stage = "Preliminary", paper = "I", series = "A" } = {}): TestPage => ({
  text: [
    { x: 80, y: 80, text: `TEST ONLY Civil Services (${stage}) Examination, ${year}` }, { x: 80, y: 110, text: `General Studies Paper - ${paper}` },
    ...(series ? [{ x: 80, y: 140, text: `Test Booklet Series ${series}` }] : []),
  ],
});

/** `count` questions, ten per page in two columns, after a cover. */
export function testPaper(count = 100, c = cover(), change: (n: number) => Parameters<typeof testQuestion>[3] = () => ({})): Buffer {
  const pages: TestPage[] = [c];
  for (let n = 1; n <= count; n += 10) {
    pages.push({ text: Array.from({ length: Math.min(10, count - n + 1) }, (_, i) => testQuestion(n + i, i < 5 ? 40 : 310, 70 + (i % 5) * 140, change(n + i))).flat() });
  }
  return makePdf(pages);
}

/** An invented key. `letter` may return "X" for a dropped question. */
export function testKey({ year = 2018, series = ["A"], letter = (n: number, _s: string): string => "ABCD"[n % 4] } = {}): Buffer {
  return makePdf(series.map((s) => ({
    text: [
      { x: 60, y: 50, text: `TEST ONLY Civil Services (Preliminary) Examination, ${year} General Studies Paper - I` }, { x: 60, y: 70, text: `Series ${s}` },
      ...Array.from({ length: 100 }, (_, i) => [{ x: 60 + Math.floor(i / 25) * 120, y: 100 + (i % 25) * 20, text: String(i + 1) }, { x: 100 + Math.floor(i / 25) * 120, y: 100 + (i % 25) * 20, text: letter(i + 1, s) }]).flat(),
    ],
  })));
}
