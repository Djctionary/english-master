import { useState } from "react";
import { wordDiff, type Op } from "@/lib/word-diff";
import type { Segment } from "@/lib/listening";
import { api, row, stack } from "./shared";
export default function WordDiff({
  piece,
  answer,
  ops,
  fix,
  repeat = false,
}: {
  piece: Segment;
  answer: string;
  ops: Op[];
  fix: (piece: Segment) => void;
  repeat?: boolean;
}) {
  const [editing, edit] = useState(false),
    [error, setError] = useState(""),
    [updated, setUpdated] = useState(false);
  const marks = updated ? wordDiff(piece.text, answer).ops : ops;
  return (
    <div style={stack}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2,minmax(0,1fr))",
          gap: "var(--space-lg)",
          lineHeight: 1.8,
        }}
      >
        {(["ref", "hyp"] as const).map((side) => (
          <div key={side}>
            <h3>
              {side === "ref" ? "Original" : repeat ? "You said" : "You typed"}
            </h3>
            {marks.map(
              (op, i) =>
                op[side] && (
                  <span
                    key={i}
                    style={{
                      color:
                        op.type === "match"
                          ? "var(--color-text)"
                          : side === "ref"
                            ? "var(--color-correction-added)"
                            : "var(--color-correction-removed)",
                      textDecoration:
                        op.type === "match"
                          ? "none"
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
          {error}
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
