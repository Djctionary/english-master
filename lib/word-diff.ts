export type Op = {
  type: "match" | "missing" | "extra" | "substitute";
  ref?: string;
  hyp?: string;
};
function tokens(s: string) {
  return s
    .split(/\s+/)
    .map((raw) => ({
      raw,
      key: raw
        .toLowerCase()
        .replaceAll("’", "'")
        .replace(/[^\p{L}\p{N}']/gu, ""),
    }))
    .filter((t) => t.key);
}
export function wordDiff(reference: string, answer: string) {
  const a = tokens(reference),
    b = tokens(answer);
  const ops: Op[] = [];
  const lengths = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i][j] =
        a[i].key === b[j].key
          ? 1 + lengths[i + 1][j + 1]
          : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    const left = i,
      right = j;
    // Pair unmatched words between successive LCS anchors as substitutions.
    while (i < a.length && j < b.length && a[i].key !== b[j].key) {
      if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
      else j++;
    }
    if (i === a.length || j === b.length) {
      i = a.length;
      j = b.length;
    }
    for (let k = 0; k < Math.max(i - left, j - right); k++) {
      const ref = left + k < i ? a[left + k].raw : undefined,
        hyp = right + k < j ? b[right + k].raw : undefined;
      ops.push({
        type: ref && hyp ? "substitute" : ref ? "missing" : "extra",
        ref,
        hyp,
      });
    }
    if (i < a.length)
      ops.push({ type: "match", ref: a[i++].raw, hyp: b[j++].raw });
  }
  return { ops, accuracy: lengths[0][0] / (a.length || 1) };
}
