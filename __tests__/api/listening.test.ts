import { it, expect, vi } from "vitest";
import Database from "better-sqlite3";
import { ListeningStore } from "@/lib/listening-store";
import { GET } from "@/app/api/listening/[...path]/route";
import { transcribe } from "@/lib/elevenlabs-stt";
import { MB } from "@/lib/listening";
let userId = 1;
vi.mock("@/lib/openai", () => ({
  generateAudio: vi.fn(async () => ({
    filename: "a.mp3",
    data: Buffer.from("audio"),
  })),
  analyzeSentence: vi.fn(async () => ({ correctedSentence: "Hello!" })),
}));
vi.mock("@/lib/sentence-store", () => ({
  initDatabase: vi.fn(),
  getUserVoiceId: vi.fn(),
  findSentenceByText: vi.fn(),
  insertSentence: vi.fn(async () => ({ id: 7 })),
}));
vi.mock("@/lib/listening-segmentation", async () => ({
  segmentClip: (await import("@/lib/segment")).segment,
}));
vi.mock("@/lib/auth", () => ({ getAuthFromCookie: () => ({ userId }) }));
vi.mock("@/lib/elevenlabs-stt", () => ({ transcribe: vi.fn() }));
vi.mock("@/lib/listening-store", async (original) => ({
  ...(await original<typeof import("@/lib/listening-store")>()),
  listeningStore: () => store,
}));
const db = new Database(":memory:");
db.exec(
  "CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1),(2)",
);
const store = new ListeningStore(db);
function call(path: string, method = "GET", data?: object) {
  return GET(
    new Request("http://localhost/api/listening/" + path, {
      method,
      body: data instanceof FormData ? data : JSON.stringify(data),
    }),
    { params: Promise.resolve({ path: path.split("/") }) },
  );
}
function upload(name = "clip.mp3", size = 10, key = "file") {
  const form = new FormData();
  form.set(key, new Blob([new Uint8Array(size)], { type: "audio/mpeg" }), name);
  return form;
}
const stt = vi.mocked(transcribe);
it("rejects invalid, oversized, silent and failed uploads", async () => {
  expect((await call("sessions", "POST", upload("test.exe"))).status).toBe(400);
  expect(
    (await call("sessions", "POST", upload("a.mp3", 4 * MB + 1))).status,
  ).toBe(413);
  stt
    .mockResolvedValueOnce({ text: "", words: [] })
    .mockRejectedValueOnce(Error());
  expect((await call("sessions", "POST", upload())).status).toBe(422);
  expect((await call("sessions", "POST", upload())).status).toBe(502);
});
it("isolates sessions and removes audio without losing history", async () => {
  const text = "Here we go. One more sentence.";
  stt.mockResolvedValue({
    text,
    words: text.split(" ").map((text, i) => ({ text, start: i, end: i + 0.5 })),
  });
  const created = await call("sessions", "POST", upload());
  expect(created.status).toBe(201);
  const { session, segments } = await created.json();
  const s = "sessions/" + session.id,
    p = "segments/" + segments[0].id;
  userId = 2;
  expect(await (await call("sessions")).json()).toEqual([]);
  for (const res of [
    await call(s),
    await call(s + "/audio"),
    await call(s, "PATCH", { status: "completed" }),
    await call(p, "PATCH", { text: "new" }),
    await call(p + "/repeat", "POST", upload()),
  ])
    expect(res.status).toBe(404);
  userId = 1;
  expect((await call(s + "/audio")).headers.get("cache-control")).toBe(
    "private, no-store",
  );
  expect((await call(s, "PATCH", { currentIndex: 1 })).status).toBe(200);
  expect((await call(p, "PATCH", { text: "Here we go!" })).status).toBe(200);
  expect(
    (await call(p + "/dictation", "POST", { typedText: "Hi" })).status,
  ).toBe(404);
  expect(
    (await call(p + "/repeat", "POST", upload("a.webm", MB + 1, "audio")))
      .status,
  ).toBe(413);
  expect(
    (await call(p + "/repeat", "POST", upload("a.webm", 10, "audio"))).status,
  ).toBe(200);
  expect(db.prepare("SELECT * FROM repeat_attempts").get()).toEqual({
    id: expect.any(String),
    segment_id: segments[0].id,
    user_id: 1,
    created_at: expect.any(String),
    stt_text: text,
    passed: 0,
  });
  expect((await call(s, "PATCH", { status: "completed" })).status).toBe(200);
  expect((await call(s + "/audio")).status).toBe(410);
  expect(
    db.prepare("SELECT audio_data FROM listening_sessions").pluck().get(),
  ).toBeNull();
  expect(await (await call(s)).json()).toMatchObject({
    session: { currentIndex: 1, status: "completed" },
    attemptCounts: { repeat: 1 },
  });
});

