import type { Word } from "./segment";
export async function transcribe(
  buffer: Buffer,
  mime: string,
  diarize = false,
) {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (
    !key &&
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_STT_PYTHON
  ) {
    const { localTranscription } = await import("./local-stt");
    return localTranscription(process.env.LOCAL_STT_PYTHON, buffer);
  }
  if (!key) throw new Error("Missing ElevenLabs key");
  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(buffer)], { type: mime }),
    mime === "audio/mpeg"
      ? "clip.mp3"
      : "clip." + mime.split("/")[1].split(";")[0],
  );
  for (const [k, v] of Object.entries({
    model_id: process.env.ELEVENLABS_STT_MODEL || "scribe_v2",
    language_code: "en",
    timestamps_granularity: "word",
    tag_audio_events: "false",
    diarize: String(diarize),
    no_verbatim: "false",
  }))
    form.set(k, v);
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 500);
    console.error("ElevenLabs transcription failed", res.status, detail);
    throw Object.assign(new Error("Transcription failed"), {
      status: res.status,
    });
  }
  const data = await res.json();
  const words: Word[] = data.words
    .filter(
      (w: Word & { type: string }) =>
        w.type === "word" &&
        w.text.trim() &&
        Number.isFinite(w.start) &&
        w.start >= 0 &&
        Number.isFinite(w.end) &&
        w.end >= w.start,
    )
    .map(
      ({ text, start, end, speaker_id }: Word & { speaker_id?: string }) => ({
        text: text.trim(),
        start,
        end,
        ...(speaker_id ? { speaker: speaker_id } : {}),
      }),
    );
  return { text: data.text as string, words };
}
