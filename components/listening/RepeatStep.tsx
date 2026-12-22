import { useEffect, useRef, useState } from "react";
import { wordDiff, type Op } from "@/lib/word-diff";
import type { StepProps } from "./PracticeView";
import { useRecorder } from "./useRecorder";
import WordDiff from "./WordDiff";
import SentenceAnalysisCard, {
  isAnalysisResult,
} from "@/components/SentenceAnalysisCard";
import type { SentenceRecord } from "@/lib/types";
import { api, row } from "./shared";

type Result = { diff: Op[]; sttText: string; passed: boolean; saved?: boolean };

export default function RepeatStep({ piece, player, fix, next, count }: StepProps) {
  const rec = useRecorder({ maxMs: 30000 });
  const [error, setError] = useState("");
  // A sentence that was repeated perfectly earlier comes back as passed.
  const [result, setResult] = useState<Result | undefined>(() =>
    piece.passedText
      ? {
          diff: wordDiff(piece.text, piece.passedText).ops,
          sttText: piece.passedText,
          passed: true,
          saved: true,
        }
      : undefined,
  );
  const [heard, setHeard] = useState(!!piece.passedText);
  const [analysis, setAnalysis] = useState<{
    state: "idle" | "loading" | "failed" | "ready";
    record?: SentenceRecord;
    message?: string;
  }>({ state: "idle" });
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
    api<{ diff: Op[]; sttText: string; passed: boolean }>(
      "segments/" + piece.id + "/repeat",
      "POST",
      form,
    )
      .then((data) => {
        setResult(data);
        count(data.passed ? { ...piece, passedText: data.sttText } : undefined);
      })
      .catch((e) => setError(e.message));
    // piece changes only with its text, which clears the clip with the step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);
  async function analyze() {
    setAnalysis({ state: "loading" });
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence: piece.text }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Analysis failed.");
      if (!isAnalysisResult(data.analysis))
        throw Error("Open this sentence in Learn to refresh its analysis.");
      setAnalysis({ state: "ready", record: data });
    } catch (e) {
      setAnalysis({ state: "failed", message: (e as Error).message });
    }
  }
  const record = analysis.record;
  const passed = result ? wordDiff(piece.text, result.sttText).perfect : false;
  return (
    <>
      <h2>Repeat</h2>
      {result ? (
        <>
          <p role="status" className={passed ? "pg-pass" : "pg-muted"}>
            {passed ? "Passed" : "Not perfect yet. Try again."}
            {result.saved && " · saved from your earlier attempt"}
          </p>
          <WordDiff
            piece={piece}
            answer={result.sttText}
            ops={result.diff}
            fix={fix}
          />
          {rec.clip && <audio ref={mine} src={rec.clip.url} />}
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
            {rec.clip && (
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
            )}
            <button
              className="btn-secondary"
              disabled={analysis.state === "loading"}
              onClick={analyze}
            >
              {analysis.state === "loading"
                ? "Analyzing…"
                : "Analyze sentence"}
            </button>
          </div>
          {analysis.state === "failed" && (
            <p role="alert" className="pg-alert">
              {analysis.message}
            </p>
          )}
          {analysis.state === "ready" &&
            record &&
            isAnalysisResult(record.analysis) && (
              <>
                <p className="pg-muted">Saved to your Learn library.</p>
                <SentenceAnalysisCard
                  analysis={record.analysis}
                  audioKey={`${record.id}-${record.audioFilename ?? "no-audio"}`}
                  audioFilename={record.audioFilename}
                />
              </>
            )}
        </>
      ) : blob ? (
        !error && (
          <p role="status" className="pg-muted">
            Transcribing…
          </p>
        )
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
      {(error || rec.error) && (
        <p role="alert" className="pg-alert">
          {error || rec.error}
        </p>
      )}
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
                setAnalysis({ state: "idle" });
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
