import { useState } from "react";
import { wordDiff, type Op } from "@/lib/word-diff";
import type { Segment } from "@/lib/listening";
import { api, row, stack } from "./shared";
export default function WordDiff({
  piece,
  answer,
  ops,
  fix,
}: {
  piece: Segment;
  answer: string;
  ops: Op[];
  fix: (piece: Segment) => void;
}) {
  const [editing, edit] = useState(false),
    [error, setError] = useState(""),
    [updated, setUpdated] = useState(false);
  const marks = updated ? wordDiff(piece.text, answer).ops : ops;
  return (
    <div style={stack}>
      <div className="diff-grid">
        {(["ref", "hyp"] as const).map((side) => (
          <div key={side}>
            <h3>{side === "ref" ? "Original" : "You said"}</h3>
            {marks.map(
              (op, i) =>
                op[side] && (
                  <span
                    key={i}
                    style={{
                      color:
                        op.type === "match" || op.type === "minor"
                          ? "var(--color-text)"
                          : side === "ref"
                            ? "var(--color-correction-added)"
                            : "var(--color-correction-removed)",
                      background:
                        op.type === "minor"
                          ? "var(--color-warning-light)"
                          : undefined,
                      borderRadius: op.type === "minor" ? 4 : undefined,
                      textDecoration:
                        op.type === "match"
                          ? "none"
                          : op.type === "minor"
                            ? "underline dotted var(--color-warning)"
                            : side === "ref"
                              ? "underline"
                              : "line-through",
                    }}
                  >
                    {op[side]}{" "}
                  </span>
                ),
            )}
          </div>
        ))}
      </div>
      {marks.some((o) => o.type === "minor") && (
        <p className="pg-muted">
          Highlighted in yellow: a contraction and its full form count as the
          same words.
        </p>
      )}
      {editing ? (
        <form
          style={row}
          onSubmit={async (e) => {
            e.preventDefault();
            const text = new FormData(e.currentTarget).get("text");
            try {
              fix(
                await api<Segment>("segments/" + piece.id, "PATCH", { text }),
              );
              setUpdated(true);
              edit(false);
              setError("");
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <textarea
            className="input-base"
            name="text"
            aria-label="Reference"
            defaultValue={piece.text}
            required
            maxLength={4000}
          />
          <button className="btn-secondary">Save correction</button>
          <button
            type="button"
            className="ui-button"
            onClick={() => edit(false)}
          >
            Cancel
          </button>
          {error && (
            <p role="alert" className="pg-alert">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div>
          <button className="ui-button" onClick={() => edit(true)}>
            Fix reference
          </button>
        </div>
      )}
    </div>
  );
}
