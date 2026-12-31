// TEST DOUBLE ONLY. An invented question bank for the invented 2018 paper: 20 questions, every page the same test picture.
import { createHash } from "node:crypto";
import type { Bank } from "../../cloud/bank.ts";
import type { SourceBundle } from "../../cloud/bundle.ts";

/** Questions 1 to 20 have answer C, except 3 (dropped) and 4 (provisional). Every quiz question of 2018 is linked. */
export function fakeBankPack(bundle: SourceBundle): Bank {
  const data = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from("TEST PAGE")]), sha256 = createHash("sha256").update(data).digest("hex");
  const numbers = Array.from({ length: 20 }, (_, i) => i + 1);
  const state = (n: number) => (n === 3 ? "withdrawn" : n === 4 ? "provisional" : "verified");
  const linked = bundle.items.map((i) => ({ id: i.itemId, source: JSON.parse(i.itemJson).source })).filter((i) => i.source.year === 2018);
  return {
    rows: {
      bank_paper: [["2018-P1", 2018, "Prelims", "GS I", "A", 20, "https://example.org/paper.pdf"], ["2018-M1", 2018, "Mains", "GS I", null, 1, "https://example.org/mains.pdf"]],
      bank_scan: [["2018-P1", 3, sha256], ["2018-M1", 2, sha256]],
      bank_question: [...numbers.map((n) => ["2018-P1", n, { withdrawn: "dropped", provisional: "provisional", verified: "scored" }[state(n)], "[3]", "[1,0.5]"]), ["2018-M1", 1, "reading", "[2]", null]],
      bank_answer: numbers.map((n) => ["2018-P1", n, state(n), n === 3 ? null : "C", "https://example.org/key.pdf", "TEST HOST",
        n === 3 ? null : `TEST_WHY_${n}`, n === 3 ? null : JSON.stringify({ A: "TEST_A", B: "TEST_B", C: `TEST_WHY_${n}`, D: "TEST_D" }), n === 3 ? null : '["https://example.org/ref"]']),
      bank_link: linked.map((l) => [l.id, "2018-P1", l.source.number, null]),
    },
    pieces: [{ key: `scan/${sha256}`, sha256, bytes: data.length, original: null, seq: 0 }],
    read: () => data,
  };
}
