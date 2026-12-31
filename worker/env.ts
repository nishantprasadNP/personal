import type { Ai, D1Database, Fetcher, KVNamespace } from "@cloudflare/workers-types";

export interface Env {
  DB: D1Database;
  /** Private scans, book pages and pieces of originals, stored under their checksum. */
  MATERIALS: KVNamespace;
  /** The built site. Reached only through the Worker, after the owner check. */
  ASSETS: Fetcher;
  /** Workers AI. Absent in local tests unless a stand-in is given. */
  AI?: Ai;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  OWNER_EMAIL?: string;
  /** The dedicated read-only service account for the one current affairs sheet. Worker secrets. */
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_PRIVATE_KEY?: string;
}

/** Expected refusals, sent to the browser as `{ error, message }`. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: object = {}) { super(message); }
}
