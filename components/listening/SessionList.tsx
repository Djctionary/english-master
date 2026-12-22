import { useEffect, useState } from "react";
import type { Summary, Practice } from "@/lib/listening";
import { api, card } from "./shared";
export default function SessionList({ open }: { open: (p: Practice) => void }) {
  const [list, setList] = useState<Summary[]>(),
    [error, setError] = useState("");
  useEffect(() => {
    api<Summary[]>("sessions")
      .then(setList)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="card" style={card}>
      <h2>Session history</h2>
      {error && <p role="alert" className="pg-alert">{error}</p>}
      {!error && !list && <p className="pg-muted" role="status">Loading…</p>}
      {list?.length === 0 && <p className="pg-empty">Your clips will appear here.</p>}
      {list?.map((s) => (
        <div key={s.id} className="pg-list-item">
          <div>
            <strong>{s.title}</strong>
            <br />
            <small>
              {new Date(s.createdAt).toLocaleDateString()} · {s.passedCount} /{" "}
              {s.segmentCount} passed
              {s.segmentCount > 0 &&
                " · " + Math.round((s.passedCount / s.segmentCount) * 100) + "%"}
            </small>
            {" "}
            <span className="pg-badge" data-status={s.status}>{s.status}</span>
          </div>
          {s.status === "active" && (
            <button
              className="btn-secondary"
              onClick={() =>
                api<Practice>("sessions/" + s.id)
                  .then(open)
                  .catch((e) => setError(e.message))
              }
            >
              Resume
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
