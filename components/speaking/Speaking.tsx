"use client";
import { useState } from "react";
import PageNav from "@/components/PageNav";
import ThemePicker from "@/components/speaking/ThemePicker";
import DrillHistory from "@/components/speaking/DrillHistory";
import DrillView from "@/components/speaking/DrillView";
import { stack } from "@/components/speaking/shared";
import type { Detail } from "@/lib/speaking/types";
export default function Speaking({ preview }: { preview: boolean }) {
  const [practice, open] = useState<Detail>();
  return (
    <main
      style={{
        ...stack,
        maxWidth: 960,
        margin: "auto",
        padding: "var(--space-2xl) var(--space-lg)",
      }}
    >
      <header className="page-header">
        <div className="page-header-title">
          <h1>Speaking</h1>
        </div>
        <PageNav active="/speaking" />
      </header>
      {preview && (
        <p role="status" className="pg-notice">
          Local preview · Transcripts are saved. Add OPENAI_API_KEY to enable AI
          feedback.
        </p>
      )}
      {practice ? (
        <DrillView initial={practice} close={() => open(undefined)} />
      ) : (
        <>
          <ThemePicker open={open} />
          <DrillHistory resume={open} />
        </>
      )}
    </main>
  );
}
