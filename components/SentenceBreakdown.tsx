import type { AnalysisResult } from "@/lib/types";

export default function SentenceBreakdown({
  analysis,
}: {
  analysis: AnalysisResult;
}) {
  return (
    <div style={{ display: "grid", gap: "var(--space-md)" }}>
      {/* Paraphrase */}
      {analysis.paraphrase && (
        <div
          style={{
            padding: "var(--space-md) var(--space-lg)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
          }}
        >
          <span className="section-label">Meaning</span>
          <p
            style={{
              margin: "var(--space-xs) 0 0",
              fontSize: "var(--text-small)",
              lineHeight: "var(--leading-normal)",
              color: "var(--color-text)",
            }}
          >
            {analysis.paraphrase}
          </p>
        </div>
      )}

      {/* Vocabulary */}
      {analysis.vocabulary.length > 0 && (
        <div
          style={{
            padding: "var(--space-md) var(--space-lg)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
          }}
        >
          <span className="section-label">Key vocabulary</span>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "var(--space-sm)",
              marginTop: "var(--space-sm)",
            }}
          >
            {analysis.vocabulary.map((v, i) => (
              <div
                key={i}
                style={{
                  padding: "var(--space-sm) var(--space-md)",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: "var(--space-sm)",
                    flexWrap: "wrap",
                  }}
                >
                  <strong
                    style={{
                      color: "var(--color-text)",
                      fontSize: "var(--text-small)",
                    }}
                  >
                    {v.word}
                  </strong>
                  {v.phonetic && (
                    <span
                      style={{
                        color: "var(--color-text-muted)",
                        fontSize: "var(--text-caption)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {v.phonetic}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    color: "var(--color-text-secondary)",
                    fontSize: "var(--text-small)",
                    marginTop: "2px",
                    lineHeight: "var(--leading-normal)",
                  }}
                >
                  {v.definition}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sentence skeleton */}
      {analysis.sentenceSkeleton && (
        <div
          style={{
            padding: "var(--space-md) var(--space-lg)",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
          }}
        >
          <span className="section-label">Structure</span>
          <div style={{ marginTop: "var(--space-sm)" }}>
            <div
              style={{
                display: "flex",
                gap: "var(--space-sm)",
                alignItems: "baseline",
                marginBottom: "var(--space-xs)",
              }}
            >
              <span
                style={{
                  fontSize: "var(--text-tiny)",
                  fontWeight: 700,
                  color: "var(--color-primary)",
                  textTransform: "uppercase",
                  minWidth: "32px",
                }}
              >
                Core
              </span>
              <span
                style={{
                  fontSize: "var(--text-small)",
                  fontWeight: 600,
                  color: "var(--color-text)",
                }}
              >
                {analysis.sentenceSkeleton.core}
              </span>
            </div>
            {analysis.sentenceSkeleton.layers.map((layer, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  gap: "var(--space-sm)",
                  alignItems: "baseline",
                  paddingLeft: "var(--space-md)",
                  marginBottom: "2px",
                }}
              >
                <span
                  style={{
                    fontSize: "var(--text-tiny)",
                    fontWeight: 600,
                    color: "var(--color-accent-violet)",
                    minWidth: "44px",
                  }}
                >
                  + {layer.label}
                </span>
                <span
                  style={{
                    fontSize: "var(--text-small)",
                    color: "var(--color-text)",
                  }}
                >
                  <strong>{layer.added}</strong>
                  <span
                    style={{
                      color: "var(--color-text-muted)",
                      marginLeft: "var(--space-xs)",
                    }}
                  >
                    ({layer.explanation})
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
