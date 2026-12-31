// TEST DOUBLE ONLY. A labelled blank picture in place of a scan.
import { createRequire } from "node:module";
import path from "node:path";

const { createCanvas } = createRequire(path.resolve("pyq-adapter/source.mjs"))("@napi-rs/canvas");
export async function testImage(label: string): Promise<Buffer> {
  const canvas = createCanvas(758, 900);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 758, 900);
  ctx.strokeStyle = "#999"; ctx.strokeRect(20, 20, 718, 860);
  ctx.fillStyle = "#222"; ctx.font = "40px sans-serif"; ctx.fillText(label, 60, 100);
  return canvas.toBuffer("image/png");
}
