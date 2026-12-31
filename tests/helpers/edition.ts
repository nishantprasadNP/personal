/** A made-up edition. Nothing here is real news. */
export const story = (n: number, day: string, over: object = {}) => ({
  subject: ["Environment", "Economics", "Polity", "History"][(n - 1) % 4], title: `TEST story number ${n}`, url: `https://visionias.in/current-affairs/test/${day}/item-${n}`,
  exchanges: [1, 2].map((k) => ({ factId: `S${n}F${k}`, asha: `What is TEST point ${n}.${k}?`, kabir: `This is TEST answer ${n}.${k} about nothing real.` })), ...over,
});
export const brief = (n: number, day: string, over: object = {}) =>
  story(n, day, { subject: "Other", title: `TEST brief number ${n}`, url: `https://visionias.in/current-affairs/test/${day}/also-in-news`, kind: "brief", sectionKey: `test-brief-${n}`, exchanges: [{ factId: `S${n}F1`, asha: `What is TEST brief ${n}?`, kabir: `This is TEST brief answer ${n}.` }], ...over });
export const edition = (day: string, ...stories: unknown[]) => ({ editionDate: day, stories });
