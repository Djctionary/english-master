import { useState } from "react";
import type { Op } from "@/lib/word-diff";
import type { StepProps } from "./PracticeView";
import WordDiff from "./WordDiff";
import { api, row, stack } from "./shared";
export default function DictationStep({
  piece,
  player,
  fix,
  next,
  count,
}: StepProps) {
  const [typed, setTyped] = useState(""),
    [ops, result] = useState<Op[]>(),
    [plays, setPlays] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <h2>Dictation</h2>
      <div style={row}>
        <button
          className="btn-secondary"
          disabled={!player.ready || player.playing}
          onClick={async () => {
            if (await player.play()) setPlays((n) => n + 1);
          }}
        >
          {player.playing ? "Playing…" : plays ? "Replay" : "Play"}
        </button>
        <span className="pg-muted">Replays · {Math.max(0, plays - 1)}</span>
      </div>
      {ops ? (
        <>
          <WordDiff piece={piece} answer={typed} ops={ops} fix={fix} />
          <div style={row}>
            <button
              className="btn-secondary"
              onClick={() => {
                result(undefined);
                setTyped("");
              }}
            >
              Try again
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                player.stop();
                next();
              }}
            >
              Go to repeat
            </button>
          </div>
        </>
      ) : (
        <form
          style={stack}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const data = await api<{ diff: Op[] }>(
                "segments/" + piece.id + "/dictation",
                "POST",
                { typedText: typed },
              );
              result(data.diff);
              count();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <textarea
            className="input-base"
            rows={3}
            style={{ resize: "vertical" }}
            aria-label="Dictation"
            placeholder="Type what you hear…"
            maxLength={4000}
            disabled={busy}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button className="btn-primary" disabled={busy}>
            Check dictation
          </button>
          {error && <p role="alert" className="pg-alert">{error}</p>}
        </form>
      )}
    </>
  );
}
