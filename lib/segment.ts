export type Word = { text: string; start: number; end: number };
export type Piece = { text: string; startMs: number; endMs: number };
export function segment(words: Word[]) {
  const pieces: Piece[] = [];
  let first = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i],
      next = words[i + 1],
      start = words[first].start;
    const token = w.text.replace(/["'”’)]+$/, "");
    const ends =
      /[.!?]$/.test(token) &&
      !/^(mr|mrs|ms|dr|prof|e\.g|i\.e|vs|etc)\.$/i.test(token);
    const long = w.end - start > 15 || i - first + 1 > 30;
    if (
      next &&
      !ends &&
      !(long && (token.endsWith(",") || next.start - w.end > 0.600001))
    )
      continue;
    const text = words
      .slice(first, i + 1)
      .map((x) => x.text)
      .join(" ");
    const prev = pieces.at(-1),
      endMs = Math.round(w.end * 1000);
    if (prev && (w.end - start < 1 || i - first + 1 < 3)) {
      prev.text += " " + text;
      prev.endMs = endMs;
    } else pieces.push({ text, startMs: Math.round(start * 1000), endMs });
    first = i + 1;
  }
  return pieces;
}
