import { wordsPerMinute, type Attempt } from "@/lib/speaking/types";
import { stack } from "./shared";

export default function FeedbackPanel({ attempt: a }: { attempt: Attempt }) {
  const { feedback: f } = a;
  return (
    <div style={{ ...stack, lineHeight: "var(--leading-normal)" }}>
      <div>
        <h3>Your answer</h3>
        <p>{a.transcript}</p>
      </div>
      <small style={{ color: "var(--color-text-secondary)" }}>
        {(a.durationMs / 1000).toFixed(1)} seconds · {a.wordCount} words ·{" "}
        {wordsPerMinute(a)} words per minute
      </small>
      {!f ? (
        <p>Transcript only · AI feedback was off for this attempt.</p>
      ) : (
        <>
          {f.note && <p>{f.note}</p>}
          <div>
            <h3>Core errors</h3>
            {!f.coreErrors.length && <p>No core errors found.</p>}
            {f.coreErrors.map((e, i) => (
              <div
                key={i}
                style={{
                  borderBottom: "1px solid var(--color-border)",
                  padding: "var(--space-md) 0",
                }}
              >
                <span className="section-label">
                  {e.category.replace("_", " ")}
                </span>
                <p>
                  <span style={{ color: "var(--color-correction-removed)" }}>
                    You said “{e.youSaid}”
                  </span>{" "}
                  →{" "}
                  <span style={{ color: "var(--color-correction-added)" }}>
                    Better “{e.better}”
                  </span>
                </p>
                <p>{e.why}</p>
              </div>
            ))}
          </div>
          <div
            style={{
              padding: "var(--space-lg)",
              background: "var(--color-primary-light)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <h3>Improved answer</h3>
            <p>{f.improvedAnswer}</p>
          </div>
        </>
      )}
    </div>
  );
}
