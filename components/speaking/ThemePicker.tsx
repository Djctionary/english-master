import { useState } from "react";
import { themes } from "@/lib/speaking/questions";
import type { Detail } from "@/lib/speaking/types";
import { api, card, row, stack } from "./shared";

export default function ThemePicker({ open }: { open: (d: Detail) => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function start(themeId?: string) {
    setBusy(true);
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      setError("Allow microphone access in a secure browser to start.");
      setBusy(false);
      return;
    }
    try {
      const result = await api<Omit<Detail, "attempts">>("drills", "POST", {
        themeId,
      });
      open({ ...result, attempts: [] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card" style={card}>
      <div style={{ ...row, justifyContent: "space-between" }}>
        <h2>Interview practice</h2>
        <button className="btn-primary" disabled={busy} onClick={() => start()}>
          Random theme
        </button>
      </div>
      <p>
        Choose a theme to start. You’ll hear four questions once each. Recording
        starts after each question and lasts up to 45 seconds.
      </p>
      <div
        style={{
          ...stack,
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 130px), 1fr))",
          gap: "var(--space-md)",
        }}
      >
        {themes.map((t) => (
          <button
            key={t.id}
            className="btn-secondary"
            style={{
              justifyContent: "space-between",
              textAlign: "left",
              padding: "var(--space-md) var(--space-lg)",
              fontSize: "var(--text-body)",
            }}
            disabled={busy}
            onClick={() => start(t.id)}
          >
            {t.title}
            <span style={{ color: "var(--color-primary)" }} aria-hidden>
              →
            </span>
          </button>
        ))}
      </div>
      {busy && <p role="status" className="pg-muted">Starting drill…</p>}
      {error && <p role="alert" className="pg-alert">{error}</p>}
    </section>
  );
}
