import { importPKCS8, SignJWT } from "jose";
import type { SyncStatus } from "../shared/briefingTypes.ts";
import type { Env } from "./env.ts";

/** The only spreadsheet, tab and columns this app may read. Fixed here: no request, setting or stored value can change them. */
export const SHEET = Object.freeze({
  id: "1Nwkn-9SXBdG-8S0KtYGeoKLDbo_yr-_3tEd9BImEwa8", title: "UPSC 2027 – Daily Current Affairs",
  tab: "Briefings", tabId: 1133102844, headers: Object.freeze(["Date (IST)", "Daily briefing", "Vision IAS source links"]),
});
export const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEET_URL = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET.id}`;
export const MAX_ROWS = 5_000;
const MAX_REPLY = 1_500_000, TIMEOUT = 10_000;

/** A refusal with a fixed code. It never carries Google's text, the sheet's text or a credential. */
export class SyncError extends Error {
  constructor(public status: SyncStatus, public reason: string | null = null) { super(status); }
}

export interface Cell { stringValue?: string; numberValue?: number; boolValue?: boolean; formulaValue?: string; errorValue?: unknown }
interface Reply {
  spreadsheetId?: string; properties?: { title?: string };
  sheets?: { properties?: { sheetId?: number; title?: string; sheetType?: string; gridProperties?: { rowCount?: number; columnCount?: number } }; data?: { rowData?: { values?: { userEnteredValue?: Cell }[] }[] }[] }[];
}
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** One bounded call. A second try only for a network fault or a Google 5xx. */
async function send(fetcher: Fetch, url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null;
    try { res = await fetcher(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT) }); } catch { /* network fault or timeout */ }
    if (res && res.status < 500) {
      if (res.status === 0 || (res.status >= 300 && res.status < 400)) throw new SyncError("SECURITY_BLOCKED", "redirect");
      return res;
    }
    if (attempt) throw new SyncError("NETWORK_ERROR");
    await new Promise((r) => setTimeout(r, 500));
  }
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => { throw new SyncError("NETWORK_ERROR"); });
  if (text.length > MAX_REPLY) throw new SyncError("INVALID_SCHEMA", "too-long");
  try { return JSON.parse(text); } catch { throw new SyncError("PROCESSING_ERROR"); }
}

/** A short-lived read-only token for the dedicated service account. Used once and never stored or logged. */
async function signIn(env: Env, now: Date, fetcher: Fetch): Promise<string> {
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim(), pem = env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!email || !pem) throw new SyncError("AUTHENTICATION_FAILED", "missing-credentials");
  if (!/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(email)) throw new SyncError("AUTHENTICATION_FAILED");
  const at = Math.floor(now.getTime() / 1000);
  let assertion: string;
  try {
    // No `sub`: the service account never acts as a person.
    assertion = await new SignJWT({ scope: SCOPE }).setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(email).setAudience(TOKEN_URL).setIssuedAt(at).setExpirationTime(at + 600).sign(await importPKCS8(pem, "RS256"));
  } catch { throw new SyncError("AUTHENTICATION_FAILED"); }
  const res = await send(fetcher, TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString() });
  if (res.status === 429) throw new SyncError("RATE_LIMITED");
  if (!res.ok) throw new SyncError("AUTHENTICATION_FAILED");
  const token = ((await readJson(res)) as { access_token?: unknown } | null)?.access_token;
  if (typeof token !== "string" || !token) throw new SyncError("AUTHENTICATION_FAILED");
  return token;
}

/** Three fixed GET requests. There is no way to name another file, tab, column or method. */
export async function openSheet(env: Env, now: Date, fetcher: Fetch = (u, i) => fetch(u, i)) {
  const token = await signIn(env, now, fetcher);

  async function get(fields: string, ranges: string[] = []): Promise<Reply> {
    const query = new URLSearchParams({ fields });
    for (const r of ranges) query.append("ranges", r);
    const res = await send(fetcher, `${SHEET_URL}?${query}`, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new SyncError("AUTHENTICATION_FAILED");
    if (res.status === 403) {
      const off = /SERVICE_DISABLED|accessNotConfigured/.test((await res.text().catch(() => "")).slice(0, 10_000));
      throw new SyncError("ACCESS_DENIED", off ? "api-disabled" : null);
    }
    if (res.status === 404) throw new SyncError("ACCESS_DENIED");
    if (res.status === 429) throw new SyncError("RATE_LIMITED");
    if (!res.ok) throw new SyncError("PROCESSING_ERROR");
    const reply = (await readJson(res)) as Reply | null;
    // Checked on every reply, not only the first.
    if (reply?.spreadsheetId !== SHEET.id || !Array.isArray(reply.sheets)) throw new SyncError("SECURITY_BLOCKED", "identity");
    if (reply.sheets.length > 1) throw new SyncError("SECURITY_BLOCKED", "extra-tab");
    const tab = reply.sheets[0]?.properties;
    if (tab?.sheetId !== SHEET.tabId || tab.title !== SHEET.tab) throw new SyncError("SECURITY_BLOCKED", "identity");
    return reply;
  }
  const cellFields = "spreadsheetId,sheets(properties(sheetId,title),data(rowData(values(userEnteredValue))))";
  const rowsOf = (reply: Reply, n: number): Cell[][] => (reply.sheets![0].data?.[n]?.rowData ?? []).map((r) => (r?.values ?? []).map((v) => v?.userEnteredValue ?? {}));

  return {
    /** Confirms the file and its only tab, and returns how many rows the grid has. */
    async rows(): Promise<number> {
      const reply = await get("spreadsheetId,properties(title),sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)))");
      const tab = reply.sheets![0].properties!;
      if (reply.properties?.title !== SHEET.title) throw new SyncError("SECURITY_BLOCKED", "identity");
      const { rowCount = 0, columnCount = 0 } = tab.gridProperties ?? {};
      if ((tab.sheetType ?? "GRID") !== "GRID" || columnCount < 3 || !Number.isSafeInteger(rowCount) || rowCount < 1 || rowCount > MAX_ROWS) throw new SyncError("INVALID_SCHEMA");
      return rowCount;
    },
    /** The three headings, and column A only. */
    async dates(rowCount: number): Promise<{ headers: Cell[]; dates: Cell[] }> {
      const last = bounded(rowCount);
      const reply = await get(cellFields, [`${SHEET.tab}!A1:C1`, ...(last > 1 ? [`${SHEET.tab}!A2:A${last}`] : [])]);
      return { headers: rowsOf(reply, 0)[0] ?? [], dates: rowsOf(reply, 1).map((r) => r[0] ?? {}) };
    },
    /** Columns A to C of the given rows. */
    async read(rows: number[]): Promise<Cell[][]> {
      if (!rows.length || rows.length > 3) throw new SyncError("PROCESSING_ERROR");
      const reply = await get(cellFields, rows.map((n) => `${SHEET.tab}!A${bounded(n)}:C${bounded(n)}`));
      return rows.map((_, i) => rowsOf(reply, i)[0] ?? []);
    },
  };
}

function bounded(n: number): number {
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_ROWS) throw new SyncError("PROCESSING_ERROR");
  return n;
}
