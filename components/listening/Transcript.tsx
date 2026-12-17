import { useState } from "react";
import type { AnalysisResult } from "@/lib/types";
import type { Segment } from "@/lib/listening";
import { api, row, stack } from "./shared";
import SentenceBreakdown from "@/components/SentenceBreakdown";
import styles from "./Practice.module.css";

export default function Transcript({
  piece,
  play,
  disabled,
}: {
  piece: Segment;
  play: (from: number, to: number) => void;
  disabled: boolean;
}) {
  const [range, select] = useState<[number, number]>();
  const [analysis, setAnalysis] = useState<AnalysisResult>();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const words = piece.words;
  const [start, end] = range ?? [-1, -1];
  async function request(action: "analyze" | "review") {
    setPending(true);
    setError("");
    try {
      const path = "segments/" + piece.id + "/" + action;
      if (action === "analyze") {
        const data = await api<AnalysisResult & { inReview?: boolean }>(
          path,
          "POST",
        );
        setAnalysis(data);
        setSaved(!!data.inReview);
      } else {
        await api(path, "POST");
        setSaved(true);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <div style={stack}>
      {words?.length ? (
        <>
          <small className="pg-muted">
            {words[0].speaker && words[0].speaker + " · "}Tap a word, then the
            last word of a phrase.
          </small>
          <div className={styles.transcript}>
            {words.map((w, i) => (
              <span key={i}>
                <button
                  aria-pressed={i >= start && i <= end}
                  onClick={() => {
                    if (!range || start !== end) select([i, i]);
                    else select([Math.min(i, start), Math.max(i, start)]);
                  }}
                >
                  {w.text}
                </button>{" "}
              </span>
            ))}
          </div>
          {range && (
            <div style={row}>
              <button
                className="btn-secondary"
                disabled={disabled}
                onClick={() =>
                  play(words[start].start * 1000, words[end].end * 1000)
                }
              >
                Play selection
              </button>
              <button className="ui-button" onClick={() => select(undefined)}>
                Clear
              </button>
            </div>
          )}
        </>
      ) : (
        <p className={styles.transcript}>{piece.text}</p>
      )}
      {analysis ? (
        <div style={stack}>
          <div style={{ ...row, justifyContent: "space-between" }}>
            <strong>Sentence analysis</strong>
            <button
              className="ui-button"
              disabled={pending || saved}
              onClick={() => request("review")}
            >
              <span aria-hidden="true" style={{ fontSize: "1.3rem" }}>
                {saved ? "★" : "☆"}
              </span>{" "}
              <span>
                {saved
                  ? "Saved to Review"
                  : pending
                    ? "Saving…"
                    : "Save to Review"}
              </span>
            </button>
          </div>
          <SentenceBreakdown analysis={analysis} />
        </div>
      ) : (
        <button
          className="btn-secondary"
          disabled={pending}
          onClick={() => request("analyze")}
        >
          {pending ? "Analyzing…" : "Analyze"}
        </button>
      )}
      {error && (
        <p role="alert" className="pg-alert">
          {error}
        </p>
      )}
    </div>
  );
}
