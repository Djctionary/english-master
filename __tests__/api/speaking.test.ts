import { it, expect, vi, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { SpeakingStore } from "@/lib/speaking-store";
import { GET } from "@/app/api/speaking/[...path]/route";
import { transcribe } from "@/lib/elevenlabs-stt";
import { generateAudio } from "@/lib/openai";
import { reviewAnswer } from "@/lib/speaking-feedback";
let userId = 1;
vi.mock("@/lib/auth", () => ({ getAuthFromCookie: () => ({ userId }) }));
vi.mock("@/lib/speaking-store", async (original) => ({
  ...(await original<typeof import("@/lib/speaking-store")>()),
  speakingStore: () => store,
}));
vi.mock("@/lib/elevenlabs-stt", () => ({ transcribe: vi.fn() }));
vi.mock("@/lib/openai", () => ({ generateAudio: vi.fn() }));
vi.mock("@/lib/speaking-feedback", () => ({ reviewAnswer: vi.fn() }));
const db = new Database(":memory:");
db.exec(
  "CREATE TABLE users(id INTEGER PRIMARY KEY,tts_voice_id TEXT); INSERT INTO users VALUES(1,'voice1'),(2,'voice2')",
);
const store = new SpeakingStore(db);
const feedback = { coreErrors: [], improvedAnswer: "I like games.", note: "" };
beforeEach(() => {
  userId = 1;
  vi.clearAllMocks();
  vi.mocked(transcribe).mockResolvedValue({
    text: "Um, I like games.",
    words: [{ text: "Um,", start: 0, end: 0.3 }],
  });
  vi.mocked(reviewAnswer).mockResolvedValue(feedback);
});
function call(route: string, method = "GET", data?: object) {
  return GET(
    new Request("http://localhost/api/speaking/" + route, {
      method,
      body: data instanceof FormData ? data : JSON.stringify(data),
    }),
    { params: Promise.resolve({ path: route.split("?")[0].split("/") }) },
  );
}
function form(index = 0, size = 100) {
  const body = new FormData();
  body.set(
    "audio",
    new Blob([new Uint8Array(size)], { type: "audio/webm" }),
    "answer.webm",
  );
  body.set("durationMs", "45000");
  body.set("questionIndex", String(index));
  return body;
}
async function start() {
  const res = await call("drills", "POST", { themeId: "games" });
  expect(res.status).toBe(201);
  const { drill, questions } = await res.json();
  expect(questions).toHaveLength(4);
  return "drills/" + drill.id;
}
it("lists themes, picks a random theme, rejects unknown themes", async () => {
  expect(await (await call("themes")).json()).toHaveLength(10);
  expect((await call("drills", "POST")).status).toBe(201);
  expect((await call("drills", "POST", { themeId: "invalid" })).status).toBe(
    400,
  );
});
it("stores only text, feedback and metadata and requires four answered questions", async () => {
  const path = await start();
  expect((await call(path, "PATCH", { status: "completed" })).status).toBe(409);
  for (const i of [0, 0, 1, 2, 3]) {
    const res = await call(path + "/attempts", "POST", form(i));
    expect(res.status).toBe(201);
    expect((await res.json()).attempt).toMatchObject({
      questionIndex: i,
      wordCount: 4,
      feedback,
      transcript: "Um, I like games.",
    });
  }
  expect(
    Object.keys(db.prepare("SELECT * FROM speaking_attempts").get() as object),
  ).toEqual([
    "id",
    "drill_id",
    "user_id",
    "question_index",
    "question_text",
    "transcript",
    "duration_ms",
    "word_count",
    "feedback_json",
    "created_at",
  ]);
  expect((await call(path, "PATCH", { status: "completed" })).status).toBe(200);
  expect((await call(path + "/attempts", "POST", form())).status).toBe(409);
  const detail = await (await call(path)).json();
  expect(detail.attempts).toHaveLength(5);
  expect(detail.attempts[0].feedback).toEqual(feedback);
  expect(detail.drill.status).toBe("completed");
});
it("checks the owner before reading, completing or transcribing", async () => {
  const path = await start();
  userId = 2;
  expect(await (await call("drills")).json()).toEqual([]);
  expect((await call(path)).status).toBe(404);
  expect((await call(path, "PATCH", { status: "completed" })).status).toBe(404);
  expect((await call(path + "/attempts", "POST", form())).status).toBe(404);
  expect(transcribe).not.toHaveBeenCalled();
});
it("rejects invalid recordings, silence and failed reviews without saving", async () => {
  const path = await start();
  const submit = (data = form()) => call(path + "/attempts", "POST", data);
  expect((await submit(form(4))).status).toBe(400);
  expect((await submit(form(0, 1572865))).status).toBe(413);
  vi.mocked(transcribe)
    .mockResolvedValueOnce({ text: " ", words: [] })
    .mockRejectedValueOnce(Error());
  expect((await submit()).status).toBe(422);
  expect((await submit()).status).toBe(502);
  vi.mocked(reviewAnswer).mockRejectedValueOnce(Error());
  expect((await submit()).status).toBe(502);
  expect((await (await call(path)).json()).attempts).toEqual([]);
});
it("caches questions by voice, including concurrent requests", async () => {
  vi.mocked(generateAudio).mockResolvedValue({
    data: Buffer.from("mp3"),
    filename: "q.mp3",
  });
  const audio = () => call("questions/audio?themeId=games&index=0");
  const [a] = await Promise.all([audio(), audio()]);
  expect(a.headers.get("cache-control")).toBe("private, max-age=86400");
  expect(await (await audio()).text()).toBe("mp3");
  expect(generateAudio).toHaveBeenCalledTimes(1);
  expect(generateAudio).toHaveBeenCalledWith(expect.any(String), "voice1");
  userId = 2;
  await audio();
  expect(generateAudio).toHaveBeenCalledTimes(2);
});
