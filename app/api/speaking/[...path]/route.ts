import { transcriptOnly } from "@/lib/speaking/preview";
import { randomInt } from "node:crypto";
import { getAuthFromCookie } from "@/lib/auth";
import { transcribe } from "@/lib/elevenlabs-stt";
import { speakingStore } from "@/lib/speaking-store";
import { reviewAnswer } from "@/lib/speaking-feedback";
import { themes, findTheme } from "@/lib/speaking/questions";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function error(message: string, status = 400) {
  return json({ error: message }, status);
}
const missing = () => error("Drill not found.", 404);
async function handle(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const auth = await getAuthFromCookie();
  if (!auth) return error("Unauthorized", 401);
  const user = auth.userId,
    { path } = await ctx.params,
    route = path.join("/"),
    method = req.method;
  if (route === "themes" && method === "GET")
    return json(themes.map(({ id, title }) => ({ id, title })));
  const store = speakingStore();
  if (route === "questions/audio" && method === "GET") {
    const params = new URL(req.url).searchParams;
    const theme = findTheme(params.get("themeId") ?? ""),
      index = params.get("index") ?? "";
    if (!theme || !/^(0|1|2|3)$/.test(index)) return error("Invalid question.");
    try {
      const audio = await store.audio(user, theme.questions[Number(index)]);
      if (!audio) return missing();
      return new Response(new Uint8Array(audio), {
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "private, max-age=86400",
          Vary: "Cookie",
        },
      });
    } catch {
      return error(
        "Could not read the question aloud. Check ElevenLabs configuration.",
        502,
      );
    }
  }
  if (route === "drills" && method === "GET")
    return json(await store.list(user));
  if (route === "drills" && method === "POST") {
    const body = req.body ? await req.json().catch(() => null) : {};
    if (!body || typeof body !== "object" || Array.isArray(body))
      return error("Invalid drill.");
    const theme =
      body.themeId === undefined
        ? themes[randomInt(themes.length)]
        : findTheme(body.themeId);
    if (!theme) return error("Unknown theme.");
    return json(
      { drill: await store.create(user, theme.id), questions: theme.questions },
      201,
    );
  }
  const [resource, id, action] = path;
  if (resource !== "drills" || !id || path.length > 3) return missing();
  const drill = await store.drill(user, id);
  if (!drill) return missing();
  const questions = findTheme(drill.themeId)?.questions;
  if (!questions) return missing();
  if (!action && method === "GET")
    return json({ drill, questions, attempts: await store.attempts(user, id) });
  if (!action && method === "PATCH") {
    const body = await req.json().catch(() => null);
    if (body?.status !== "completed") return error("Invalid status.");
    if (drill.status === "completed") return json(drill);
    const finished = await store.finish(user, id);
    return finished
      ? json(finished)
      : error("Answer all four questions first.", 409);
  }
  if (action !== "attempts" || method !== "POST") return missing();
  if (drill.status !== "active") return error("This drill is complete.", 409);
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio"),
    index = form?.get("questionIndex"),
    duration = Number(form?.get("durationMs"));
  if (
    typeof index !== "string" ||
    !/^[0-3]$/.test(index) ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 45000
  )
    return error("Invalid question or duration.");
  if (
    !(audio instanceof File) ||
    !audio.size ||
    !/^audio\/(webm|mp4|ogg|mpeg|wav)(;|$)/.test(audio.type)
  )
    return error("Invalid recording.");
  if (audio.size > 1.5 * 1024 * 1024)
    return error("Recording exceeds 1.5 MB.", 413);
  let transcript: string;
  try {
    const result = await transcribe(
      Buffer.from(await audio.arrayBuffer()),
      audio.type.split(";")[0],
    );
    transcript = result.text.trim();
    if (!transcript || !result.words.length)
      return error("No speech detected. Try answering again.", 422);
  } catch {
    return error("Could not transcribe your answer. Try again.", 502);
  }
  const question = questions[Number(index)];
  let feedback;
  try {
    feedback = transcriptOnly()
      ? null
      : await reviewAnswer(question, transcript);
  } catch (e) {
    const message =
      e instanceof Error && e.message === "Missing feedback key"
        ? "Set OPENAI_API_KEY on the server to enable feedback."
        : "Feedback is unavailable. Try again.";
    return json({ error: message, transcript }, 502);
  }
  const attempt = await store.save(
    user,
    id,
    Number(index),
    question,
    transcript,
    duration,
    feedback,
  );
  return attempt
    ? json({ attempt }, 201)
    : error("This drill is complete.", 409);
}
export { handle as GET, handle as POST, handle as PATCH };
