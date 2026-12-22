"use client";

import type { ReactNode } from "react";
import type { AnalysisResult } from "@/lib/types";
import CorrectionComparison from "@/components/CorrectionComparison";
import ColorCodedSentence from "@/components/ColorCodedSentence";
import AudioPlayer from "@/components/AudioPlayer";
import DetailView from "@/components/DetailView";

export function isAnalysisResult(value: unknown): value is AnalysisResult {
  if (!value || typeof value !== "object") return false;
  const analysis = value as Partial<AnalysisResult>;

  if (typeof analysis.originalSentence !== "string") return false;
  if (typeof analysis.correctedSentence !== "string") return false;
  if (!Array.isArray(analysis.corrections)) return false;
  if (!Array.isArray(analysis.clauses)) return false;
  if (!Array.isArray(analysis.components)) return false;
  if (!Array.isArray(analysis.vocabulary)) return false;
  if (!Array.isArray(analysis.grammarNotes)) return false;
  if (typeof analysis.paraphrase !== "string") return false;
  if (!analysis.structureAnalysis || typeof analysis.structureAnalysis !== "object") {
    return false;
  }

  const structure = analysis.structureAnalysis as Partial<AnalysisResult["structureAnalysis"]>;
  if (typeof structure.clauseConnections !== "string") return false;
  if (typeof structure.tenseLogic !== "string") return false;
  if (typeof structure.phraseExplanations !== "string") return false;

  return true;
}

export default function SentenceAnalysisCard({
  analysis,
  audioKey,
  audioFilename,
  badge,
}: {
  analysis: AnalysisResult;
  audioKey: string;
  audioFilename: string | null;
  badge?: ReactNode;
}) {
  return (
    <section className="card" style={{ overflow: "hidden" }}>
      {analysis.corrections.length > 0 && (
        <div
          style={{
            padding: "var(--space-lg)",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <CorrectionComparison
            originalSentence={analysis.originalSentence}
            correctedSentence={analysis.correctedSentence}
            corrections={analysis.corrections}
          />
        </div>
      )}
      <div
        style={{
          padding: "var(--space-lg)",
          borderBottom: "1px solid var(--color-border)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-md)",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1, minWidth: 0, lineHeight: "var(--leading-relaxed)" }}>
            <ColorCodedSentence
              components={analysis.components}
              correctedSentence={analysis.correctedSentence}
              vocabularyWords={analysis.vocabulary.map((v) => v.word)}
            />
          </div>
          {badge}
          <AudioPlayer key={audioKey} audioFilename={audioFilename} />
        </div>
      </div>
      <DetailView analysis={analysis} />
    </section>
  );
}
