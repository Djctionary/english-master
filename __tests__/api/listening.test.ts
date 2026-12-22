import { it, expect, vi } from "vitest";
import Database from "better-sqlite3";
import { ListeningStore } from "@/lib/listening-store";
import { GET } from "@/app/api/listening/[...path]/route";
import { transcribe } from "@/lib/elevenlabs-stt";
import { MB } from "@/lib/listening";
let userId = 1;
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
  const [summary] = await (await call("sessions")).json();
  expect(summary).toMatchObject({
    id: session.id,
    segmentCount: 2,
    passedCount: 1,
  });
  // Fixing the reference re-judges earlier attempts.
  const fixed = await (
    await call("segments/" + second.id, "PATCH", { text: "Here we" })
  ).json();
  expect(fixed.passedText).toBe("here we");
  expect((await (await call("sessions")).json())[0].passedCount).toBe(2);
});
