import { daySchema } from "./calendarSchema.ts";

/** The clean address of an approved Vision IAS current affairs page or PDF, or null. Nothing here opens the link. */
export function visionLink(raw: string): string | null {
  if (raw.length > 1000 || /[\s\\<>"'\u0000-\u001f]/.test(raw) || !/^https:\/\//i.test(raw)) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port || /@/.test(raw.split("/")[2])) return null;
  let path: string;
  try { path = decodeURIComponent(u.pathname); } catch { return null; }
  if (/\/\/|\.\.|[\\<>]/.test(path)) return null;
  const site = u.hostname === "visionias.in" || u.hostname === "www.visionias.in";
  const page = site && /^\/current-affairs\/./.test(path) && !/\.(?:js|exe|zip|apk|dmg|msi|html?x?|svg)$/i.test(path);
  const file = u.hostname === "cdn.visionias.in" && /^\/[^/].*\.pdf$/i.test(path);
  if (!page && !file) return null;
  for (const [k, v] of [...u.searchParams]) {
    if (/^utm_/i.test(k)) u.searchParams.delete(k);
    else if (/:|\/\//.test(v)) return null; // a hidden onward address
  }
  u.hash = "";
  return u.href;
}

/** The publication date in the address, when there is one. */
export function linkDate(url: string): string | null {
  const d = /\/(\d{4}-\d{2}-\d{2})(?:\/|$)/.exec(new URL(url).pathname)?.[1];
  return d && daySchema.safeParse(d).success ? d : null;
}
