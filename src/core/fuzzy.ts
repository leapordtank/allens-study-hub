// Damerau–Levenshtein (optimal string alignment) and forgiving word equality.

export function damerau(a: string, b: string): number {
  if (a === b) return 0;
  const n = a.length;
  const m = b.length;
  if (!n) return m;
  if (!m) return n;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2][j - 2] + 1);
      d[i][j] = v;
    }
  }
  return d[n][m];
}

/** Allowed typo distance for a word of this length. */
export function allowance(len: number): number {
  if (len <= 3) return 0;
  if (len <= 7) return 1;
  return 2;
}

const HAS_DIGIT = /\d/;

export function fuzzyEq(a: string, b: string): boolean {
  if (a === b) return true;
  if (HAS_DIGIT.test(a) || HAS_DIGIT.test(b)) return false; // numbers must match exactly
  const len = Math.max(a.length, b.length);
  if (Math.abs(a.length - b.length) > allowance(len)) return false;
  return damerau(a, b) <= allowance(len);
}

function commonPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
function commonSuffix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

/** Looser match for free recall: fuzzy, or sharing a long prefix/suffix (rough Filipino affix handling). */
export function looseEq(a: string, b: string): boolean {
  if (fuzzyEq(a, b)) return true;
  const short = Math.min(a.length, b.length);
  if (short < 5 || HAS_DIGIT.test(a) || HAS_DIGIT.test(b)) return false;
  const need = Math.max(5, Math.ceil(short * 0.6));
  return commonPrefix(a, b) >= need || commonSuffix(a, b) >= need;
}
