// Test-only server for Playwright: the built site on the local Workers runtime at 28 Dec 2026, noon IST.
import http from "node:http";
import { activateImport, importBook, stageImport } from "../../cloud/store.ts";
import { tempDir } from "../helpers/fixtures.ts";
import { createNews } from "../../worker/news.ts";
import type { Env } from "../../worker/env.ts";
import { importBank } from "../../cloud/bank.ts";
import { fakeBankPack } from "../helpers/fakeBankPack.ts";
import { testImage } from "../helpers/testImage.ts";
import { createHash } from "node:crypto";
import { brief, edition, story } from "../helpers/edition.ts";
import { BODY, LINK } from "../helpers/fakeSheet.ts";
import { syntheticBundle } from "../helpers/synthetic.ts";
import { testWorker } from "./harness.ts";

const w = testWorker();
await w.fresh();
if (process.env.E2E_MODE !== "empty") {
  const bundle = await syntheticBundle(tempDir("cloud-e2e"));
  await stageImport(w.target, bundle);
  await activateImport(w.target, bundle.version);
  const pack = fakeBankPack(bundle), picture = await testImage("TEST PAGE"), sha256 = createHash("sha256").update(picture).digest("hex");
  pack.rows.bank_scan.forEach((r) => { r[2] = sha256; });
  await importBank(w.target, { ...pack, pieces: [{ key: `scan/${sha256}`, sha256, bytes: picture.length, original: null, seq: 0 }], read: () => picture });
  // A made-up book and a stand-in writer for the notes and news screens.
  const page = bundle.pieces[0];
  await importBook(w.target, { ref: "test-book", title: "TEST BOOK", edition: "TEST EDITION", subject: "Geography", unread: 0, read: bundle.read, pieces: [page],
    pages: [1, 2].map((n) => ({ page: n, label: n === 2 ? "1" : null, asset: page.sha256, text: n === 2 ? "TEST_TOPIC_1 page. Label K means blue. Label R means red." : "Placeholder chapter" })) });
  await w.target.MATERIALS.put("test-ai-reply", JSON.stringify({
    status: "ok", context: [], mains: null, prelims: { text: "The TEST assembly has 40 members.", factIds: ["F1"] }, headline: "TEST village assembly",
    core: [{ text: "Label K means blue.", pageToken: "T1", supportSpan: "Label K means blue." }, { text: "Label R means red.", pageToken: "T1", supportSpan: "Label R means red." }],
    turns: [{ speaker: "Asha", text: "How many members are there?", factIds: [] }, { speaker: "Kabir", text: "The TEST assembly has 40 members.", factIds: ["F1"] }, { speaker: "Kabir", text: "The assembly checks local plans.", factIds: ["F2"] }],
  }));
  await w.target.MATERIALS.put("test-sheet", JSON.stringify({ rows: [["2026-12-28", `${BODY}\n\n## More\n\n<u>not a tag</u> and [outside](https://evil.example/x)`, LINK]] }));
  await createNews(w.target as unknown as Env, () => new Date("2026-12-28T12:00:00+05:30"), "Asia/Kolkata").importEdition(edition("2026-12-28", story(1, "2026-12-28"), story(2, "2026-12-28"), ...Array.from({ length: 12 }, (_, n) => brief(n + 3, "2026-12-28"))));
  bundle.cleanup();
}
// The runtime picks its own port; this passes a fixed one through to it.
const upstream = new URL(w.url());
const proxy = http.createServer((req, res) => {
  const headers = { ...req.headers, host: upstream.host, ...(req.headers.origin ? { origin: upstream.origin } : {}) };
  const out = http.request({ host: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode!, r.headers); r.pipe(res); });
  out.on("error", () => { res.statusCode = 502; res.end(); });
  req.pipe(out);
}).listen(Number(process.env.E2E_PORT), "127.0.0.1");
const stop = async () => { proxy.close(); proxy.closeAllConnections(); await w.close(); process.exit(0); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
