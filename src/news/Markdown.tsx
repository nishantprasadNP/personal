import { Fragment, type ReactNode } from "react";
import { parseInline, parseMarkdown, type Block } from "../../shared/markdown.ts";
import { visionLink } from "../../shared/visionLink.ts";

/** Only approved Vision IAS addresses become links. Every other address stays plain text. */
function Text({ text }: { text: string }): ReactNode {
  return parseInline(text).map((p, i) => {
    if (p.t === "b") return <strong key={i}><Text text={p.text} /></strong>;
    if (p.t === "i") return <em key={i}><Text text={p.text} /></em>;
    if (p.t === "code") return <code key={i}>{p.text}</code>;
    if (p.t !== "link") return <Fragment key={i}>{p.text}</Fragment>;
    const url = visionLink(p.url);
    return url ? <a key={i} href={url} target="_blank" rel="noopener noreferrer">{p.text}</a> : <Fragment key={i}>{p.text === p.url ? p.text : `${p.text} (${p.url})`}</Fragment>;
  });
}

function View({ b }: { b: Block }): ReactNode {
  if (b.t === "h") {
    const H = (["h3", "h4", "h5", "h6"] as const)[Math.min(3, Math.max(0, b.level - 1))];
    return <H><Text text={b.text} /></H>;
  }
  if (b.t === "quote") return <blockquote><Text text={b.text} /></blockquote>;
  if (b.t === "code") return <pre>{b.text}</pre>;
  if (b.t === "hr") return <hr />;
  if (b.t === "list") return (
    <ul className="md-list">{b.items.map((i, n) => <li key={n} style={{ marginLeft: `${i.depth * 20}px` }}><span aria-hidden={!b.ordered}>{b.ordered && /\d/.test(i.mark) ? i.mark : "•"}</span><span><Text text={i.text} /></span></li>)}</ul>
  );
  if (b.t !== "table") return <p><Text text={b.text} /></p>;
  return (
    <div className="table-wrap"><table className="q-table">
      <thead><tr>{b.head.map((c, n) => <th key={n} scope="col"><Text text={c} /></th>)}</tr></thead>
      <tbody>{b.rows.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}><Text text={c} /></td>)}</tr>)}</tbody>
    </table></div>
  );
}

const isAnswers = (b: Block) => b.t === "h" && /\b(?:answers?|solutions?)\b/i.test(b.text) && !/question|quiz|mcq/i.test(b.text);

/** The whole text, in order. A section that holds only answers is folded, so practice questions can be tried first. */
export function Markdown({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  const out: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t !== "h" || !isAnswers(b)) { out.push(<View key={i} b={b} />); continue; }
    const start = i;
    while (i + 1 < blocks.length) { const next = blocks[i + 1]; if (next.t === "h" && next.level <= b.level) break; i++; }
    out.push(<details key={start}><summary><Text text={b.text} /> (tap to show)</summary>{blocks.slice(start + 1, i + 1).map((x, n) => <View key={n} b={x} />)}</details>);
  }
  return <div className="md">{out}</div>;
}
