import { useEffect, useRef, useState } from "react";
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
  visible,
  reveal,
}: StepProps & { visible: boolean; reveal: () => void }) {
  const rec = useRecorder({ maxMs: 30000 });
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ diff: Op[]; sttText: string }>();
  const mine = useRef<HTMLAudioElement>(null);
  const [playError, setPlayError] = useState("");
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
        ) : (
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
      {!blob && (
        <small className="pg-muted">
          {rec.recording ? "Recording… " : ""}Recording stops after 30 seconds.
        </small>
      )}
      {blob && <audio ref={mine} src={rec.clip?.url} />}
      {blob && !result && !error && <p role="status">Transcribing…</p>}
      {(error || rec.error || playError) && (
        <p role="alert" className="pg-alert">
          {error || rec.error || playError}
        </p>
      )}
      {blob && (result || error) && (
        <div className={styles.controls}>
          <button
            className="btn-secondary"
            onClick={() => {
              player.stop();
              mine.current?.pause();
              rec.clear();
              setResult(undefined);
              setError("");
              setPlayError("");
            }}
          >
            Try again
          </button>
          <button className="btn-primary" onClick={next}>
            Next sentence
          </button>
        </div>
      )}
      {result && (
        <WordDiff
          piece={piece}
          answer={result.sttText}
          ops={result.diff}
          fix={fix}
          repeat
        />
      )}
      {visible ? (
        <Transcript
          key={piece.text}
          piece={piece}
          play={play}
          disabled={locked || player.playing}
        />
      ) : (
        <button className="ui-button" onClick={reveal}>
          Show transcript
        </button>
      )}
    </>
  );
}
