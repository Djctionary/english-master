"use client";
import Link from "next/link";
import { useState } from "react";
import UserNav from "@/components/UserNav";
import ThemeToggle from "@/components/ThemeToggle";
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
        <nav className="page-header-nav" style={{ flexWrap: "wrap" }}>
          <UserNav />
          <div className="page-header-divider" />
          <Link className="ui-button" href="/learn">
            Learn
          </Link>
          <Link className="ui-button" href="/review">
            Review
          </Link>
          <Link className="ui-button" href="/listening">
            Listening
          </Link>
          <Link href="/speaking" className="ui-button is-active">
            Speaking
          </Link>
          <div className="page-header-divider" />
          <ThemeToggle />
        </nav>
      </header>
      {preview && (
        <p role="status">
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
