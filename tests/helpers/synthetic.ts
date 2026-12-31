// TEST DOUBLE ONLY. A full synthetic source set: 78 test scans plus one invented 2018 paper read by the real reader.
import fs from "node:fs";
import path from "node:path";
import { buildBundle, type SourceBundle } from "../../cloud/bundle.ts";
import { textLayer, type Ocr } from "../../server/intake/words.ts";
import { createPaperLibrary } from "../../server/papers/library.ts";
import { fakeBank } from "./fakeBank.ts";
import { cover, testKey, testPaper } from "./makePdf.ts";
import { testImage } from "./testImage.ts";

/** `withKey: false` leaves the 2018 paper without its official key. Question 9 always has a broken option list. */
export async function syntheticBundle(dir: string, { withKey = true, originals = false } = {}): Promise<SourceBundle & { cleanup: () => void }> {
  const pdfs = path.join(dir, "pdfs"), dataDir = path.join(dir, "data"), workDir = path.join(dir, "work");
  for (const d of [pdfs, dataDir, workDir]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(pdfs, "test-2018-a.pdf"), testPaper(20, cover(), (n) => (n === 9 ? { options: ["a", "b", "c"] } : {})));
  fs.writeFileSync(path.join(pdfs, "test-2018-key.pdf"), testKey());
  const ocr = () => ({ read: (async (doc, page, box) => textLayer(doc, page, box)) as Ocr["read"], close: async () => {} });
  const library = createPaperLibrary({ folder: pdfs, dataDir, ocr, open: async () => fakeBank({ image: testImage }).bank });
  try {
    await library.ready();
    library.intake!.register({ kind: "prelims", year: 2018, paper: "PRE_GS1", series: "A", file: "test-2018-a.pdf" });
    if (withKey) library.intake!.register({ kind: "key", year: 2018, paper: "PRE_GS1", series: "A", file: "test-2018-key.pdf" });
    library.intake!.start();
    await library.intake!.idle();
    let originalFiles: Record<string, string> = {};
    if (originals) {
      // 20 MiB of numbered filler, to exercise the 8 MiB pieces.
      const big = path.join(pdfs, "test-original.bin");
      fs.writeFileSync(big, Buffer.alloc(20 * 1024 * 1024, "TEST ORIGINAL "));
      originalFiles = { "test-original": big };
    }
    const bundle = await buildBundle({ library, workDir, originals: originalFiles });
    return { ...bundle, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
  } finally {
    await library.close();
  }
}