it("keeps speaker timings on resume, analyzes privately and saves only on request", async () => {
  const { analyzeSentence, generateAudio } = await import("@/lib/openai");
  const { findSentenceByText, insertSentence } =
    await import("@/lib/sentence-store");
  const words = [{ text: "Hey!", start: 0, end: 0.7, speaker: "A" }];
  stt.mockResolvedValue({ text: "Hey!", words });
  const { session, segments } = await (
    await call("sessions", "POST", upload())
  ).json();
  expect(stt).toHaveBeenLastCalledWith(expect.any(Buffer), "audio/mpeg", true);
  expect((await store.get(1, session.id))?.segments[0].words).toEqual(words);
  const p = "segments/" + segments[0].id;
  userId = 2;
  expect((await call(p + "/analyze", "POST")).status).toBe(404);
  expect((await call(p + "/review", "POST")).status).toBe(404);
  userId = 1;
  expect((await call(p + "/review", "POST")).status).toBe(409);
  for (let i = 0; i < 2; i++) {
    const data = await (await call(p + "/analyze", "POST")).json();
    expect(data.inReview).toBe(false);
    expect(data.correctedSentence).toBe("Hey!");
  }
  expect(analyzeSentence).toHaveBeenCalledTimes(1);
  expect(generateAudio).not.toHaveBeenCalled();
  vi.mocked(generateAudio).mockRejectedValueOnce(Error("offline"));
  expect((await call(p + "/review", "POST")).status).toBe(502);
  expect(insertSentence).not.toHaveBeenCalled();
  expect((await call(p + "/review", "POST")).status).toBe(200);
  expect(insertSentence).toHaveBeenCalledWith(
    expect.objectContaining({ sentence: "Hey!", audioFilename: "a.mp3" }),
    1,
    Buffer.from("audio"),
  );
  vi.mocked(findSentenceByText).mockResolvedValueOnce({
    id: 7,
    audioFilename: "a.mp3",
  } as Awaited<ReturnType<typeof findSentenceByText>>);
  expect((await call(p + "/review", "POST")).status).toBe(200);
  expect(insertSentence).toHaveBeenCalledTimes(1);
  vi.mocked(findSentenceByText).mockResolvedValueOnce({
    id: 7,
    audioFilename: "a.mp3",
    analysis: { paraphrase: "Existing card" },
  } as Awaited<ReturnType<typeof findSentenceByText>>);
  expect(await (await call(p + "/analyze", "POST")).json()).toMatchObject({
    inReview: true,
    paraphrase: "Existing card",
  });
  expect(analyzeSentence).toHaveBeenCalledTimes(1);
  const fixed = await (await call(p, "PATCH", { text: "Hi!" })).json();
  expect(fixed.words).toBeUndefined();
  expect((await call(p + "/review", "POST")).status).toBe(409);
});

