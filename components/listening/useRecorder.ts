import { useEffect, useRef, useState } from "react";
export function microphoneError(cause: unknown) {
  switch ((cause as { name?: string })?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone blocked. Allow microphone access in site settings and in your device’s privacy settings for this browser, then retry.";
    case "NotFoundError":
      return "No microphone found. Connect a microphone and try again.";
    case "NotReadableError":
    case "AbortError":
      return "Cannot open the microphone. Close other recording apps and check your input device.";
    case "NotSupportedError":
      return "This browser cannot record a supported audio format. Update Chrome or Safari.";
    default:
      return "Recording failed. Check your microphone and retry.";
  }
}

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
    if (pending || recording) return;
    if (!window.isSecureContext)
      return setError("Open this page over HTTPS or localhost to record.");
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    )
      return setError(
        "Recording is unavailable in this browser. Open this page directly in Chrome or Safari.",
      );
    setPending(true);
    setError("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      let recorder: MediaRecorder | undefined;
      for (const mimeType of [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "",
      ]) {
        if (
          mimeType &&
          MediaRecorder.isTypeSupported &&
          !MediaRecorder.isTypeSupported(mimeType)
        )
          continue;
        try {
          const candidate = new MediaRecorder(stream, {
            ...(mimeType ? { mimeType } : {}),
            audioBitsPerSecond: 96000,
          });
          candidate.start();
          recorder = candidate;
          break;
        } catch (e) {
          if ((e as Error).name !== "NotSupportedError") throw e;
        }
      }
      if (!recorder)
        throw new DOMException("Recording unavailable", "NotSupportedError");
      current.current = recorder;
      let failed = false;
      recorder.onerror = () => {
        failed = true;
        clearTimeout(timer.current);
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (alive.current) {
          setRecording(false);
          setError("Recording interrupted. Check your input device and retry.");
        }
      };
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        clearTimeout(timer.current);
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (!alive.current || failed) return;
        setRecording(false);
        const mimeType = parts[0]?.type || recorder.mimeType;
        if (!/^(audio|video)\/(webm|mp4)/i.test(mimeType))
          return setError(microphoneError({ name: "NotSupportedError" }));
        const blob = new Blob(parts, {
          type: mimeType.replace(/^video\//, "audio/"),
        });
        if (blob.size) setClip({ blob, url: URL.createObjectURL(blob) });
        else setError("No recording captured. Try again.");
      };

      setRecording(true);
      timer.current = setTimeout(stop, maxMs);
    } catch (cause) {
      stream?.getTracks().forEach((t) => t.stop());
      if (alive.current) setError(microphoneError(cause));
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
