import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createCanvas } from "../pyq-adapter/pdf.mjs";
import { tagTopic } from "../server/intake/topics.ts";
import type { PaperLibrary } from "../server/papers/library.ts";
import { itemId } from "../server/quiz/schema.ts";
import type { Choice } from "../shared/quizTypes.ts";

const { loadImage } = createRequire(path.resolve("pyq-adapter/source.mjs"))("@napi-rs/canvas") as typeof import("../pyq-adapter/node_modules/@napi-rs/canvas");

export const PIECE_BYTES = 8 * 1024 * 1024; // originals are cut into pieces of at most 8 MiB

export interface AssetPiece { key: string; sha256: string; bytes: number; original: string | null; seq: number }
export interface BundleItem {
  itemId: string; itemJson: string; keyState: "verified" | "pending" | "withdrawn"; keyChoice: Choice | null; officialJson: string | null; asset: string;
}
/** Everything one source set needs. Scans are files in a private temporary folder, named by checksum. */
export interface SourceBundle {
  version: string;
  items: BundleItem[];
  scans: { name: string; asset: string }[];
  /** Mains questions that can be named beside a note. `refIndex` points to a reading scan when there is one. */
  mains: { year: number; paper: string; number: number; subject: string; topic: string; refIndex: number | null }[];
  pieces: AssetPiece[];
  papersJson: string;
  sourcesJson: string;
  referencesJson: string;
  read: (piece: AssetPiece) => Buffer;
}

export interface BundleOptions {
  library: PaperLibrary;
  /** Private temporary folder. The caller deletes it. */
  workDir: string;
  /** Original PDFs to keep in the cloud too, by short name. Leave out for scans only. */
  originals?: Record<string, string>;
  encode?: (png: Buffer) => Promise<Buffer>;
}

const sha = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

/** Scans become WebP at high quality: same size in pixels, far fewer bytes than PNG. */
export async function toWebp(png: Buffer, quality = 90): Promise<Buffer> {
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas.encode("webp", quality);
}

/** Ordered pieces of an original file, one in memory at a time. */
export function* splitFile(name: string, file: string): Generator<{ piece: AssetPiece; data: Buffer }> {
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(PIECE_BYTES);
    for (let seq = 0, n; (n = fs.readSync(fd, buffer, 0, PIECE_BYTES, null)) > 0; seq++) {
      const data = Buffer.from(buffer.subarray(0, n));
      const sha256 = sha(data);
      yield { piece: { key: `original/${name}/${seq}-${sha256}`, sha256, bytes: n, original: name, seq }, data };
    }
  } finally { fs.closeSync(fd); }
}

/** A scan comes from the private folder, a piece of an original straight from the original. */
const reader = (workDir: string, originals: Record<string, string>) => (p: AssetPiece): Buffer => {
  if (!p.original) return fs.readFileSync(path.join(workDir, p.sha256));
  const fd = fs.openSync(originals[p.original], "r");
  try {
    const data = Buffer.alloc(p.bytes);
    fs.readSync(fd, data, 0, p.bytes, p.seq * PIECE_BYTES);
    if (sha(data) !== p.sha256) throw new Error("An original PDF changed during the import. Nothing was activated.");
    return data;
  } finally { fs.closeSync(fd); }
};

/**
 * Keep the finished scans in the private data folder until the import is complete, so a second day does not draw them again.
 * `inputs` are the files the result depends on: any change to them starts afresh.
 */
export async function cachedBundle(cacheRoot: string, inputs: string[], originals: Record<string, string>, build: (workDir: string) => Promise<SourceBundle>): Promise<SourceBundle> {
  const stamp = inputs.filter((f) => fs.existsSync(f)).map((f) => { const s = fs.statSync(f); return [path.basename(f), s.size, s.mtimeMs]; });
  const dir = path.join(cacheRoot, sha(JSON.stringify([CACHE_FORMAT, stamp, Object.keys(originals).sort()])).slice(0, 16));
  const done = path.join(dir, "bundle.json");
  if (fs.existsSync(done)) {
    const saved = JSON.parse(fs.readFileSync(done, "utf8")) as Omit<SourceBundle, "read">;
    if (saved.pieces.every((p) => p.original || fs.existsSync(path.join(dir, p.sha256)))) return { ...saved, read: reader(dir, originals) };
  }
  fs.rmSync(cacheRoot, { recursive: true, force: true }); // an older or unfinished cache, made only by this tool
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { read, ...bundle } = await build(dir);
  fs.writeFileSync(`${done}.tmp`, JSON.stringify(bundle), { mode: 0o600 });
  fs.renameSync(`${done}.tmp`, done);
  return { ...bundle, read };
}
/** Raise when the way scans are drawn or listed changes. */
const CACHE_FORMAT = 1;

