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
it("keeps the transcript hidden until a recording, then analyzes and moves forward only", async () => {
  const fetch = vi.fn(async (url: string) =>
    String(url).includes("/analyze")
      ? Response.json({
          paraphrase: "Stay here",
          components: [],
          clauses: [],
          vocabulary: [],
          grammarNotes: [],
        })
      : Response.json({}),
  );
  vi.stubGlobal("fetch", fetch);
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
        attemptCounts: { repeat: 1 },
        segments: [
          {
            id: "a",
            idx: 0,
            startMs: 0,
            endMs: 700,
            text: "Wait here",
            passedText: "wait here",
          },
          { id: "b", idx: 1, startMs: 800, endMs: 1500, text: "Sure!" },
        ],
      }}
      close={() => {}}
    />,
  );
  const tap = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.queryByText("Show transcript")).toBeNull();
  expect(screen.queryByRole("button", { name: "Prev" })).toBeNull();
  tap("Play original");
  expect(play).toHaveBeenCalledTimes(1);
  // A passed sentence has its result, so its transcript is already open.
  await screen.findByText("Wait here");
  expect(screen.getByRole("button", { name: "Next sentence" }).className).toBe(
    "btn-primary",
  );
  expect(screen.getByRole("button", { name: "Try again" }).className).toBe(
    "btn-secondary",
  );
  tap("Analyze");
  await screen.findByText("Stay here");
  tap("Save to Review");
  await screen.findByText("Saved to Review");
  tap("Next sentence");
  await screen.findByText("Record");
  expect(play).toHaveBeenLastCalledWith(700, 1550);
  expect(screen.queryByText("Sure!")).toBeNull();
  expect(screen.queryByText("Analyze")).toBeNull();
  // Leaving a sentence unpassed counts it as passed and saves that.
  tap("Next");
  await screen.findByText(/^100% passed/);
  expect(fetch).toHaveBeenCalledWith(
    "/api/listening/segments/b/accept",
    expect.objectContaining({ method: "POST" }),
  );
  expect(screen.queryByRole("button", { name: "Prev" })).toBeNull();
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
  ])
    expect(isExactMatch("We're ready!", s)).toBe(false);
  // A contraction and its full form count as the same words.
  expect(isExactMatch("We're ready!", "we are ready")).toBe(true);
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
  expect(playbackRange(pieces, 0)).toEqual([0, 450]);
  expect(playbackRange(pieces, 1)).toEqual([700, 1140]);
  expect(playbackRange(pieces, 2)).toEqual([1100, 1550]);
  expect(playbackRange(pieces, 3)).toEqual([1500, 1850]);
});

it("keeps a session on cancel and removes it after confirmed deletion", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json([
        {
          id: "clip",
          title: "BBC",
          status: "completed",
          createdAt: "2026-12-17",
          segmentCount: 3,
          passedCount: 2,
        },
      ]),
    )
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
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/listening/sessions/clip",
    expect.objectContaining({ method: "DELETE" }),
  );
});

it("shows the pass rate and restores a passed sentence", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({})),
  );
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
        attemptCounts: { repeat: 1 },
        segments: [
          {
            id: "a",
            idx: 0,
            startMs: 0,
            endMs: 700,
            text: "It's ready.",
            passedText: "it is ready",
          },
          { id: "b", idx: 1, startMs: 800, endMs: 1500, text: "Go now." },
        ],
      }}
      close={() => {}}
    />,
  );
  await screen.findByText("50% passed");
  await screen.findByText(/Perfect! Every word matched/);
  expect(screen.getByRole("button", { name: "Next sentence" })).toBeTruthy();
});

it("shows a percentage and resets an active session after confirmation", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json([
        {
          id: "clip",
          title: "BBC",
          status: "active",
          createdAt: "2026-12-17",
          segmentCount: 4,
          passedCount: 3,
        },
      ]),
    )
    .mockResolvedValueOnce(Response.json({ id: "clip" }));
  vi.stubGlobal("fetch", fetch);
  render(<SessionList open={vi.fn()} />);
  await screen.findByText(/75% passed/);
  expect(screen.queryByText(/3 \/ 4/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reset BBC" }));
  fireEvent.click(screen.getByText("Reset session"));
  await screen.findByText(/0% passed/);
  expect(fetch).toHaveBeenLastCalledWith(
    "/api/listening/sessions/clip",
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ reset: true }),
    }),
  );
});
