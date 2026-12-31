// TEST ONLY. A made-up sheet and a stand-in for Google's two addresses. Nothing here reaches the network.
import { SHEET, type Cell } from "../../worker/google.ts";

export const TEST_ACCOUNT = "upsc-sheets-reader@test-project.iam.gserviceaccount.com";
export const TOKEN = "TEST-ACCESS-TOKEN";
let pem: Promise<string> | null = null;
/** A throwaway key made in memory for this run. */
export const testKey = () => (pem ??= (async () => {
  const { privateKey } = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", privateKey)) as ArrayBuffer);
  return `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/.{64}/g, "$&\n")}\n-----END PRIVATE KEY-----`;
})());

type Value = string | Cell | null;
export interface FakeSheet {
  rows: Value[][]; headers?: Value[]; id?: string; title?: string; tabs?: { sheetId: number; title: string }[]; rowCount?: number;
  /** Answer the token (`auth`) or sheet (`sheet`) request with this HTTP status instead. */
  auth?: number; sheet?: number; body?: string;
}
const cell = (v: Value) => (v === null ? {} : { userEnteredValue: typeof v === "string" ? { stringValue: v } : v });

export const fakeGoogle = (s: FakeSheet) => async (url: string, init: RequestInit): Promise<Response> => {
  const u = new URL(url);
  if (url === "https://oauth2.googleapis.com/token" && init.method === "POST") return s.auth ? new Response("{}", { status: s.auth }) : Response.json({ access_token: TOKEN, expires_in: 3599, token_type: "Bearer" });
  if (u.origin !== "https://sheets.googleapis.com" || init.method !== "GET") throw new Error("Unexpected request");
  if (new Headers(init.headers).get("authorization") !== `Bearer ${TOKEN}`) return new Response("{}", { status: 401 });
  if (s.sheet || s.body !== undefined) return new Response(s.body ?? "{}", { status: s.sheet ?? 200, headers: s.sheet === 302 ? { Location: "https://evil.example/" } : {} });
  const all = [s.headers ?? [...SHEET.headers], ...s.rows];
  const data = u.searchParams.getAll("ranges").map((r) => {
    const [, c1, r1, c2, r2] = /^Briefings!([A-C])(\d+):([A-C])(\d+)$/.exec(r)!;
    const [from, to] = [c1, c2].map((c) => c.charCodeAt(0) - 65);
    return { rowData: all.slice(Number(r1) - 1, Number(r2)).map((row) => ({ values: row.slice(from, to + 1).map(cell) })) };
  });
  return Response.json({
    spreadsheetId: s.id ?? SHEET.id, properties: { title: s.title ?? SHEET.title },
    sheets: (s.tabs ?? [{ sheetId: SHEET.tabId, title: SHEET.tab }]).map((properties, i) => ({ properties: { ...properties, sheetType: "GRID", gridProperties: { rowCount: s.rowCount ?? 1000, columnCount: 26 } }, ...(i === 0 && data.length ? { data } : {}) })),
  });
};

export const BODY = `# FIXTURE village assembly\n\n## What happened\n\nThe FIXTURE assembly has 40 members. The FIXTURE assembly checks **local plans** worth ₹500 crore. ग्राम सभा\n\n- The FIXTURE assembly meets every month.\n\n| Body | Members |\n|---|---|\n| Assembly | 40 |\n\n## Practice question\n\n1. How many members are there?\n\n## Answers\n\nForty, as the first section says.`;
export const LINK = "https://visionias.in/current-affairs/news-today/2026-12-27/polity-and-governance/fixture-item";
