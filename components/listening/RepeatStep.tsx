import { useEffect, useRef, useState } from "react";
import type { Op } from "@/lib/word-diff";
import type { StepProps } from "./PracticeView";
import { useRecorder } from "./useRecorder";
import WordDiff from "./WordDiff";
import { api, row } from "./shared";
export default function RepeatStep({
  piece,
  player,
  fix,
  next,
  count,
}: StepProps) {
  const rec = useRecorder({ maxMs: 30000 });
  const [heard, setHeard] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<{ diff: Op[]; sttText: string }>();
  const mine = useRef<HTMLAudioElement>(null);
  const blob = rec.clip?.blob;
  useEffect(() => {
    if (!blob) return;
    const form = new FormData();
    form.set(
      "audio",
      blob,
      blob.type.includes("mp4") ? "repeat.m4a" : "repeat.webm",
    );
    api<{ diff: Op[]; sttText: string }>(
      "segments/" + piece.id + "/repeat",
      "POST",
      form,
    )
      .then((data) => {
        setResult(data);
        count();
      })
      .catch((e) => setError(e.message));
  }, [blob, piece.id, count]);
  return (
    <>
      <h2>Repeat</h2>
      {result ? (
        <>
          <WordDiff
            piece={piece}
            answer={result.sttText}
            ops={result.diff}
            fix={fix}
            repeat
          />
          <audio ref={mine} src={rec.clip?.url} />
          <div style={row}>
            <button
              className="btn-secondary"
              onClick={() => {
                mine.current?.pause();
                player.play();
              }}
            >
              Play original
            </button>
            <button
              className="btn-secondary"
              onClick={() => {
                player.stop();
                const a = mine.current!;
                a.currentTime = 0;
                a.play().catch(() =>
                  setError("Could not play your recording."),
                );
              }}
            >
              Play mine
            </button>
          </div>
        </>
      ) : blob ? (
        !error && <p role="status" className="pg-muted">Transcribing…</p>
      ) : (
        <>
          <p>
            Listen once, then repeat the sentence from memory. Recording stops
            after 30 seconds.
          </p>
          <div style={row}>
            <button
              className="btn-secondary"
              disabled={heard || !player.ready || player.playing}
              onClick={async () => setHeard(await player.play())}
            >
              Listen
            </button>
            <button
              className="btn-primary"
              disabled={!heard || player.playing || rec.pending}
              onClick={rec.recording ? rec.stop : rec.start}
            >
              {rec.recording ? "Stop" : rec.pending ? "Starting…" : "Record"}
            </button>
          </div>
        </>
      )}
      {(error || rec.error) && <p role="alert" className="pg-alert">{error || rec.error}</p>}
      {heard &&
        !rec.pending &&
        !rec.recording &&
        (!blob || result || error) && (
          <div style={row}>
            <button
              className="btn-secondary"
              onClick={() => {
                player.stop();
                rec.clear();
                setHeard(false);
                setResult(undefined);
                setError("");
              }}
            >
              Again
            </button>
            {result && (
              <button className="btn-primary" onClick={next}>
                Next sentence
              </button>
            )}
          </div>
        )}
    </>
  );
}
