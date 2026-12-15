import { expect, it, vi } from "vitest";
import { themes } from "@/lib/speaking/questions";
import { wordCount, wordsPerMinute } from "@/lib/speaking/types";
import { reviewAnswer } from "@/lib/speaking-feedback";

const create = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
  },
}));
const correction = {
  youSaid: "I plays",
  better: "I play",
  why: "Use the base form.",
  category: "grammar",
};
const valid = { coreErrors: [correction], improvedAnswer: "I play.", note: "" };
function reply(content: unknown) {
  create.mockResolvedValueOnce({
    choices: [{ message: { content: JSON.stringify(content) } }],
  });
  return reviewAnswer("What do you do?", "I plays.");
}
it("offers ten unique themes with four distinct questions each", () => {
  expect(new Set(themes.map((t) => t.id)).size).toBe(10);
  for (const t of themes) {
    expect(t.questions).toHaveLength(4);
    expect(new Set(t.questions.map((q) => q.trim()).filter(Boolean)).size).toBe(
      4,
    );
  }
});
it("counts words and speaking rate locally", () => {
  expect(wordCount("  Well, I'm part-time... ")).toBe(3);
  expect(wordsPerMinute({ durationMs: 45000, wordCount: 80 })).toBe(107);
});
it("requests strict structured feedback and removes invented quotes", async () => {
  expect(await reply(valid)).toEqual(valid);
  expect(create.mock.calls[0][0].response_format.json_schema).toMatchObject({
    strict: true,
    schema: { properties: { coreErrors: { maxItems: 3 } } },
  });
  expect(
    (
      await reply({
        ...valid,
        coreErrors: [{ ...correction, youSaid: "They plays" }],
      })
    ).coreErrors,
  ).toEqual([]);
});
it("rejects malformed or excessive feedback", async () => {
  for (const bad of [
    null,
    {},
    { ...valid, note: 2 },
    { ...valid, coreErrors: Array(4).fill(correction) },
    { ...valid, coreErrors: [{ ...correction, category: "score" }] },
  ]) {
    await expect(reply(bad)).rejects.toThrow();
  }
});
