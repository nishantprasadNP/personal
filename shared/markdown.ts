/** A small Markdown reader. It returns plain data, never HTML, so nothing in the text can run. */
export type Block =
  | { t: "h"; level: number; text: string }
  | { t: "p" | "quote" | "code"; text: string }
  | { t: "list"; ordered: boolean; items: { text: string; depth: number; mark: string }[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "hr" };

const LIST = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;
const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) out.push({ t: "p", text: para.join("\n") }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(line);
    const item = LIST.exec(line);
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      out.push({ t: "code", text: code.join("\n") });
    } else if (!line.trim()) flush();
    else if (heading) { flush(); out.push({ t: "h", level: heading[1].length, text: heading[2].replace(/\s#+\s*$/, "").trim() }); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push({ t: "hr" }); }
    else if (line.includes("|") && /^[\s|:-]*-[\s|:-]*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("|")) {
      flush();
      const head = cells(line), rows: string[][] = [];
      for (i++; i + 1 < lines.length && lines[i + 1].includes("|") && lines[i + 1].trim(); i++) rows.push(cells(lines[i + 1]));
      out.push({ t: "table", head, rows });
    } else if (/^\s*>/.test(line)) { flush(); out.push({ t: "quote", text: line.replace(/^\s*>\s?/, "") }); }
    else if (item) {
      flush();
      const entry = { text: item[3], depth: Math.min(3, Math.floor(item[1].replace(/\t/g, "  ").length / 2)), mark: item[2] };
      const ordered = /\d/.test(item[2]), last = out.at(-1);
      if (last?.t === "list" && lines[i - 1]?.trim() && (last.ordered === ordered || entry.depth > 0)) last.items.push(entry);
      else out.push({ t: "list", ordered, items: [entry] });
    } else {
      const last = out.at(-1);
      // An indented line straight after a list item continues it.
      if (!para.length && last?.t === "list" && /^\s{2,}/.test(line) && lines[i - 1]?.trim()) last.items.at(-1)!.text += `\n${line.trim()}`;
      else para.push(line.trim());
    }
  }
  flush();
  return out;
}

export type Inline = { t: "text" | "b" | "i" | "code"; text: string } | { t: "link"; text: string; url: string };
const INLINE = /`([^`\n]{1,500})`|\*\*((?:(?!\*\*)[^]){1,2000})\*\*|__([^_\n]{1,2000})__|(?<![*\w])\*([^*\s][^*\n]{0,1000})\*(?![*\w])|(?<![_\w])_([^_\s][^_\n]{0,1000})_(?![_\w])|(!?)\[([^\]\n]{0,300})\]\(\s*([^)\s]{1,2000})[^)\n]{0,200}\)|(https?:\/\/[^\s<>()\]"']{1,2000})/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  const plain = (s: string) => { if (s) out.push({ t: "text", text: s }); };
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ t: "code", text: m[1] });
    else if (m[2] ?? m[3]) out.push({ t: "b", text: (m[2] ?? m[3])! });
    else if (m[4] ?? m[5]) out.push({ t: "i", text: (m[4] ?? m[5])! });
    else if (m[9]) {
      const tail = /[.,;:!?]+$/.exec(m[9])?.[0] ?? "";
      const url = m[9].slice(0, m[9].length - tail.length);
      out.push({ t: "link", text: url, url });
      plain(tail);
    } else if (m[6]) plain(m[7]); // a picture is never loaded: only its description stays
    else out.push({ t: "link", text: m[7] || m[8], url: m[8] });
  }
  plain(text.slice(at));
  return out;
}

export const plainText = (text: string): string => parseInline(text).map((p) => (p.t === "b" || p.t === "i" ? plainText(p.text) : p.text)).join("");
