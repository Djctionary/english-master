"use client";
import Link from "next/link";
import { useState } from "react";
import UserNav from "@/components/UserNav";
import ThemeToggle from "@/components/ThemeToggle";
import UploadCard from "@/components/listening/UploadCard";
import SessionList from "@/components/listening/SessionList";
import PracticeView from "@/components/listening/PracticeView";
import { stack } from "@/components/listening/shared";
import type { Practice } from "@/lib/listening";
export default function Listening() {
  const [practice, open] = useState<Practice>();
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
          <h1>Listening</h1>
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
          <Link className="ui-button is-active" href="/listening">
            Listening
          </Link>
          <Link href="/speaking" className="ui-button">Speaking</Link>
          <div className="page-header-divider" />
          <ThemeToggle />
        </nav>
      </header>
      {practice ? (
        <PracticeView initial={practice} close={() => open(undefined)} />
      ) : (
        <>
          <UploadCard open={open} />
          <SessionList open={open} />
        </>
      )}
    </main>
  );
}
