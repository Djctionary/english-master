import { useEffect, useRef, useState } from "react";

export default function QuestionPlayer({
  themeId,
  index,
  onEnded,
}: {
  themeId: string;
  index: number;
  onEnded: () => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const audio = ref.current!;
    let cancelled = false;
    audio.play().catch((e) => {
      if (!cancelled) {
        if (e.name === "NotAllowedError") setBlocked(true);
        else setFailed(true);
      }
    });
    return () => {
      cancelled = true;
      audio.pause();
    };
  }, []);
  return (
    <>
      <audio
        ref={ref}
        src={`/api/speaking/questions/audio?themeId=${themeId}&index=${index}`}
        onEnded={onEnded}
        onError={() => setFailed(true)}
      />
      {failed ? (
        <p role="alert" className="pg-alert">
          Question audio is unavailable. Check the voice configuration and
          resume this drill.
        </p>
      ) : blocked ? (
        <button
          className="btn-primary"
          onClick={() => {
            setBlocked(false);
            ref.current?.play().catch(() => setFailed(true));
          }}
        >
          Play question
        </button>
      ) : (
        <p role="status" className="pg-muted">Listen · Recording starts automatically</p>
      )}
    </>
  );
}