/** Turn what the Phase 3 reader already produced into a source set. Reads no paper again and uses no OCR. */
export async function buildBundle({ library, workDir, originals = {}, encode = toWebp }: BundleOptions): Promise<SourceBundle> {
  await library.ready();
  const status = library.status();
  if (!status.connected) throw new Error("No papers are connected");
  const pieces = new Map<string, AssetPiece>();
  const encoded = new Map<string, string>(); // checksum of the drawn PNG -> stored scan

  const add = (piece: AssetPiece, data: Buffer) => {
    if (pieces.has(piece.key)) return;
    fs.writeFileSync(path.join(workDir, piece.sha256), data, { mode: 0o600 });
    pieces.set(piece.key, piece);
  };
  async function scan(png: Buffer): Promise<string> {
    const drawn = sha(png);
    const known = encoded.get(drawn);
    if (known) return known;
    const data = await encode(png);
    if (data.length > PIECE_BYTES) throw new Error("A single scan is too large");
    const asset = sha(data);
    add({ key: `scan/${asset}`, sha256: asset, bytes: data.length, original: null, seq: 0 }, data);
    encoded.set(drawn, asset);
    return asset;
  }

  const items: BundleItem[] = [];
  for (const item of library.scans.load()?.items ?? []) {
    // The choice passed here is never used for the key itself.
    const { key, official } = library.scans.grade(item.scan, "A");
    // The broad topic from the reviewed word list, used only to find a related Mains question.
    const vocab = official ? tagTopic(`${official.topic} ${official.focus ?? ""}`) : null;
    items.push({
      itemId: itemId(item),
      itemJson: JSON.stringify({ source: item.source, subjects: item.subjects, vocab: official && !official.focus ? official.topic : vocab?.subjects[0] === item.subjects[0] ? vocab.topic : null }),
      keyState: key.state, keyChoice: key.state === "verified" ? key.choice : null, officialJson: official ? JSON.stringify(official) : null,
      asset: await scan(await library.scans.render(item.scan)),
    });
  }

  const scans: SourceBundle["scans"] = [];
  const references = library.references();
  for (const r of references) {
    const png = await library.renderReference(r.index);
    if (!png) throw new Error("A listed scan is missing");
    scans.push({ name: `ref/${r.index}`, asset: await scan(png) });
  }
  const seen = new Set<string>();
  const mains: SourceBundle["mains"] = (library.intake?.mainsReferences() ?? []).flatMap((q) => {
    const id = `${q.year}/${q.paper}/${q.number}`;
    if (seen.has(id)) return [];
    seen.add(id);
    const ref = q.clip !== undefined ? references.find((r) => r.source === "geo" && r.index === q.clip) : q.unit.startsWith("topicwise/") ? references.find((r) => r.source === "pages" && r.page === q.parts[0]?.[0]) : undefined;
    return [{ year: q.year, paper: q.paper, number: q.number, subject: q.subjects[0], topic: q.topic, refIndex: ref?.index ?? null }];
  });
  // Pages that the review list links to.
  const view = library.intake?.view() ?? { rows: [], keys: [] };
  for (const row of view.rows) {
    const wanted = new Set(row.issues.flatMap((i) => (i.page === null ? [] : [i.page])));
    if (row.origin === "Registered" && row.status !== "not-usable") wanted.add(1);
    for (const page of wanted) {
      const png = await library.intake!.renderPage(row.id, page);
      if (png) scans.push({ name: `page/${row.id}/${page}`, asset: await scan(png) });
    }
  }

  // Originals are measured here and read again from the PDF itself when needed, so no second copy is made.
  for (const [name, file] of Object.entries(originals)) for (const { piece } of splitFile(name, file)) pieces.set(piece.key, piece);

  const papersJson = JSON.stringify({ ...status, hosted: true, inputFolder: "" });
  const sourcesJson = JSON.stringify({ rows: view.rows, keys: view.keys, files: [], job: { running: false, done: 0, total: 0, failed: false } });
  const referencesJson = JSON.stringify(references);
  const list = [...pieces.values()];
  const version = sha(JSON.stringify([items, scans, mains, list, papersJson, sourcesJson, referencesJson])).slice(0, 16);
  return { version, items, scans, mains, pieces: list, papersJson, sourcesJson, referencesJson, read: reader(workDir, originals) };
}
