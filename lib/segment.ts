export type Word = {
  text: string;
  start: number;
  end: number;
  speaker?: string;
};
export type Piece = {
  text: string;
  startMs: number;
  endMs: number;
  words?: Word[];
};

// Only accept ordered, inclusive ends covering the complete input.
export function validEnds(value: unknown, length: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.at(-1) === length - 1 &&
    value.every(
      (n, i) => Number.isSafeInteger(n) && n >= 0 && (!i || n > value[i - 1]),
    )
  );
}

export function segment(words: Word[], proposed?: unknown) {
  const ends = validEnds(proposed, words.length)
    ? new Set(proposed)
    : undefined;
  const pieces: Piece[] = [];
  let first = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i],
      next = words[i + 1],
      start = words[first].start;
    const token = w.text.replace(/["'”’)]+$/, "");
    const punctuation =
      /[.!?]$/.test(token) &&
      !/^(mr|mrs|ms|dr|prof|e\.g|i\.e|vs|etc)\.$/i.test(token);
    const gap = next ? next.start - w.end : 0;
    const long = w.end - start > 15 || i - first + 1 > 30;
    const boundary = ends ? ends.has(i) : punctuation || gap > 0.6;
    if (
      next &&
      next.speaker === w.speaker &&
      !boundary &&
      gap < 1.2 &&
      !(long && (token.endsWith(",") || gap > 0.6)) &&
      i - first < 39 &&
      next.end - start <= 22
    )
      continue;
    const slice = words.slice(first, i + 1);
    pieces.push({
      text: slice.map((x) => x.text).join(" "),
      words: slice,
      startMs: Math.round(start * 1000),
      endMs: Math.round(w.end * 1000),
    });
    first = i + 1;
  }
  return pieces;
}
