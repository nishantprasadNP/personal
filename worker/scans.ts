import { HttpError, type Env } from "./env.ts";

export const scanKey = (sha256: string) => `scan/${sha256}`;

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const TYPES: Record<number, string> = { 0x89: "image/png", 0xff: "image/jpeg" };
const typeOf = (data: ArrayBuffer) => TYPES[new Uint8Array(data, 0, 1)[0]] ?? "image/webp";

/** One scan, checked against its checksum. A missing or damaged scan is refused, never shown. */
export async function loadScan(env: Env, asset: string): Promise<{ data: ArrayBuffer; type: string }> {
  const data = await env.MATERIALS.get(scanKey(asset), "arrayBuffer");
  if (!data || (await sha256Hex(data)) !== asset) throw new HttpError(503, "scan-failed", "This scan could not be read. Nothing was counted. Please try again.");
  return { data, type: typeOf(data) };
}
