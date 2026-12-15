export const categories = [
  "grammar",
  "word_choice",
  "phrasing",
  "structure",
] as const;
export type SpeakingFeedback = {
  coreErrors: {
    youSaid: string;
    better: string;
    why: string;
    category: (typeof categories)[number];
  }[];
  improvedAnswer: string;
  note: string;
};
export type Drill = {
  id: string;
  themeId: string;
  createdAt: string;
  status: "active" | "completed";
};
export type Attempt = {
  id: string;
  questionIndex: number;
  questionText: string;
  transcript: string;
  durationMs: number;
  wordCount: number;
  feedback: SpeakingFeedback | null;
  createdAt: string;
};
export type Detail = { drill: Drill; questions: string[]; attempts: Attempt[] };
export type HistoryItem = Drill & { attemptCount: number };
export function wordCount(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
export function wordsPerMinute(a: Pick<Attempt, "wordCount" | "durationMs">) {
  return Math.round((60000 * a.wordCount) / a.durationMs);
}
