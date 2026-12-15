import { useEffect, useState } from "react";
import type { Summary, Practice } from "@/lib/listening";
import { api, card, row } from "./shared";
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
      {error && <p role="alert">{error}</p>}
      {!error && !list && "Loading…"}
      {list?.length === 0 && "Your clips will appear here."}
      {list?.map((s) => (
        <div key={s.id} style={{ ...row, justifyContent: "space-between" }}>
          <div>
            <strong>{s.title}</strong>
            <br />
            <small>
              {new Date(s.createdAt).toLocaleDateString()} · {s.segmentCount}{" "}
              sentences · {s.status}
            </small>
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
