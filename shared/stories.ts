import { visionLink } from "./visionLink.ts";

/** The same article whatever tracking text, "www." or final slash its link carries. */
export const articleKey = (url: string) => { const u = new URL(visionLink(url) ?? url); return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, ""); };
/** Vision IAS puts its short items together on one page, so that link alone does not name a story. */
export const isSharedPage = (url: string) => /\/also-in-news$/.test(articleKey(url));
/** One story: its article, plus the named section on a shared page. Never its position or its title. */
export const storyKey = (i: { url: string; sectionKey?: string }) => articleKey(i.url) + (i.sectionKey ? `#${i.sectionKey}` : "");
/** "India’s 2035 targets" becomes "indias-2035-targets". */
export const sectionSlug = (title: string) => title.normalize("NFKD").replace(/[\u0300-\u036f'\u2018\u2019]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
