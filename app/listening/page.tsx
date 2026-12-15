"use client";
import { useState } from "react";
import PageNav from "@/components/PageNav";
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
        <PageNav active="/listening" />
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
