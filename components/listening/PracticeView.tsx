import { useState, useCallback } from "react";
import type { Practice, Segment } from "@/lib/listening";
import {
  playbackRange,
  useSegmentPlayer,
  type Player,
} from "./useSegmentPlayer";
import { api, card, row } from "./shared";
import styles from "./Practice.module.css";
import RepeatStep from "./RepeatStep";
import ConfirmDialog from "@/components/ConfirmDialog";
export type StepProps = {
  piece: Segment;
  player: Player;
  fix: (piece: Segment) => void;
  next: () => void;
  count: (passed?: Segment) => void;
};
export default function PracticeView({
  initial,
  close,
}: {
  initial: Practice;
  close: () => void;
}) {
  const { session } = initial;
  const [pieces, setPieces] = useState(initial.segments),
    [index, setIndex] = useState(session.currentIndex);
  const [stage, setStage] = useState<"repeat" | "summary">("repeat");
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [counts, setCounts] = useState(initial.attemptCounts),
    [busy, setBusy] = useState(false),
    [confirming, setConfirming] = useState(false),
    [error, setError] = useState("");
  const [start] = useState(Date.now),
    [seconds, setSeconds] = useState(0);
  const piece = pieces[index],
    player = useSegmentPlayer(session.id, pieces, index);
  const navigatingDisabled = busy || (!player.ready && !player.error);
  const fix = useCallback((updated: Segment) => {
    setPieces((list) => list.map((p) => (p.id === updated.id ? updated : p)));
  }, []);
  const count = useCallback(
    (passed?: Segment) => {
      setCounts((c) => ({ repeat: c.repeat + 1 }));
      if (passed) fix({ ...passed, passed: true });
    },
    [fix],
  );
  const rate = pieces.length
    ? Math.round(
        (pieces.filter((p) => p.passed || p.passedText).length /
          pieces.length) *
          100,
      )
    : 0;
  async function move(to: number | null) {
    player.stop();
    setError("");
    // Moving on counts as passing, and there is no way back except a reset.
    if (to !== null && to > index && !piece.passed && !piece.passedText) {
      fix({ ...piece, passed: true });
      api("segments/" + piece.id + "/accept", "POST").catch(() =>
        setError("Could not save your progress. You can keep practicing."),
      );
    }
    if (to === pieces.length) {
      setSeconds(Math.round((Date.now() - start) / 1000));
      setStage("summary");
      return;
    }
    if (to !== null) {
      // Start inside the tap gesture, before the network round trip.
      setIndex(to);
      if (player.ready) void player.play(...playbackRange(pieces, to));
    }
    setBusy(true);
    try {
      await api(
        "sessions/" + session.id,
        "PATCH",
        to === null ? { status: "completed" } : { currentIndex: to },
      );
      if (to === null) return close();
    } catch (e) {
      setError(
        to === null
          ? (e as Error).message
          : "Could not save your position. You can keep practicing.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={`card ${styles.practice}`} style={card}>
      <div style={{ ...row, justifyContent: "space-between" }}>
        <strong>{session.title}</strong>
        <button className="ui-button" onClick={close} disabled={busy}>
          All sessions
        </button>
      </div>
      {error && (
        <p role="alert" className="pg-alert">
          {error}
        </p>
      )}
      {stage === "summary" ? (
        <>
          <h2>Session summary</h2>
          <p>
            {rate}% passed · {counts.repeat} repeat attempts
          </p>
          <p>
            Time this visit · {Math.floor(seconds / 60)}m {seconds % 60}s
          </p>
          <p className="pg-notice">
            Finishing deletes your audio clip and keeps your attempts in
            history.
          </p>
          <div style={row}>
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={() => setStage("repeat")}
            >
              Back
            </button>
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              Finish
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ ...row, justifyContent: "space-between" }}>
            <span>
              Sentence {index + 1} / {pieces.length}
            </span>
            <div style={row}>
              <button
                className="ui-button"
                disabled={navigatingDisabled}
                onClick={() => move(index + 1)}
              >
                Next
              </button>
            </div>
          </div>
          <p className="pg-muted" aria-live="polite">
            {rate}% passed
          </p>
          <div
            className="pg-progress"
            role="progressbar"
            aria-label="Session progress"
            aria-valuemin={1}
            aria-valuemax={pieces.length}
            aria-valuenow={index + 1}
          >
            <span
              style={{ width: ((index + 1) / pieces.length) * 100 + "%" }}
            />
          </div>
          {player.error && (
            <p role="alert" className="pg-alert">
              {player.error}
            </p>
          )}
          <RepeatStep
            key={piece.id}
            busy={navigatingDisabled}
            {...{ piece, player, fix, count }}
            visible={revealed.has(piece.id)}
            reveal={() =>
              setRevealed((current) => new Set(current).add(piece.id))
            }
            next={() => move(index + 1)}
          />
        </>
      )}
      <ConfirmDialog
        open={confirming}
        title="Finish and delete the clip?"
        message="Your audio clip will be deleted. Your text attempts stay in history, and this session can no longer be resumed."
        confirmLabel="Finish"
        variant="danger"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          move(null);
        }}
      />
    </section>
  );
}
