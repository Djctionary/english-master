import { useState } from "react";
import type { AnalysisResult } from "@/lib/types";
import type { Segment } from "@/lib/listening";
import { api, row, stack } from "./shared";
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
      if (action === "analyze")
        setAnalysis(await api<AnalysisResult>(path, "POST"));
      else {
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
        <details open>
          <summary>Sentence analysis</summary>
          <div style={stack}>
            <p>{analysis.paraphrase}</p>
            {analysis.sentenceSkeleton && (
              <div>
                <strong>{analysis.sentenceSkeleton.core}</strong>
                {analysis.sentenceSkeleton.layers.map((l, i) => (
                  <p key={i}>
                    {l.label} · {l.added} — {l.explanation}
                  </p>
                ))}
              </div>
            )}
            {analysis.vocabulary.map((v, i) => (
              <div key={i}>
                <strong>{v.word}</strong> {v.phonetic} · {v.partOfSpeech}
                <p>{v.definition}</p>
                <small>
                  {v.usageNote} {v.exampleSentence}
                </small>
              </div>
            ))}
            <details>
              <summary>Grammar and phrases</summary>
              {[...analysis.clauses, ...analysis.components].map((c, i) => (
                <p key={i}>
                  <strong>{c.text}</strong> · {c.role}
                </p>
              ))}
              {analysis.grammarNotes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </details>
            <button
              className="btn-secondary"
              disabled={pending || saved}
              onClick={() => request("review")}
            >
              {saved
                ? "Saved to Review"
                : pending
                  ? "Saving…"
                  : "Save to Review"}
            </button>
          </div>
        </details>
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
