import { useEffect, useMemo, useRef, useState } from "react";
import { wordDiff } from "@/lib/word-diff";
import type { Op } from "@/lib/word-diff";
import type { StepProps } from "./PracticeView";
import { useRecorder } from "./useRecorder";
import WordDiff from "./WordDiff";
import { api } from "./shared";
import Transcript from "./Transcript";
import styles from "./Practice.module.css";
export default function RepeatStep({
  piece,
  player,
  fix,
  next,
  count,
  busy,
  visible,
  reveal,
}: StepProps & { busy: boolean; visible: boolean; reveal: () => void }) {
  const rec = useRecorder({ maxMs: 30000 });
  const [error, setError] = useState("");
  // A sentence repeated perfectly earlier comes back as passed.
  const [result, setResult] = useState<
    { sttText: string; saved?: boolean } | undefined
  >(() =>
    piece.passedText ? { sttText: piece.passedText, saved: true } : undefined,
  );
  const mine = useRef<HTMLAudioElement>(null);
  const [playError, setPlayError] = useState("");
  const blob = rec.clip?.blob;
  // The transcript opens with the first recording and stays open on retries.
  useEffect(() => {
    if (blob) reveal();
    // reveal is a fresh closure on every render of the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!blob]);
  useEffect(() => {
    if (!blob) return;
    const form = new FormData();
    form.set(
      "audio",
      blob,
      blob.type.includes("mp4") ? "repeat.m4a" : "repeat.webm",
    );
    api<{ diff: Op[]; sttText: string; passed: boolean }>(
      "segments/" + piece.id + "/repeat",
      "POST",
      form,
    )
      .then((data) => {
        setResult({ sttText: data.sttText });
        count(data.passed ? { ...piece, passedText: data.sttText } : undefined);
      })
      .catch((e) => setError(e.message));
    // The clip, not the piece object, decides when to upload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob, piece.id, count]);
  const ops = useMemo(
    () => (result ? wordDiff(piece.text, result.sttText).ops : []),
    [piece.text, result],
  );
  const perfect = allWordsMatch(ops);
  const locked = rec.pending || rec.recording;
  function play(from?: number, to?: number) {
    mine.current?.pause();
    setPlayError("");
    void player.play(from, to);
  }
  return (
    <>
      <div className={styles.controls}>
        <button
          className="btn-secondary"
          disabled={locked || !player.ready}
          onClick={() => (player.playing ? player.stop() : play())}
        >
          {player.playing ? "Stop audio" : "Play original"}
        </button>
        {blob ? (
          <button
            className="btn-secondary"
            onClick={() => {
              player.stop();
              const audio = mine.current!;
              audio.currentTime = 0;
              setPlayError("");
              audio
                .play()
                .catch(() => setPlayError("Could not play your recording."));
            }}
          >
            Play mine
          </button>
        ) : result ? null : (
          <button
            className="btn-primary"
            disabled={rec.pending || player.playing}
            onClick={rec.recording ? rec.stop : rec.start}
          >
            {rec.recording
              ? "Stop recording"
              : rec.pending
                ? "Starting…"
                : "Record"}
          </button>
        )}
      </div>
      {rec.recording ? (
        <RecordingTimer />
      ) : (
        !blob &&
        !result && (
          <small className="pg-muted">Recording stops after 30 seconds.</small>
        )
      )}
      {perfect && (
        <div className={styles.success} role="status">
          <span aria-hidden="true">✓</span> Perfect! Every word matched.
        </div>
      )}
      {perfect && result?.saved && (
        <small className="pg-muted">Saved from your earlier attempt.</small>
      )}
      {blob && <audio ref={mine} src={rec.clip?.url} />}
      {blob && !result && !error && <p role="status">Transcribing…</p>}
      {(error || rec.error || playError) && (
        <p role="alert" className="pg-alert">
          {error || rec.error || playError}
        </p>
      )}
      {(result || (blob && error)) && (
        <div className={styles.controls}>
          <button
            className={perfect ? "btn-secondary" : "btn-primary"}
            onClick={() => {
              player.stop();
              mine.current?.pause();
              rec.clear();
              void rec.start();
              setResult(undefined);
              setError("");
              setPlayError("");
            }}
          >
            Try again
          </button>
          <button
            className={perfect ? "btn-primary" : "btn-secondary"}
            disabled={busy}
            onClick={next}
          >
            Next sentence
          </button>
        </div>
      )}
      {result &&
        (perfect ? (
          <details>
            <summary>Compare words</summary>
            <WordDiff
              piece={piece}
              answer={result.sttText}
              ops={ops}
              fix={fix}
            />
          </details>
        ) : (
          <WordDiff piece={piece} answer={result.sttText} ops={ops} fix={fix} />
        ))}
      {(visible || !!blob || !!result) && (
        <Transcript key={piece.text} piece={piece} />
      )}
    </>
  );
}

export function allWordsMatch(ops: Op[]) {
  // Contractions count as correct.
  return (
    ops.length > 0 &&
    ops.every((op) => op.type === "match" || op.type === "minor")
  );
}
function RecordingTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(
      () =>
        setSeconds(
          Math.min(30, Math.floor((performance.now() - start) / 1000)),
        ),
      200,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={styles.timer}>
      <strong>Recording · 0:{String(seconds).padStart(2, "0")} / 0:30</strong>
      <progress aria-label="Recording duration" max={30} value={seconds} />
    </div>
  );
}
