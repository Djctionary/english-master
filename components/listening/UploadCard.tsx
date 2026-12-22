import { useRef, useState } from "react";
import { formats, MB, audioMime, type Practice } from "@/lib/listening";
import { api, card } from "./shared";
import styles from "./UploadCard.module.css";

export default function UploadCard({ open }: { open: (p: Practice) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function select(files: FileList | null) {
    if (!files?.length || busy) return;
    const clip = files[0];
    setFile(undefined);
    if (files.length !== 1) return setError("Choose one clip at a time.");
    if (!audioMime(clip.name) || !clip.size)
      return setError("Choose a non-empty audio file in a supported format.");
    if (clip.size > 4 * MB) return setError("Choose a clip up to 4 MB.");
    setFile(clip);
    setError("");
  }

  return (
    <form
      className="card"
      style={card}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file || busy) return;
        const form = new FormData(e.currentTarget);
        form.set("file", file);
        setBusy(true);
        setError("");
        try {
          const result = await api<Omit<Practice, "attemptCounts">>(
            "sessions",
            "POST",
            form,
          );
          open({ ...result, attemptCounts: { dictation: 0, repeat: 0 } });
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <h2>Practice with a clip</h2>
        <p className={styles.hint}>
          Listen, replay and repeat at your own pace. Uploads use speech
          recognition and may use AI to split the transcript.
        </p>
      </div>
      <input
        ref={picker}
        hidden
        type="file"
        disabled={busy}
        accept={Object.keys(formats)
          .map((x) => "." + x)
          .join(",")}
        onChange={(e) => {
          select(e.currentTarget.files);
          e.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className={styles.drop}
        data-dragging={dragging}
        data-selected={!!file}
        aria-label={file ? "Change file" : "Browse"}
        aria-describedby="audio-details"
        aria-disabled={busy}
        onClick={() => {
          if (!busy) picker.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          const canDrop = !busy && e.dataTransfer.types.includes("Files");
          e.dataTransfer.dropEffect = canDrop ? "copy" : "none";
          setDragging(canDrop);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          select(e.dataTransfer.files);
        }}
      >
        <svg
          aria-hidden="true"
          width="64"
          height="36"
          viewBox="0 0 64 36"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
        >
          <path d="M4 16v4 M11 12v12 M18 7v22 M25 13v10 M32 3v30 M39 9v18 M46 14v8 M53 10v16 M60 16v4" />
        </svg>
        <span id="audio-details" aria-live="polite" className={styles.details}>
          <strong>
            {dragging
              ? "Drop to select"
              : (file?.name ?? "Drag your audio here")}
          </strong>
          <span>
            {file
              ? (file.size / MB).toFixed(2) + " MB"
              : "MP3, M4A, AAC, WAV, OGG, Opus, WebM, FLAC · 4 MB max"}
          </span>
        </span>
        <span className="btn-secondary">{file ? "Change file" : "Browse"}</span>
      </button>
      {error && (
        <p role="alert" className="pg-alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <input
          className="input-base"
          disabled={busy}
          name="title"
          aria-label="Clip title"
          placeholder="Title (optional)"
          maxLength={200}
        />
        <button className="btn-primary" disabled={busy || !file}>
          {busy ? "Transcribing…" : "Start practice"}
        </button>
      </div>
    </form>
  );
}
