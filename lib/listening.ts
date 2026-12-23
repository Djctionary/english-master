import type { Piece } from "./segment";
export const formats: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  flac: "audio/flac",
};
export const MB = 1024 * 1024;
export function audioMime(name: string) {
  const ext = name.toLowerCase().split(".").pop()!;
  return name.includes(".") && Object.hasOwn(formats, ext)
    ? formats[ext]
    : undefined;
}
export type Summary = {
  id: string;
  title: string;
  status: "active" | "completed";
  createdAt: string;
  segmentCount: number;
  passedCount: number;
};
export type Session = Omit<Summary, "segmentCount" | "passedCount"> & {
  currentIndex: number;
  durationMs: number;
};
export type Segment = Piece & {
  id: string;
  idx: number;
  /** Recognized text of the latest perfect repeat, when there is one. */
  passedText?: string;
  /** Perfect repeat, or moved past with Next. */
  passed?: boolean;
};
export type Practice = {
  session: Session;
  segments: Segment[];
  attemptCounts: { repeat: number };
};
