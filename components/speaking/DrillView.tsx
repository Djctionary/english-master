import { useState } from "react";
import type { Attempt, Detail } from "@/lib/speaking/types";
import { findTheme } from "@/lib/speaking/questions";
import { api, card, row, stack } from "./shared";
import FeedbackPanel from "./FeedbackPanel";
import CountdownRecorder from "./CountdownRecorder";

export default function DrillView({
  initial,
  close,
}: {
  initial: Detail;
  close: () => void;
}) {
  const { drill, questions } = initial;
  const [attempts, setAttempts] = useState(initial.attempts);
  const [index, setIndex] = useState(() => {
    const next = questions.findIndex(
      (_, i) => !attempts.some((a) => a.questionIndex === i),
    );
    return next < 0 ? questions.length : next;
  });
  const [result, setResult] = useState<Attempt>(),
    [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function again() {
    setRound((n) => n + 1);
    setResult(undefined);
  }
  async function finish() {
    setBusy(true);
    try {
      await api("drills/" + drill.id, "PATCH", { status: "completed" });
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <section className="card" style={card}>
      <div style={{ ...row, justifyContent: "space-between" }}>
        <strong>{findTheme(drill.themeId)?.title}</strong>
        <button className="ui-button" disabled={busy} onClick={close}>
          All themes
        </button>
      </div>
      {index === questions.length ? (
        <>
          <h2>Drill summary</h2>
          <ol style={{ ...stack, paddingLeft: "var(--space-xl)" }}>
            {questions.map((q, i) => {
              const count = attempts.filter(
                (a) => a.questionIndex === i,
              ).length;
              return (
                <li key={q}>
                  {q}
                  <br />
                  <small>
                    {count} {count === 1 ? "attempt" : "attempts"}
                  </small>
                </li>
              );
            })}
          </ol>
          {error && <p role="alert" className="pg-alert">{error}</p>}
          <button className="btn-primary" disabled={busy} onClick={finish}>
            Finish
          </button>
        </>
      ) : (
        <>
          <span className="section-label">
            Question {index + 1} / {questions.length}
          </span>
          <h2>{questions[index]}</h2>
          {result ? (
            <>
              <FeedbackPanel attempt={result} />
              <div style={row}>
                <button className="btn-secondary" onClick={again}>
                  Again
                </button>
                <button
                  className="btn-primary"
                  onClick={() => {
                    setResult(undefined);
                    setIndex((n) => n + 1);
                  }}
                >
                  {index === questions.length - 1 ? "View summary" : "Next question"}
                </button>
              </div>
            </>
          ) : (
            <CountdownRecorder
              key={index + "-" + round}
              id={drill.id}
              themeId={drill.themeId}
              index={index}
              again={again}
              done={(a) => {
                setAttempts((previous) => [...previous, a]);
                setResult(a);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
