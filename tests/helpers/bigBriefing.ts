/** A made-up day: 5 main articles and 9 named briefs on 6 links, plus an older topic, revision and a quiz. Nothing here is real news. */
const at = (day: string, path: string) => `https://visionias.in/current-affairs/news-today/${day}/${path}`;
const CATEGORY = ["environment", "economy", "polity-and-governance", "society", "international-relations"];
export function bigBriefing(day: string, { briefs = 9, broken = false } = {}) {
  const mains = CATEGORY.map((c, n) => at(day, `${c}/fixture-${n + 1}`)), shared = at(day, "also-in-news"), old = at("2026-11-02", "economy/fixture-old");
  const body = [
    `# UPSC Daily Briefing`, `Source edition date: ${day}`, `## Main articles`,
    ...mains.map((u, n) => `### ${n + 1}. FIXTURE main ${n + 1}\n\n${n ? `The FIXTURE body ${n + 1} met.\n\n- It has ${n + 1}0 members.` : "Q: What is FIXTURE one?\nA: It is a made-up body.\n\nQ: Who runs it?\nA: Nobody."}\n\n#### Why it matters\n\nIt is only a test.\n\n${broken && n === 2 ? "Source: missing" : `Source: ${n % 2 ? `[Vision IAS](${u})` : u}`}`),
    `## Also in News`, `Source: ${shared}`,
    ...Array.from({ length: briefs }, (_, n) => `### ${n ? `FIXTURE brief ${n + 1}` : "GDP back series"}\n${n === 1 ? "Subject: Geography\n" : ""}A single made-up sentence number ${n + 1}.`),
    `## Historical review`, `### FIXTURE old topic\n\nAn older made-up topic. ${old}`, `## Quick revision\n\n- FIXTURE one is made up.`, `## Practice quiz\n\n### Question 1\n\nWhat is it? ${mains[0]}\n\n### Answers\n\n1. A test.`,
  ].join("\n\n");
  return { body, links: [...mains, shared, old].join("\n"), mains, shared };
}
