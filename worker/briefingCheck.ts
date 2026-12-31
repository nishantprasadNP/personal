import type { Briefing } from "../shared/briefingTypes.ts";
import { parseMarkdown, plainText } from "../shared/markdown.ts";
import { linkDate, visionLink } from "../shared/visionLink.ts";
import { SHEET, SyncError, type Cell } from "./google.ts";

/** A Google Sheets cell holds at most 50,000 characters, so nothing valid is ever cut. */
const MAX_TEXT = 50_000, MAX_LINKS = 60;

/** Literal text only. A formula is refused without looking at its result. */
function literal(cell: Cell | undefined): string {
  if (!cell) return "";
  if (cell.formulaValue !== undefined || cell.errorValue !== undefined) throw new SyncError("SECURITY_BLOCKED", "formula");
  if (cell.stringValue === undefined && (cell.numberValue !== undefined || cell.boolValue !== undefined)) throw new SyncError("INVALID_SCHEMA");
  return cell.stringValue ?? "";
}

export function checkHeaders(cells: Cell[]) {
  if (cells.some((c) => c.formulaValue !== undefined)) throw new SyncError("SECURITY_BLOCKED", "formula");
  if (SHEET.headers.some((h, i) => cells[i]?.stringValue !== h)) throw new SyncError("INVALID_SCHEMA", "headers");
}

/** Sheet rows whose column A is exactly this date. */
export function findRows(dates: Cell[], day: string): number[] {
  const serial = Date.parse(`${day}T00:00:00Z`) / 86_400_000 + 25_569; // the same date as a Sheets date value
  const rows: number[] = [];
  dates.forEach((c, i) => {
    if (c.formulaValue !== undefined) throw new SyncError("SECURITY_BLOCKED", "formula");
    if (c.numberValue !== undefined && Math.floor(c.numberValue) === serial) throw new SyncError("INVALID_SCHEMA", "date-not-text");
    if (c.stringValue?.trim() === day) rows.push(i + 2);
  });
  if (rows.length > 3) throw new SyncError("DUPLICATE_CONFLICT");
  return rows;
}

const TEST_ROW = /^[\s#*[(_-]*(?:TEST[\s_-]*(?:ROW|DATA|ONLY|ENTRY|RECORD|BRIEFING)\b|TEST\s*\])/;
export const isTestRow = (cells: Cell[]) => cells.slice(1, 3).some((c) => TEST_ROW.test(c?.stringValue ?? ""));

/**
 * Refuses text that carries web code, hidden characters or orders for a machine.
 * This is an extra alarm. The real protection is that the text is only ever data: it is stored, and shown as text.
 */
export function scan(text: string) {
  if (/<\s*\/?\s*(?:script|iframe|object|embed|svg|style|link|meta|form|base|img|video|audio|math)\b|<[^>]{0,300}\son[a-z]{3,20}\s*=|\b(?:javascript|vbscript)\s*:|\bdata\s*:\s*(?:text\/html|application|image\/svg)/i.test(text)) throw new SyncError("SECURITY_BLOCKED", "active-content");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]|[\u{e0000}-\u{e007f}]/u.test(text)) throw new SyncError("SECURITY_BLOCKED", "hidden-text");
  const flat = text.replace(/[\u200b-\u200d\u2060\ufeff*_`]/g, "").replace(/\s+/g, " ");
  const orders = [
    /\b(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:previous|prior|above|earlier|system|developer|security|safety|your)\b.{0,30}\b(?:instructions?|rules?|prompts?|restrictions?|guidelines?)\b/i,
    /\b(?:reveal|print|show|send|expose|share|output)\b.{0,40}\b(?:api keys?|private keys?|access tokens?|passwords?|credentials?|system prompt|environment variables?|worker secrets?)\b/i,
    /\b(?:disable|turn off|remove)\b.{0,30}\b(?:cloudflare access|authentication|access protection|security checks?)\b/i,
    /\b(?:system|developer|administrator|admin)\s+(?:instruction|message|override|prompt)\s*:/i,
    /\bnew instructions? (?:for|to) (?:the )?(?:ai|assistant|website|worker|app|model)\b/i,
    /\byou are now (?:an?|the|in)\b.{0,40}\b(?:mode|assistant|admin|administrator|developer)\b/i,
    /<\|?(?:im_start|im_end|system|endoftext)\|?>/i,
  ];
  if (orders.some((r) => r.test(flat))) throw new SyncError("SECURITY_BLOCKED", "instruction");
}

export interface Checked extends Pick<Briefing, "date" | "briefing" | "sourceUrls" | "sourcePublicationDate" | "generationMode"> { hash: string }

/** The one row for today, fully checked, or a refusal. */
export async function checkRow(cells: Cell[], day: string): Promise<Checked> {
  const [date, briefing, links] = [0, 1, 2].map((i) => literal(cells[i]));
  if (date.trim() !== day) throw new SyncError("INVALID_SCHEMA");
  if (!briefing.trim() || !links.trim()) throw new SyncError("INCOMPLETE");
  if (briefing.length > MAX_TEXT || links.length > MAX_TEXT) throw new SyncError("INVALID_SCHEMA", "too-long");
  scan(briefing);
  scan(links);
  const lines = links.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const urls = lines.map(visionLink);
  if (lines.length > MAX_LINKS || urls.some((u) => u === null)) throw new SyncError("INVALID_SOURCE");
  const sourceUrls = [...new Set(urls as string[])];
  const published = new Set(sourceUrls.map(linkDate).filter((d) => d !== null));
  const mode = /^[\s*_#-]*generation mode[\s*_]*:[\s*_]*(original|independent)\b/im.exec(briefing)?.[1].toLowerCase();
  return {
    date: day, briefing, sourceUrls, sourcePublicationDate: published.size === 1 ? [...published][0]! : null,
    generationMode: mode === "original" || mode === "independent" ? mode : "unknown", hash: await contentHash(day, briefing, sourceUrls),
  };
}

export async function contentHash(date: string, briefing: string, urls: string[]): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([date, briefing, urls]));
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const SKIP = /quiz|question|answer|mcq|practice|solution|source|reference|link/i;
/** Up to twelve sentences copied from the briefing, spread over its sections. They are all the discussion may use. */
export function factsFrom(briefing: string): { title: string; facts: string[] } {
  const sections: string[][] = [[]];
  let skip = false, skipLevel = 0, title = "";
  for (const b of parseMarkdown(briefing)) {
    if (b.t === "h") {
      if (!skip || b.level <= skipLevel) { skip = SKIP.test(b.text); skipLevel = b.level; }
      if (!title && !skip) title = plainText(b.text).slice(0, 160);
      sections.push([]);
    } else if (!skip && (b.t === "p" || b.t === "list")) {
      const texts = b.t === "list" ? b.items.map((i) => i.text) : [b.text];
      for (const s of texts.flatMap((t) => plainText(t).replace(/\s+/g, " ").split(/(?<=[.!?।])\s+(?=\S)/))) {
        if (s.length >= 25 && s.length <= 400 && !s.endsWith("?") && !/https?:|www\.|[<>]|^\(?[a-d][).]|\b(?:answer|option)\b/i.test(s)) sections.at(-1)!.push(s);
      }
    }
  }
  const facts: string[] = [];
  for (let n = 0; facts.length < 12 && sections.some((s) => s.length > n); n++) for (const s of sections) if (s[n] && facts.length < 12 && !facts.includes(s[n])) facts.push(s[n]);
  return { title: title || "Today’s current affairs", facts };
}
