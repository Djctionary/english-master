import { useEffect, useState } from "react";
import type { Summary, Practice } from "@/lib/listening";
import ConfirmDialog from "@/components/ConfirmDialog";
import { api, card, row } from "./shared";
export default function SessionList({ open }: { open: (p: Practice) => void }) {
  const [list, setList] = useState<Summary[]>(),
    [target, setTarget] = useState<Summary>(),
    [deleting, setDeleting] = useState(false),
    [error, setError] = useState("");
  async function remove() {
    if (!target || deleting) return;
    setDeleting(true);
    setTarget(undefined);
    setError("");
    try {
      await api("sessions/" + target.id, "DELETE");
      setList((items) => items?.filter((item) => item.id !== target.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }
  useEffect(() => {
    api<Summary[]>("sessions")
      .then(setList)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="card" style={card}>
      <h2>Session history</h2>
      {error && (
        <p role="alert" className="pg-alert">
          {error}
        </p>
      )}
      {!error && !list && (
        <p className="pg-muted" role="status">
          Loading…
        </p>
      )}
      {list?.length === 0 && (
        <p className="pg-empty">Your clips will appear here.</p>
      )}
      {list?.map((s) => (
        <div key={s.id} className="pg-list-item">
          <div>
            <strong>{s.title}</strong>
            <br />
            <small>
              {new Date(s.createdAt).toLocaleDateString()} · {s.passedCount} /{" "}
              {s.segmentCount} passed
              {s.segmentCount > 0 &&
                " · " +
                  Math.round((s.passedCount / s.segmentCount) * 100) +
                  "%"}
            </small>{" "}
            <span className="pg-badge" data-status={s.status}>
              {s.status}
            </span>
          </div>
          <div style={row}>
            {s.status === "active" && (
              <button
                className="btn-secondary"
                disabled={deleting}
                onClick={() =>
                  api<Practice>("sessions/" + s.id)
                    .then(open)
                    .catch((e) => setError(e.message))
                }
              >
                Resume
              </button>
            )}
            <button
              className="ui-button"
              aria-label={`Delete ${s.title}`}
              disabled={deleting}
              onClick={() => setTarget(s)}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={!!target}
        title="Delete session?"
        message={`Permanently delete “${target?.title}”, its audio and all practice attempts? Saved Review cards will stay.`}
        confirmLabel="Delete session"
        onCancel={() => setTarget(undefined)}
        onConfirm={remove}
      />
    </section>
  );
}
