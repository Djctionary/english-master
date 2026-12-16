// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import PracticeView from "@/components/listening/PracticeView";
import { microphoneError } from "@/components/listening/useRecorder";
const play = vi.hoisted(() => vi.fn());
vi.mock("@/components/listening/useSegmentPlayer", () => ({
  useSegmentPlayer: () => ({ play, ready: true, stop: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("distinguishes denied permission from a busy or missing microphone", () => {
  expect(microphoneError({ name: "NotAllowedError" })).toMatch(/site settings/);
  expect(microphoneError({ name: "NotReadableError" })).toMatch(
    /other recording apps/,
  );
  expect(microphoneError({ name: "NotFoundError" })).toMatch(/No microphone/);
});
it("allows replay, explicit analysis, original phrase playback and per-sentence reveal", async () => {
  const fetch = vi.fn(async () =>
    Response.json({
      paraphrase: "Stay here",
      components: [],
      clauses: [],
      vocabulary: [],
      grammarNotes: [],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const words = [
    { text: "Wait", start: 0, end: 0.25 },
    { text: "here", start: 0.3, end: 0.7 },
  ];
  render(
    <PracticeView
      initial={{
        session: {
          id: "s",
          title: "Dialogue",
          createdAt: "",
          status: "active",
          currentIndex: 0,
          durationMs: 1500,
        },
        attemptCounts: { repeat: 0, dictation: 0 },
        segments: [
          { id: "a", idx: 0, words, startMs: 0, endMs: 700, text: "Wait here" },
          { id: "b", idx: 1, startMs: 800, endMs: 1500, text: "Sure!" },
        ],
      }}
      close={() => {}}
    />,
  );
  const tap = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.queryByText(/dictation/i)).toBeNull();
  tap("Play original");
  tap("Play original");
  expect(play).toHaveBeenCalledTimes(2);
  tap("Show transcript");
  tap("here");
  tap("Play selection");
  expect(play).toHaveBeenLastCalledWith(300, 700);
  expect(fetch).not.toHaveBeenCalled();
  tap("Analyze");
  await screen.findByText("Stay here");
  expect(fetch).toHaveBeenCalledTimes(1);
  tap("Save to Review");
  await screen.findByText("Saved to Review");
  tap("Next");
  await screen.findByText("Show transcript");
  expect(screen.queryByText("Sure!")).toBeNull();
  tap("Prev");
  await screen.findByText("Wait");
});
