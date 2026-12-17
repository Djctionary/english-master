// @vitest-environment jsdom
import SessionList from "@/components/listening/SessionList";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import PracticeView from "@/components/listening/PracticeView";
import { microphoneError } from "@/components/listening/useRecorder";
const play = vi.hoisted(() => vi.fn());
vi.mock("@/components/listening/useSegmentPlayer", async (original) => ({
  ...(await original<
    typeof import("@/components/listening/useSegmentPlayer")
  >()),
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
  expect(play).toHaveBeenLastCalledWith(700, 1650);
  expect(screen.queryByText("Sure!")).toBeNull();
  tap("Prev");
  await screen.findByText("Wait");
  expect(play).toHaveBeenLastCalledWith(0, 800);
});

import { wordDiff } from "@/lib/word-diff";
import { allWordsMatch } from "@/components/listening/RepeatStep";
import { playbackRange } from "@/components/listening/useSegmentPlayer";
const isExactMatch = (a: string, b: string) =>
  allWordsMatch(wordDiff(a, b).ops);
it("only rewards a non-empty word-for-word match", () => {
  expect(isExactMatch("We're ready!", "we’re READY")).toBe(true);
  for (const s of [
    "we're",
    "we're ready now",
    "we're nearly ready",
    "ready we're",
    "we are ready",
  ])
    expect(isExactMatch("We're ready!", s)).toBe(false);
  expect(isExactMatch("...", "")).toBe(false);
});
it("pads within gaps and preserves overlaps", () => {
  const pieces = [
    [0, 400],
    [800, 1100],
    [1140, 1550],
    [1500, 1800],
  ].map(([startMs, endMs], idx) => ({
    startMs,
    endMs,
    idx,
    text: "a",
    id: String(idx),
  }));
  expect(playbackRange(pieces, 0)).toEqual([0, 550]);
  expect(playbackRange(pieces, 1)).toEqual([550, 1140]);
  expect(playbackRange(pieces, 2)).toEqual([1100, 1550]);
  expect(playbackRange(pieces, 3)).toEqual([1500, 1950]);
});

it("keeps a session on cancel and removes it after confirmed deletion", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json([{ id: "clip", title: "BBC", status: "completed",
      createdAt: "2026-12-17", segmentCount: 3 }]))
    .mockResolvedValueOnce(Response.json({ id: "clip" }));
  vi.stubGlobal("fetch", fetch);
  render(<SessionList open={vi.fn()} />);
  const button = await screen.findByRole("button", { name: "Delete BBC" });
  fireEvent.click(button);
  fireEvent.click(screen.getByText("Cancel"));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  fireEvent.click(screen.getByText("Delete session"));
  await screen.findByText("Your clips will appear here.");
  expect(fetch).toHaveBeenLastCalledWith("/api/listening/sessions/clip",
    expect.objectContaining({ method: "DELETE" }));
});
