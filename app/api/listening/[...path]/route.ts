import { getAuthFromCookie } from "@/lib/auth";
import { listeningStore } from "@/lib/listening-store";
import { audioMime, MB } from "@/lib/listening";
import { transcribe } from "@/lib/elevenlabs-stt";
import { segmentClip } from "@/lib/listening-segmentation";
import { analyzeSentence, generateAudio } from "@/lib/openai";
import {
  findSentenceByText,
  getUserVoiceId,
  updateSentenceAnalysis,
  initDatabase,
  insertSentence,
} from "@/lib/sentence-store";
import { wordDiff } from "@/lib/word-diff";

const headers = { "Cache-Control": "private, no-store" };
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers });
}
function error(message: string, status = 400) {
  return json({ error: message }, status);
}
function found(data: unknown) {
  return data ? json(data) : error("Not found", 404);
}
async function speech(req: Request, repeat: boolean) {
  const form = await req.formData().catch(() => null);
  const file = form?.get(repeat ? "audio" : "file");
  if (!(file instanceof File) || !file.size)
    return error("Choose a non-empty audio file.");
  const limit = repeat ? 1 : 4;
  if (file.size > limit * MB) return error(`Audio exceeds ${limit} MB.`, 413);
  // Browsers label audio-only WebM files as video/webm and unnamed recordings as "blob".
  const mime =
    repeat && file.name === "blob"
      ? ["audio/webm", "audio/mp4"].find(
          (type) => file.type.split(";")[0] === type,
        )
      : audioMime(file.name);
  if (
    !mime ||
    (!(mime === "audio/webm" && file.type === "video/webm") &&
      !/^(audio\/|application\/(ogg|octet-stream)$|$)/.test(file.type))
  )
    return error("Unsupported audio format.");
  const data = Buffer.from(await file.arrayBuffer());
  try {
    const transcript = await transcribe(data, mime, !repeat);
    if (!transcript.words.length)
      return error("No speech found. Try another recording.", 422);
    return {
      data,
      mime,
      title: String(form?.get("title") ?? "").trim() || file.name,
      transcript,
    };
  } catch (cause) {
    if (cause instanceof Error && cause.message === "Missing ElevenLabs key") {
      return error(
        "Transcription is unavailable. Set ELEVENLABS_API_KEY on the server.",
        502,
      );
    }
    if (
      process.env.NODE_ENV === "development" &&
      !process.env.ELEVENLABS_API_KEY?.trim() &&
      process.env.LOCAL_STT_PYTHON
    ) {
      return error(
        "Local transcription failed. Check the Whisper setup or try another clip.",
        502,
      );
    }
    const status = (cause as { status?: number }).status;
    if (status === 401 || status === 403)
      return error(
        "ElevenLabs rejected the API key. Check that it is valid and has Speech to Text access.",
        502,
      );
    if (status === 402 || status === 429)
      return error(
        "ElevenLabs quota or rate limit reached. Check your plan and try again later.",
        502,
      );
    if (status === 400 || status === 422)
      return error(
        "ElevenLabs could not process this request. Check ELEVENLABS_STT_MODEL or try another clip.",
        502,
      );
    return error(
      "Transcription failed. Check ElevenLabs configuration and try again.",
      502,
    );
  }
}
async function handle(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const auth = await getAuthFromCookie();
  if (!auth) return error("Unauthorized", 401);
  const user = auth.userId,
    store = listeningStore();
  const { path } = await ctx.params;
  const [resource, id, action] = path;
  const method = req.method;
  if (path.length > 3) return found(null);
  if (resource === "sessions") {
    if (!id && method === "GET") return json(await store.list(user));
    if (!id && method === "POST") {
      const result = await speech(req, false);
      if (result instanceof Response) return result;
      return json(
        await store.create(
          user,
          result.title,
          result.data,
          result.mime,
          await segmentClip(result.transcript.words),
        ),
        201,
      );
    }
    if (id && !action && method === "DELETE")
      return found(await store.remove(user, id));
    if (id && !action && method === "GET")
      return found(await store.get(user, id));
    if (id && !action && method === "PATCH") {
      const body = await req.json().catch(() => null);
      if (body?.status === "completed")
        return found(await store.update(user, id, null));
      if (!Number.isSafeInteger(body?.currentIndex) || body.currentIndex < 0)
        return error("Invalid sentence index.");
      return found(await store.update(user, id, body.currentIndex));
    }
    if (action === "audio" && method === "GET") {
      const row = await store.audio(user, id);
      if (!row) return found(null);
      if (!row.audio_data) return error("Audio deleted", 410);
      return new Response(new Uint8Array(row.audio_data), {
        headers: { ...headers, "Content-Type": row.audio_mime },
      });
    }
  }
  if (resource === "segments" && id) {
    const piece = await store.segment(user, id);
    if (!piece) return found(null);
    if (!action && method === "PATCH") {
      const body = await req.json().catch(() => null);
      if (
        typeof body?.text !== "string" ||
        !body.text.trim() ||
        body.text.length > 4000
      )
        return error("Enter a reference up to 4000 characters.");
      return found(await store.segment(user, id, body.text.trim()));
    }
    if (method === "POST" && action === "analyze") {
      const cached = await store.analysis(user, piece);
      await initDatabase();
      const existing = await findSentenceByText(piece.text, user);
      const inReview = !!existing?.audioFilename;
      if (inReview) return json({ ...existing.analysis, inReview });
      if (cached) return json({ ...cached, inReview });
      try {
        const result = await analyzeSentence(piece.text, true);
        const saved = await store.analysis(user, piece, {
          ...result,
          originalSentence: piece.text,
          correctedSentence: piece.text,
          corrections: [],
        });
        return saved
          ? json({ ...saved, inReview })
          : error("Transcript changed. Try again.", 409);
      } catch {
        return error("Analysis unavailable. Try again later.", 502);
      }
    }
    if (method === "POST" && action === "review") {
      const analysis = await store.analysis(user, piece);
      if (!analysis) return error("Analyze this sentence first.", 409);
      await initDatabase();
      const existing = await findSentenceByText(piece.text, user);
      if (existing?.audioFilename) return json({ id: existing.id });
      // The Review queue excludes rows without audio. Only synthesize on explicit save.
      const correctedSentence = existing?.correctedSentence ?? piece.text;
      const voice = await getUserVoiceId(user);
      const audio = await generateAudio(
        correctedSentence,
        voice ?? undefined,
      ).catch(() => null);
      if (!audio)
        return error("Could not create review audio. Try saving again.", 502);
      const audioFilename = audio.filename;
      const saved = existing
        ? await updateSentenceAnalysis(existing.id, {
            correctedSentence,
            analysis: existing.analysis,
            audioFilename,
            audioData: audio.data,
          })
        : await insertSentence(
            {
              sentence: piece.text,
              correctedSentence,
              analysis,
              audioFilename,
              tag: null,
              createdAt: new Date().toISOString(),
            },
            user,
            audio.data,
          );
      return saved
        ? json({ id: saved.id })
        : error("Unable to save this sentence.", 409);
    }
    if (method === "POST" && action === "dictation") {
      const body = await req.json().catch(() => null);
      if (typeof body?.typedText !== "string" || body.typedText.length > 4000)
        return error("Invalid dictation.");
      const { ops, accuracy } = wordDiff(piece.text, body.typedText);
      const attemptId = await store.attempt(user, id, body.typedText, accuracy);
      return found(attemptId && { attemptId, diff: ops });
    }
    if (method === "POST" && action === "repeat") {
      const result = await speech(req, true);
      if (result instanceof Response) return result;
      const sttText = result.transcript.text;
      const saved = await store.attempt(user, id, sttText);
      return found(
        saved && { sttText, diff: wordDiff(piece.text, sttText).ops },
      );
    }
  }
  return found(null);
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
