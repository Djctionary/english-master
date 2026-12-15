import { useState, useEffect } from "react";
import { findTheme } from "@/lib/speaking/questions";
import type { HistoryItem, Detail } from "@/lib/speaking/types";
import { api, card, stack } from "./shared";
import FeedbackPanel from "./FeedbackPanel";

export default function DrillHistory({
  resume,
}: {
  resume: (d: Detail) => void;
}) {
  const [list, setList] = useState<HistoryItem[]>(),
    [detail, setDetail] = useState<Detail>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<HistoryItem[]>("drills")
      .then(setList)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="card" style={card}>
      <h2>Drill history</h2>
      {error && <p role="alert" className="pg-alert">{error}</p>}
      {!list && !error && <p className="pg-muted" role="status">Loading…</p>}
      {list?.length === 0 && <p className="pg-empty">Your interviews will appear here.</p>}
      {list?.map((d) => (
        <div key={d.id} style={stack}>
          <div className="pg-list-item">
            <div>
              <strong>{findTheme(d.themeId)?.title}</strong>
              <br />
              <small>
                {new Date(d.createdAt).toLocaleDateString()} · {d.attemptCount}{" "}
                attempts
              </small>{" "}
              <span className="pg-badge" data-status={d.status}>{d.status}</span>
            </div>
            <button
              className="btn-secondary"
              aria-expanded={detail?.drill.id === d.id}
              onClick={() => {
                if (detail?.drill.id === d.id) return setDetail(undefined);
                setError("");
                api<Detail>("drills/" + d.id)
                  .then(setDetail)
                  .catch((e) => setError(e.message));
              }}
            >
              {detail?.drill.id === d.id ? "Close" : "Open"}
            </button>
          </div>
          {detail?.drill.id === d.id && (
            <>
              {detail.attempts.map((a, i) => (
                <details key={a.id}>
                  <summary
                    style={{ cursor: "pointer", padding: "var(--space-md) 0" }}
                  >
                    Attempt {i + 1} · {a.questionText}
                  </summary>
                  <FeedbackPanel attempt={a} />
                </details>
              ))}
              {d.status === "active" && (
                <button className="btn-primary" onClick={() => resume(detail)}>
                  Resume drill
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </section>
  );
}
