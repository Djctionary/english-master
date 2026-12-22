import { it, expect, vi, afterEach } from "vitest";
import { segmentClip } from "@/lib/listening-segmentation";
import { transcribe } from "@/lib/elevenlabs-stt";
const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/openai", () => ({
  getOpenAIClient: () => ({ chat: { completions: { create } } }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("uses AI indices without accepting rewritten text and falls back on failure", async () => {
  vi.stubEnv("OPENAI_API_KEY", "mock");
  const words = ["Wait", "here"].map((text, i) => ({
    text,
    start: i,
    end: i + 0.9,
  }));
  create
    .mockResolvedValueOnce({
      choices: [{ message: { content: '{"ends":[0,1],"text":"incorrect"}' } }],
    })
    .mockRejectedValueOnce(Error("timeout"));
  expect((await segmentClip(words)).map((p) => p.text)).toEqual([
    "Wait",
    "here",
  ]);
  expect((await segmentClip(words)).map((p) => p.text)).toEqual(["Wait here"]);
});
it("preserves speaker labels and enables diarization only on request", async () => {
  vi.stubEnv("ELEVENLABS_API_KEY", "mock");
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    const form = options.body as FormData;
    return Response.json({
      text: "Hi",
      words: [
        {
          type: "word",
          text: "Hi",
          start: 0,
          end: 1,
          speaker_id: form.get("diarize") === "true" ? "A" : undefined,
        },
      ],
    });
  });
  vi.stubGlobal("fetch", fetch);
  expect(
    (await transcribe(Buffer.from("a"), "audio/mpeg", true)).words[0].speaker,
  ).toBe("A");
  expect(
    (await transcribe(Buffer.from("a"), "audio/webm")).words[0].speaker,
  ).toBeUndefined();
});
