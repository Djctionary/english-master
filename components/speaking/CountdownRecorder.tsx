import { useEffect, useRef, useState } from "react";
import { useRecorder } from "@/components/listening/useRecorder";
import type { Attempt } from "@/lib/speaking/types";
import { api, row } from "./shared";
import QuestionPlayer from "./QuestionPlayer";

const limit = 45000;
export default function CountdownRecorder({
  id,
  themeId,
  index,
  done,
  again,
}: {
  id: string;
  themeId: string;
  index: number;
  done: (a: Attempt) => void;
  again: () => void;
}) {
  const recorder = useRecorder({ maxMs: limit });
  const [listening, setListening] = useState(true);
  const start = useRef(0),
    sent = useRef(false);
  const [seconds, setSeconds] = useState(45);
  const [failure, setFailure] = useState<{
    message: string;
    transcript?: string;
  }>();
  useEffect(() => {
    if (!recorder.recording) return;
    start.current = performance.now();
    const timer = setInterval(
      () =>
        setSeconds(
          Math.max(
            0,
            Math.ceil((limit - performance.now() + start.current) / 1000),
          ),
        ),
      100,
    );
    return () => clearInterval(timer);
  }, [recorder.recording]);
  const blob = recorder.clip?.blob;
  useEffect(() => {
    if (!blob || sent.current) return;
    sent.current = true;
    const duration = Math.max(
      1,
      Math.min(limit, Math.round(performance.now() - start.current)),
    );
    const form = new FormData();
    form.set(
      "audio",
      blob,
      blob.type.includes("mp4") ? "answer.m4a" : "answer.webm",
    );
    form.set("durationMs", String(duration));
    form.set("questionIndex", String(index));
    api<{ attempt: Attempt }>("drills/" + id + "/attempts", "POST", form)
      .then(({ attempt }) => done(attempt))
      .catch((e) => {
        setFailure(e);
        recorder.clear();
      });
  }, [blob, done, id, index, recorder]);
  if (listening)
    return (
      <QuestionPlayer
        themeId={themeId}
        index={index}
        onEnded={() => {
          setListening(false);
          recorder.start();
        }}
      />
    );
  if (failure || recorder.error)
    return (
      <>
        {failure?.transcript && (
          <div>
            <h3>Your answer</h3>
            <p>{failure.transcript}</p>
          </div>
        )}
        <p role="alert" className="pg-alert">{failure?.message || recorder.error}</p>
        <button className="btn-secondary" onClick={again}>
          Again
        </button>
      </>
    );
  if (recorder.recording)
    return (
      <>
        <div style={{ ...row, justifyContent: "space-between" }}>
          <strong
            style={{
              color: seconds <= 10 ? "var(--color-error)" : undefined,
              fontSize: "var(--text-heading)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            Recording · 0:{String(seconds).padStart(2, "0")}
          </strong>
          <button className="btn-primary" onClick={recorder.stop}>
            Stop
          </button>
        </div>
        <div
          className="pg-progress"
          data-low={seconds <= 10}
          role="progressbar"
          aria-label="Seconds remaining"
          aria-valuemin={0}
          aria-valuemax={45}
          aria-valuenow={seconds}
        >
          <span style={{ width: (seconds / 45) * 100 + "%" }} />
        </div>
      </>
    );
  return (
    <p role="status" className="pg-muted">
      {blob ? "Transcribing and reviewing…" : "Starting microphone…"}
    </p>
  );
}
