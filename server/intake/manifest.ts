import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const FIRST_YEAR = 2016;
export const LAST_YEAR = 2026;
const year = z.number().int().min(FIRST_YEAR).max(LAST_YEAR);
const series = z.enum(["A", "B", "C", "D"]);
const file = z.string().min(5).max(300).regex(/\.pdf$/i).refine((f) => !path.isAbsolute(f) && !f.split(/[\\/]/).includes(".."), "File must stay inside the papers folder");

const prelims = z.strictObject({ kind: z.literal("prelims"), year, paper: z.literal("PRE_GS1"), series, file, /** The owner checked the letter on the cover. */ confirmed: z.boolean().optional() });
const mains = z.strictObject({ kind: z.literal("mains"), year, paper: z.enum(["MAINS_GS1", "MAINS_GS2", "MAINS_GS3"]), file });
const key = z.strictObject({ year, paper: z.literal("PRE_GS1"), series, file });

export const manifestSchema = z.strictObject({
  papers: z.array(z.discriminatedUnion("kind", [prelims, mains])).default([]),
  keys: z.array(key).default([]),
  /** Booklet letter chosen by the owner for a year inside the Topicwise compilation. */
  booklets: z.record(z.string().regex(/^20[12]\d$/), series).default({}),
});
export type Manifest = z.infer<typeof manifestSchema>;
export type PaperEntry = Manifest["papers"][number];
export type KeyFile = Manifest["keys"][number];

export const registerSchema = z.union([prelims, mains, key.extend({ kind: z.literal("key") })]);
export const bookletSchema = z.strictObject({ year, series: series.nullable() });

/** File-level list only (papers.json in the private data folder). */
export function createManifestStore(dataDir: string) {
  const target = path.join(dataDir, "papers.json");
  return {
    load(): Manifest {
      if (!fs.existsSync(target)) return manifestSchema.parse({});
      return manifestSchema.parse(JSON.parse(fs.readFileSync(target, "utf8")));
    },
    save(m: Manifest) { writePrivate(target, manifestSchema.parse(m)); },
  };
}

/** Replace a private JSON file in one step, so an interrupted write never damages it. */
export function writePrivate(target: string, value: unknown) {
  fs.writeFileSync(`${target}.tmp`, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(`${target}.tmp`, target);
}

/** PDFs below the approved folder, as relative names. Links and hidden files are skipped. */
export function listPdfs(root: string, depth = 3): string[] {
  const out: string[] = [];
  const walk = (dir: string, level: number) => {
    let entries: fs.Dirent[] = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && level < depth) walk(full, level + 1);
      else if (e.isFile() && /\.pdf$/i.test(e.name)) out.push(path.relative(root, full));
    }
  };
  walk(root, 1);
  return out.sort();
}
