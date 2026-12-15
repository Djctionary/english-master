"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import UserNav from "@/components/UserNav";
import ProgressChart from "@/components/ProgressChart";
import type {
  AnalysisResult,
  ProgressData,
  ReviewQueueItem,
  ReviewQueueResult,
  ReviewResult,
  SentenceReviewState,
} from "@/lib/types";

const CARD_LIMIT = 10;
const MAX_REPLAYS = 3;

const RESULT_CONFIG: Record<ReviewResult, { label: string; shortLabel: string; color: string; bg: string }> = {
  full: { label: "Fully understood", shortLabel: "Got it", color: "var(--color-success)", bg: "var(--color-success-light)" },
  partial: { label: "Mostly understood", shortLabel: "Partial", color: "var(--color-warning)", bg: "var(--color-warning-light)" },
  missed: { label: "Missed it", shortLabel: "Missed", color: "var(--color-error)", bg: "var(--color-error-light)" },
};

function isValidAnalysis(a: unknown): a is AnalysisResult {
  if (!a || typeof a !== "object") return false;
  const obj = a as Record<string, unknown>;
  return typeof obj.paraphrase === "string" && Array.isArray(obj.vocabulary);
}

function useIsMobile(breakpoint = 480) {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [breakpoint]);
  return isMobile;
}

