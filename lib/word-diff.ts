export type Op = {
  type: "match" | "minor" | "missing" | "extra" | "substitute";
  ref?: string;
  hyp?: string;
};
// A contraction and its expansion count as the same words.
const contractions: Record<string, string[]> = {
  "i'm": ["i", "am"],
  "you're": ["you", "are"],
  "we're": ["we", "are"],
  "they're": ["they", "are"],
  "it's": ["it", "is"],
  "he's": ["he", "is"],
  "she's": ["she", "is"],
  "that's": ["that", "is"],
  "there's": ["there", "is"],
  "here's": ["here", "is"],
  "what's": ["what", "is"],
  "who's": ["who", "is"],
  "where's": ["where", "is"],
  "let's": ["let", "us"],
  "i've": ["i", "have"],
  "you've": ["you", "have"],
  "we've": ["we", "have"],
  "they've": ["they", "have"],
  "i'll": ["i", "will"],
  "you'll": ["you", "will"],
  "he'll": ["he", "will"],
  "she'll": ["she", "will"],
  "it'll": ["it", "will"],
  "we'll": ["we", "will"],
  "they'll": ["they", "will"],
  "i'd": ["i", "would"],
  "you'd": ["you", "would"],
  "he'd": ["he", "would"],
  "she'd": ["she", "would"],
  "we'd": ["we", "would"],
  "they'd": ["they", "would"],
  "isn't": ["is", "not"],
  "aren't": ["are", "not"],
  "wasn't": ["was", "not"],
  "weren't": ["were", "not"],
  "don't": ["do", "not"],
  "doesn't": ["does", "not"],
  "didn't": ["did", "not"],
  "haven't": ["have", "not"],
  "hasn't": ["has", "not"],
  "hadn't": ["had", "not"],
  "won't": ["will", "not"],
  "wouldn't": ["would", "not"],
  "can't": ["can", "not"],
  cannot: ["can", "not"],
  "couldn't": ["could", "not"],
  "shouldn't": ["should", "not"],
  "mustn't": ["must", "not"],
};
function tokens(s: string) {
  return s
    .split(/\s+/)
    .map((raw) => ({
      raw,
      key: raw
        .toLowerCase()
        .replaceAll("’", "'")
        .replace(/[^\p{L}\p{N}']/gu, "")
        .replace(/^'+|'+$/g, ""),
    }))
    .filter((t) => t.key);
}
type Token = ReturnType<typeof tokens>[number];
function expand(list: Token[]) {
  return list.flatMap((t, tok) =>
    (contractions[t.key] ?? [t.key]).map((key) => ({ key, tok })),
  );
}
export function wordDiff(reference: string, answer: string) {
  const refTokens = tokens(reference),
    hypTokens = tokens(answer);
  const a = expand(refTokens),
    b = expand(hypTokens);
  const pairs: { r?: number; h?: number; same: boolean }[] = [];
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
    for (let k = 0; k < Math.max(i - left, j - right); k++)
      pairs.push({
        r: left + k < i ? left + k : undefined,
        h: right + k < j ? right + k : undefined,
        same: false,
      });
    if (i < a.length) pairs.push({ r: i++, h: j++, same: true });
  }
  // Join pieces of one contraction back into a single displayed word.
  const groups: (typeof pairs)[] = [];
  for (const pair of pairs) {
    const last = groups.at(-1)?.at(-1);
    const continues =
      last &&
      ((pair.r !== undefined &&
        last.r !== undefined &&
        a[pair.r].tok === a[last.r].tok) ||
        (pair.h !== undefined &&
          last.h !== undefined &&
          b[pair.h].tok === b[last.h].tok));
    if (continues) groups.at(-1)!.push(pair);
    else groups.push([pair]);
  }
  const unique = (list: (number | undefined)[], side: typeof a) => [
    ...new Set(list.flatMap((x) => (x === undefined ? [] : [side[x].tok]))),
  ];
  let matched = 0;
  const ops = groups.map((group): Op => {
    const refs = unique(
        group.map((p) => p.r),
        a,
      ),
      hyps = unique(
        group.map((p) => p.h),
        b,
      );
    const ref = refs.length
        ? refs.map((t) => refTokens[t].raw).join(" ")
        : undefined,
      hyp = hyps.length
        ? hyps.map((t) => hypTokens[t].raw).join(" ")
        : undefined;
    if (!ref || !hyp) return { type: ref ? "missing" : "extra", ref, hyp };
    if (!group.every((p) => p.same)) return { type: "substitute", ref, hyp };
    matched += refs.length;
    const key = (list: Token[], ids: number[]) =>
      ids.map((t) => list[t].key).join(" ");
    return {
      type: key(refTokens, refs) === key(hypTokens, hyps) ? "match" : "minor",
      ref,
      hyp,
    };
  });
  return {
    ops,
    accuracy: matched / (refTokens.length || 1),
    // Contractions count as correct. Anything missing, extra or replaced does not.
    perfect:
      refTokens.length > 0 &&
      ops.every((o) => o.type === "match" || o.type === "minor"),
  };
}
