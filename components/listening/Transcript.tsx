import { useState } from "react";
import type { AnalysisResult } from "@/lib/types";
import type { Segment } from "@/lib/listening";
import { api, row, stack } from "./shared";
import SentenceBreakdown from "@/components/SentenceBreakdown";
import styles from "./Practice.module.css";

export default function Transcript({ piece }: { piece: Segment }) {
  const [analysis, setAnalysis] = useState<AnalysisResult>();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const speaker = piece.words?.[0]?.speaker;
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
      <p className={styles.transcript}>
        {speaker && <small className="pg-muted">{speaker} · </small>}
        {piece.text}
      </p>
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
