import { it, expect } from "vitest";
import fc from "fast-check";
import { segment } from "@/lib/segment";
import { wordDiff } from "@/lib/word-diff";
function words(text: string) {
  return text.split(" ").map((text, i) => ({ text, start: i, end: i + 0.5 }));
}
it("splits punctuation, respects abbreviations and preserves short replies", () => {
  expect(segment(words("Dr. Smith left. Where is he? Here!"))).toMatchObject([
    { text: "Dr. Smith left.", startMs: 0, endMs: 2500 },
    { text: "Where is he?", startMs: 3e3, endMs: 5500 },
    { text: "Here!", startMs: 6000, endMs: 6500 },
  ]);
});
it("waits for a comma or pause in long speech", () => {
  const text = "a ".repeat(15) + "b, c d e";
  expect(segment(words(text))[1].startMs).toBe(16000);
  const timed = words("a ".repeat(31) + "c d e").map(({ text }, i) => ({
    text,
    start: i * 0.47 + (i > 30 ? 1 : 0),
    end: i * 0.47 + 0.1 + (i > 30 ? 1 : 0),
  }));
  expect(segment(timed)[1].text).toBe("c d e");
});
it("aligns common words while retaining original spelling", () => {
  const result = wordDiff("It's really nice today!", "it’s nice outside now");
  expect(result.ops.map((o) => o.type)).toEqual([
    "match",
    "missing",
    "match",
    "substitute",
    "extra",
  ]);
  expect(result.accuracy).toBe(0.5);
  expect(wordDiff("Hello, WORLD.", "hello world").accuracy).toBe(1);
});
it("matches arbitrary text against itself", () =>
  fc.assert(
    fc.property(fc.string(), (s) =>
      wordDiff(s, s).ops.every((o) => o.type === "match"),
    ),
  ));

it("never joins different speakers even when the model requests one sentence", () => {
  const dialogue = words("Wait what now").map((w, i) => ({
    ...w,
    speaker: i ? "B" : "A",
  }));
  const result = segment(dialogue, [2]);
  expect(result.map((p) => p.text)).toEqual(["Wait", "what now"]);
  expect(result.flatMap((p) => p.words)).toEqual(dialogue);
});

it("accepts semantic boundaries and rejects partial, duplicate or unordered indices", () => {
  const input = words("one two three four");
  expect(segment(input, [1, 3]).map((p) => p.text)).toEqual([
    "one two",
    "three four",
  ]);
  for (const ends of [[1], [1, 1, 3], [2, 1, 3], [-1, 3], [0.5, 3], null])
    expect(segment(input, ends)).toEqual(segment(input));
});

it("preserves original tokens and timestamps across local splits", () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom("Dr.", "hey!", "a", "b,", "c?")),
      (tokens) => {
        const input = tokens.map((text, i) => ({
          text,
          start: i,
          end: i + 0.3,
        }));
        expect(segment(input).flatMap((p) => p.words)).toEqual(input);
      },
    ),
  );
});

it("treats contractions as matches, shown as minor", () => {
  const cases: [string, string][] = [
    ["It's really nice.", "it is really nice"],
    ["I have a dog", "I've a dog"],
    ["I do not know", "I don't know"],
    ["We'll go", "we will go"],
  ];
  for (const [ref, said] of cases) {
    const result = wordDiff(ref, said);
    expect(result.perfect).toBe(true);
    expect(result.accuracy).toBe(1);
    expect(result.ops.some((o) => o.type === "minor")).toBe(true);
  }
  expect(wordDiff("It's fine", "it is fine").ops[0]).toEqual({
    type: "minor",
    ref: "It's",
    hyp: "it is",
  });
});
it("keeps possessives and real errors as errors", () => {
  expect(wordDiff("John's dog", "Johns dog").perfect).toBe(false);
  expect(wordDiff("It's fine", "it fine").perfect).toBe(false);
  expect(wordDiff("", "hello").perfect).toBe(false);
  expect(wordDiff("Hello, WORLD.", "hello world").perfect).toBe(true);
});
