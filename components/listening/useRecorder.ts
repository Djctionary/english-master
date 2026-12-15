import { useEffect, useRef, useState } from "react";
export function useRecorder({ maxMs }: { maxMs: number }) {
  const [recording, setRecording] = useState(false),
    [pending, setPending] = useState(false);
  const [clip, setClip] = useState<{ blob: Blob; url: string }>();
  const [error, setError] = useState("");
  const current = useRef<MediaRecorder | null>(null),
    alive = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function stop() {
    if (current.current?.state === "recording") current.current.stop();
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      stop();
      current.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  async function start() {
    setPending(true);
    setError("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!mimeType) throw Error();
      const recorder = (current.current = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 96000,
      }));
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        clearTimeout(timer.current);
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (!alive.current) return;
        setRecording(false);
        const blob = new Blob(parts, { type: mimeType });
        if (blob.size) setClip({ blob, url: URL.createObjectURL(blob) });
        else setError("No recording captured. Try again.");
      };
      recorder.start();
      setRecording(true);
      timer.current = setTimeout(stop, maxMs);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      console.error("Recording failed", e);
      const name = (e as Error).name;
      setError(
        !window.isSecureContext || !navigator.mediaDevices
          ? "Recording needs HTTPS or localhost. Open the site over a secure address."
          : name === "NotAllowedError" || name === "SecurityError"
            ? "Microphone access is blocked. Allow it in the browser address bar or site settings, then try again."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "No microphone was found. Connect one and try again."
              : name === "NotReadableError" || name === "AbortError"
                ? "The microphone is busy or unavailable. Close other apps using it and try again."
                : "This browser cannot record audio. Use a current Chrome or Safari.",
      );
    } finally {
      setPending(false);
    }
  }
  return {
    start,
    stop,
    pending,
    recording,
    clip,
    error,
    clear: () => {
      setClip(undefined);
      setError("");
    },
  };
}