export default function ReviewPage() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const isMobile = useIsMobile();
  const [queue, setQueue] = useState<ReviewQueueResult | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [selectedResult, setSelectedResult] = useState<ReviewResult | null>(null);
  const [updatedState, setUpdatedState] = useState<SentenceReviewState | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [replayCount, setReplayCount] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [username, setUsername] = useState<string | null>(null);
  const [encouragement, setEncouragement] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressData | null>(null);

  const currentItem: ReviewQueueItem | null = queue?.items[currentIndex] ?? null;
  const sessionComplete = queue !== null && !loading && !error && !currentItem;
  const replaysLeft = MAX_REPLAYS - replayCount;

  const progressPercent = useMemo(() => {
    if (!queue || queue.items.length === 0) return 0;
    return Math.min(100, (currentIndex / queue.items.length) * 100);
  }, [currentIndex, queue]);

  async function loadQueue() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/review?limit=${CARD_LIMIT}`);
      if (!response.ok) throw new Error("Failed to load review queue.");
      const data = (await response.json()) as ReviewQueueResult;
      setQueue(data);
      setCurrentIndex(0);
      setRevealed(false);
      setSelectedResult(null);
      setUpdatedState(null);
      setReplayCount(0);
      setReviewedCount(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load review queue.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQueue();
    fetch("/api/auth").then((r) => r.json()).then((d) => {
      if (d.user) setUsername(d.user.username);
    }).catch(() => {});
    fetch("/api/progress")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ProgressData | null) => setProgress(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (reviewedCount === 10 && username) {
      setEncouragement(`Great work, ${username}! 10 sentences reviewed — consistency builds fluency.`);
      const timer = setTimeout(() => setEncouragement(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [reviewedCount, username]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentItem) return;

    // Don't call audio.load() here — React already updated the src attribute,
    // which triggers the browser to load the new audio. Calling load() explicitly
    // resets the iOS audio unlock token acquired from the user's navigation gesture,
    // causing subsequent auto-play and manual replay to fail silently.
    setAudioError(null);
    setReplayCount(0);

    const playOnReady = () => {
      // Best-effort auto-play; iOS may silently block this if no recent gesture.
      audio.play().catch(() => {});
      audio.removeEventListener("canplaythrough", playOnReady);
    };

    if (audio.readyState >= 3) {
      // Already buffered (cached audio) — play immediately without waiting for event.
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      audio.addEventListener("canplaythrough", playOnReady);
    }

    return () => audio.removeEventListener("canplaythrough", playOnReady);
  }, [currentItem?.sentence.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleReplay() {
    if (!revealed && replayCount >= MAX_REPLAYS) return;
    const audio = audioRef.current;
    if (!audio) return;

    // Reset position without calling pause() first — on iOS, pause() → play() in
    // the same handler can cause play() to resolve but produce no audio.
    // Keep this function synchronous so the iOS user-gesture token is not broken
    // by async/await before the play() call.
    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise) {
      playPromise
        .then(() => {
          if (!revealed) setReplayCount((c) => c + 1);
          setAudioError(null);
        })
        .catch(() => setAudioError("Audio unavailable."));
    } else {
      if (!revealed) setReplayCount((c) => c + 1);
    }
  }

  async function handleResult(result: ReviewResult) {
    if (!currentItem || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/review/${currentItem.sentence.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Failed to save review.");
      }
      const state = (await response.json()) as SentenceReviewState;
      setSelectedResult(result);
      setUpdatedState(state);
      setRevealed(true);
      setReviewedCount((c) => c + 1);
      setQueue((prev) =>
        prev ? { ...prev, dueCount: Math.max(0, prev.dueCount - 1) } : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save review.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleNext() {
    const nextIndex = currentIndex + 1;
    if (queue && nextIndex >= queue.items.length && queue.dueCount > 0) {
      void loadQueue();
      return;
    }
    setCurrentIndex(nextIndex);
    setRevealed(false);
    setSelectedResult(null);
    setUpdatedState(null);
    setAudioError(null);
  }

  const analysis: AnalysisResult | null =
    currentItem && isValidAnalysis(currentItem.sentence.analysis)
      ? currentItem.sentence.analysis
      : null;

  return (
    <main
      className="page-container"
      style={{
        minHeight: "100vh",
        backgroundColor: "var(--color-bg)",
        padding: "var(--space-2xl) var(--space-lg) var(--space-3xl)",
      }}
    >
      <div style={{ maxWidth: "1120px", margin: "0 auto", display: "grid", gap: "var(--space-xl)" }}>

        {/* Header */}
        <header className="page-header">
          <div className="page-header-title">
            <h1>Listen & recall.</h1>
          </div>
          <nav className="page-header-nav">
            <UserNav />
            <div className="page-header-divider" />
            <Link href="/learn" className="ui-button">
              Learn
            </Link>
            <Link href="/review" className="ui-button is-active">
              Review
            </Link>
            <Link href="/listening" className="ui-button">Listening</Link>
            <Link href="/speaking" className="ui-button">Speaking</Link>
            <div className="page-header-divider" />
            <ThemeToggle />
          </nav>
        </header>

        {/* Stats bar */}
        {queue && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)",
              gap: "1px",
              backgroundColor: "var(--color-border)",
              borderRadius: "var(--radius-md)",
              overflow: "hidden",
            }}
          >
            <StatCell label="Total" value={queue.totalSentences} />
            <StatCell label="Due Today" value={queue.dueCount} highlight />
            <StatCell label="Reviewed Today" value={queue.reviewedToday + reviewedCount} />
            <StatCell label="Mastered" value={queue.masteredCount} />
          </div>
        )}

        {/* Progress bar */}
        {queue && queue.items.length > 0 && !sessionComplete && (
          <div style={{ display: "grid", gap: "var(--space-xs)" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "var(--text-caption)",
                color: "var(--color-text-muted)",
              }}
            >
              <span>
                Card {Math.min(currentIndex + 1, queue.items.length)} / {queue.items.length}
              </span>
              <span>{Math.round(progressPercent)}%</span>
            </div>
            <div
              style={{
                width: "100%",
                height: "6px",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-border)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: "100%",
                  borderRadius: "var(--radius-full)",
                  backgroundColor: "var(--color-primary)",
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>
        )}

        {/* Encouragement toast */}
        {encouragement && (
          <div
            style={{
              padding: "var(--space-md) var(--space-lg)",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--color-success-light)",
              border: "1px solid var(--color-success-border)",
              color: "var(--color-success)",
              fontSize: "var(--text-small)",
              fontWeight: 600,
              textAlign: "center",
              animation: "dialogIn 0.2s ease-out",
            }}
          >
            {encouragement}
          </div>
        )}

        {/* Main card area */}
        <section
          className="card"
          style={{
            padding: "var(--space-xl)",
            display: "grid",
            alignContent: "start",
            gap: "var(--space-xl)",
          }}
        >
          {/* Loading */}
          {loading && (
            <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-small)" }}>
              Loading review queue...
            </p>
          )}

          {/* Error */}
          {!loading && error && (
            <div style={{ display: "grid", gap: "var(--space-md)" }}>
              <p style={{ color: "var(--color-error)", fontWeight: 600 }}>{error}</p>
              <button type="button" onClick={() => void loadQueue()} className="btn-primary">
                Reload
              </button>
            </div>
          )}

          {/* Session complete */}
          {sessionComplete && (
            <div
              style={{
                display: "grid",
                gap: "var(--space-lg)",
                textAlign: "center",
                padding: "var(--space-2xl) 0",
              }}
            >
              <div style={{ fontSize: "48px" }}>&#127942;</div>
              <h2
                style={{
                  fontSize: "var(--text-heading)",
                  color: "var(--color-text)",
                  fontWeight: 700,
                }}
              >
                {queue.dueCount > 0 ? "Session complete!" : "All caught up!"}
              </h2>
              <p
                style={{
                  color: "var(--color-text-secondary)",
                  maxWidth: "40ch",
                  margin: "0 auto",
                  lineHeight: "var(--leading-normal)",
                }}
              >
                {reviewedCount > 0
                  ? `${username ? `Well done, ${username}! ` : ""}You reviewed ${reviewedCount} sentence${reviewedCount === 1 ? "" : "s"} this session. Consistency is how fluency is built.`
                  : "No sentences are due right now. Come back later when your next review is scheduled."}
              </p>
              <div style={{ display: "flex", gap: "var(--space-md)", justifyContent: "center", marginTop: "var(--space-sm)" }}>
                <button type="button" onClick={() => void loadQueue()} className="btn-primary">
                  Refresh queue
                </button>
                <Link href="/learn" className="ui-button">
                  Go learn
                </Link>
              </div>
            </div>
          )}

          {/* Active card */}
          {!loading && !error && currentItem && (
            <>
              {/* Audio element */}
              <audio
                ref={audioRef}
                src={
                  currentItem.sentence.audioFilename
                    ? `/api/audio/${currentItem.sentence.audioFilename}`
                    : undefined
                }
                onError={() => setAudioError("Audio unavailable.")}
                playsInline
                preload="auto"
              />

              {/* Blind listen / Revealed */}
              {!revealed && (
                <div
                  style={{
                    borderRadius: "var(--radius-md)",
                    padding: "var(--space-2xl) var(--space-xl)",
                    background: "var(--color-surface-alt)",
                    border: "1px solid var(--color-border)",
                    display: "grid",
                    gap: "var(--space-xl)",
                    textAlign: "center",
                  }}
                >
                  {/* Audio icon + replay */}
                  <div style={{ display: "grid", gap: "var(--space-md)", justifyItems: "center" }}>
                    <button
                      type="button"
                      onClick={handleReplay}
                      disabled={replaysLeft <= 0}
                      aria-label="Replay audio"
                      style={{
                        width: "64px",
                        height: "64px",
                        borderRadius: "var(--radius-full)",
                        border: "none",
                        backgroundColor: replaysLeft > 0 ? "var(--color-primary)" : "var(--color-border)",
                        color: "var(--color-surface)",
                        fontSize: "24px",
                        cursor: replaysLeft > 0 ? "pointer" : "not-allowed",
                        transition: "background-color var(--transition-fast), transform var(--transition-fast)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      &#9654;
                    </button>
                    <div style={{ fontSize: "var(--text-caption)", color: "var(--color-text-muted)" }}>
                      {replaysLeft > 0
                        ? `${replaysLeft} replay${replaysLeft === 1 ? "" : "s"} remaining`
                        : "No replays left"}
                    </div>
                    {currentItem.sentence.tag && (
                      <div style={{
                        fontSize: "var(--text-caption)",
                        color: "var(--color-text-secondary)",
                        background: "var(--color-border)",
                        borderRadius: "var(--radius-full)",
                        padding: "2px var(--space-sm)",
                      }}>
                        {currentItem.sentence.tag.type}: {currentItem.sentence.tag.name}
                      </div>
                    )}
                  </div>

                  {audioError && (
                    <p style={{ color: "var(--color-error)", fontSize: "var(--text-small)", margin: 0 }}>
                      {audioError}
                    </p>
                  )}

                  {/* How well did you understand? */}
                  <div style={{ display: "grid", gap: "var(--space-md)" }}>
                    <p style={{ fontSize: "var(--text-small)", color: "var(--color-text-secondary)", margin: 0 }}>
                      How well did you understand?
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "var(--space-sm)" }}>
                      {(["full", "partial", "missed"] as ReviewResult[]).map((r) => {
                        const cfg = RESULT_CONFIG[r];
                        return (
                          <button
                            key={r}
                            type="button"
                            disabled={submitting}
                            onClick={() => handleResult(r)}
                            style={{
                              borderRadius: "var(--radius-sm)",
                              padding: "var(--space-md) var(--space-sm)",
                              border: "1px solid var(--color-border)",
                              backgroundColor: "var(--color-surface)",
                              cursor: submitting ? "not-allowed" : "pointer",
                              opacity: submitting ? 0.5 : 1,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "var(--space-sm)",
                              transition: "background-color var(--transition-fast)",
                            }}
                          >
                            <span
                              style={{
                                width: "8px",
                                height: "8px",
                                borderRadius: "var(--radius-full)",
                                backgroundColor: cfg.color,
                                flexShrink: 0,
                              }}
                            />
                            <span
                              style={{
                                fontSize: "var(--text-small)",
                                fontWeight: 600,
                                color: "var(--color-text)",
                              }}
                            >
                              {isMobile ? cfg.shortLabel : cfg.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Revealed state */}
              {revealed && (
                <div
                  style={{
                    borderRadius: "var(--radius-md)",
                    padding: "var(--space-xl)",
                    background: "var(--color-surface-alt)",
                    border: "1px solid var(--color-border)",
                    display: "grid",
                    gap: "var(--space-lg)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "var(--space-md)",
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-sm)", flexWrap: "wrap" }}>
                      <span className="section-label">Revealed</span>
                      {currentItem.sentence.tag && (
                        <span style={{
                          fontSize: "var(--text-caption)",
                          color: "var(--color-text-secondary)",
                          background: "var(--color-border)",
                          borderRadius: "var(--radius-full)",
                          padding: "2px var(--space-sm)",
                        }}>
                          {currentItem.sentence.tag.type}: {currentItem.sentence.tag.name}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: "var(--space-sm)", alignItems: "center" }}>
                      <button type="button" onClick={handleReplay} className="btn-secondary">
                        Replay
                      </button>
                      <button type="button" onClick={handleNext} className="btn-primary">
                        Next &rarr;
                      </button>
                    </div>
                  </div>

                  {audioError && (
                    <p style={{ color: "var(--color-error)", fontSize: "var(--text-small)", margin: 0 }}>
                      {audioError}
                    </p>
                  )}

                  <p
                    style={{
                      fontSize: "var(--text-heading)",
                      lineHeight: 1.5,
                      fontWeight: 600,
                      color: "var(--color-text)",
                      margin: 0,
                    }}
                  >
                    {currentItem.sentence.correctedSentence}
                  </p>
                </div>
              )}

              {/* After reveal: result + breakdown */}
              {revealed && (
                <>
                  {/* Result feedback */}
                  {selectedResult && updatedState && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: "1px",
                        backgroundColor: "var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        overflow: "hidden",
                      }}
                    >
                      <MiniStat
                        label="Result"
                        value={isMobile ? RESULT_CONFIG[selectedResult].shortLabel : RESULT_CONFIG[selectedResult].label}
                        color={RESULT_CONFIG[selectedResult].color}
                      />
                      <MiniStat label="Stage" value={`${updatedState.stage}`} />
                      <MiniStat label="Next" value={formatInterval(updatedState.nextReviewAt)} />
                    </div>
                  )}

                  {/* Compact breakdown */}
                  {analysis && (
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
                          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-sm)", marginTop: "var(--space-sm)" }}>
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
                                <div style={{ display: "flex", alignItems: "baseline", gap: "var(--space-sm)", flexWrap: "wrap" }}>
                                  <strong style={{ color: "var(--color-text)", fontSize: "var(--text-small)" }}>{v.word}</strong>
                                  {v.phonetic && (
                                    <span style={{
                                      color: "var(--color-text-muted)",
                                      fontSize: "var(--text-caption)",
                                      whiteSpace: "nowrap",
                                    }}>
                                      {v.phonetic}
                                    </span>
                                  )}
                                </div>
                                <div style={{
                                  color: "var(--color-text-secondary)",
                                  fontSize: "var(--text-small)",
                                  marginTop: "2px",
                                  lineHeight: "var(--leading-normal)",
                                }}>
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
                                <span style={{ fontSize: "var(--text-small)", color: "var(--color-text)" }}>
                                  <strong>{layer.added}</strong>
                                  <span style={{ color: "var(--color-text-muted)", marginLeft: "var(--space-xs)" }}>
                                    ({layer.explanation})
                                  </span>
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>

        {/* Learning activity chart */}
        {progress && progress.totalSentences > 0 && (
          <section
            className="card"
            style={{
              padding: "var(--space-xl)",
              display: "grid",
              gap: "var(--space-md)",
            }}
          >
            <h2
              style={{
                fontSize: "var(--text-heading)",
                fontWeight: "var(--weight-semibold)",
                color: "var(--color-text)",
                margin: 0,
              }}
            >
              Recent learning activity
            </h2>
            <ProgressChart data={progress} />
          </section>
        )}
      </div>
    </main>
  );
}

/* ---- Helper components ---- */

function StatCell({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div
      style={{
        padding: "var(--space-md) var(--space-lg)",
        backgroundColor: "var(--color-surface)",
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: "var(--text-caption)", color: "var(--color-text-muted)", marginBottom: "2px" }}>
        {label}
      </div>
      <div
        style={{
          fontSize: "22px",
          fontWeight: 700,
          color: highlight ? "var(--color-primary)" : "var(--color-text)",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ padding: "var(--space-md)", backgroundColor: "var(--color-surface)", textAlign: "center" }}>
      <div style={{ fontSize: "var(--text-tiny)", color: "var(--color-text-muted)", marginBottom: "2px" }}>
        {label}
      </div>
      <div style={{ fontSize: "var(--text-small)", fontWeight: 600, color: color ?? "var(--color-text)" }}>
        {value}
      </div>
    </div>
  );
}

function formatInterval(nextReviewAt: string): string {
  const ms = new Date(nextReviewAt).getTime() - Date.now();
  if (ms < 0) return "Now";
  const hours = Math.floor(ms / (1000 * 60 * 60));
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}