it("deletes only owned sessions and cascades to their practice history", async () => {
  const created = await store.create(
    1,
    "Sample",
    Buffer.from("a"),
    "audio/mpeg",
    [{ text: "Wait", startMs: 0, endMs: 500 }],
  );
  const id = created.segments[0].id;
  const path = "sessions/" + created.session.id;
  await store.attempt(1, id, "Wait", true);
  userId = 2;
  try {
    expect((await call(path, "DELETE")).status).toBe(404);
  } finally {
    userId = 1;
  }
  expect((await call(path, "DELETE")).status).toBe(200);
  expect((await call(path)).status).toBe(404);
  expect(
    db.prepare("SELECT id FROM repeat_attempts WHERE segment_id=?").get(id),
  ).toBeUndefined();
  expect(
    db.prepare("SELECT id FROM listening_segments WHERE id=?").get(id),
  ).toBeUndefined();
  const other = await store.create(1, "Done", Buffer.from("a"), "audio/mpeg", [
    { text: "Stop", startMs: 0, endMs: 500 },
  ]);
  await store.update(1, other.session.id, null);
  expect((await call("sessions/" + other.session.id, "DELETE")).status).toBe(
    200,
  );
});

it("saves perfect repeats and reports the pass rate", async () => {
  const text = "It's one. Here we go.";
  stt.mockResolvedValueOnce({
    text,
    words: text.split(" ").map((text, i) => ({ text, start: i, end: i + 0.5 })),
  });
  const { session, segments } = await (
    await call("sessions", "POST", upload())
  ).json();
  const [first, second] = segments;
  expect(first.text).toBe("It's one.");
  const say = async (id: string, said: string) => {
    stt.mockResolvedValueOnce({
      text: said,
      words: [{ text: said, start: 0, end: 1 }],
    });
    return (
      await call(
        "segments/" + id + "/repeat",
        "POST",
        upload("a.webm", 10, "audio"),
      )
    ).json();
  };
  expect((await say(first.id, "it is one")).passed).toBe(true);
  expect((await say(second.id, "here we")).passed).toBe(false);
  const reopened = await (await call("sessions/" + session.id)).json();
  expect(
    reopened.segments.map((s: { passedText?: string }) => s.passedText),
  ).toEqual(["it is one", undefined]);
  const summary = (await (await call("sessions")).json()).find(
    (s: { id: string }) => s.id === session.id,
  );
  expect(summary).toMatchObject({ segmentCount: 2, passedCount: 1 });
  // Fixing the reference re-judges earlier attempts.
  const fixed = await (
    await call("segments/" + second.id, "PATCH", { text: "Here we" })
  ).json();
  expect(fixed.passedText).toBe("here we");
});

it("counts Next as a pass, only moves forward and resets on request", async () => {
  const text = "One. Two. Three.";
  stt.mockResolvedValueOnce({
    text,
    words: text.split(" ").map((text, i) => ({ text, start: i, end: i + 0.5 })),
  });
  const { session, segments } = await (
    await call("sessions", "POST", upload())
  ).json();
  const s = "sessions/" + session.id;
  const rate = async () =>
    (await (await call("sessions")).json()).find(
      (x: { id: string }) => x.id === session.id,
    ).passedCount;
  expect(await rate()).toBe(0);
  expect(
    (await call("segments/" + segments[0].id + "/accept", "POST")).status,
  ).toBe(200);
  expect((await call(s, "PATCH", { currentIndex: 2 })).status).toBe(200);
  expect(await rate()).toBe(1);
  const reopened = await (await call(s)).json();
  expect(reopened.segments.map((x: { passed: boolean }) => x.passed)).toEqual([
    true,
    false,
    false,
  ]);
  // Going back is refused until the session is reset.
  expect((await call(s, "PATCH", { currentIndex: 1 })).status).toBe(404);
  userId = 2;
  expect((await call(s, "PATCH", { reset: true })).status).toBe(404);
  expect(
    (await call("segments/" + segments[1].id + "/accept", "POST")).status,
  ).toBe(404);
  userId = 1;
  const again = await call(s, "PATCH", { reset: true });
  expect(again.status).toBe(200);
  expect((await again.json()).currentIndex).toBe(0);
  expect(await rate()).toBe(0);
  expect((await call(s, "PATCH", { currentIndex: 1 })).status).toBe(200);
});
