// Text normalization used by every grader and by search.

/** NFKD + strip accents, lowercase, straight quotes, drop markup, dashes and slashes to spaces,
 *  drop other punctuation (keeping apostrophes inside words), collapse whitespace. */
export function normalize(s: string): string {
  let t = (s ?? '').normalize('NFKD').replace(/\p{M}/gu, '');
  t = t.toLowerCase();
  t = t.replace(/[‘’‚‛′ʼ`]/g, "'").replace(/[“”„‟″]/g, '"');
  t = t.replace(/[*_]/g, '');
  t = t.replace(/[‐-―\-\/]/g, ' ');
  // apostrophes are kept only between two letters/digits
  t = t.replace(/'/g, (_m, offset: number, str: string) => {
    const prev = str[offset - 1] ?? '';
    const next = str[offset + 1] ?? '';
    return /[\p{L}\p{N}]/u.test(prev) && /[\p{L}\p{N}]/u.test(next) ? "'" : ' ';
  });
  // periods inside abbreviations vanish (e.g. "U.S." -> "us"); everything else becomes a space
  t = t.replace(/(\p{L})\.(?=\p{L})/gu, '$1');
  // a decimal point stays ("7.0" is not "7 0" or "70"); every other mark becomes a space
  t = t.replace(/(\p{N})\.(?=\p{N})/gu, '$1\u0000');
  t = t.replace(/[^\p{L}\p{N}'\s\u0000]/gu, ' ').replace(/\u0000/g, '.');
  return t.replace(/\s+/g, ' ').trim();
}

export function tokens(s: string): string[] {
  const n = normalize(s);
  return n ? n.split(' ') : [];
}

const LEADING = [['ang', 'mga'], ['ang'], ['sina'], ['si'], ['mga'], ['the'], ['a'], ['an']];

/** Drop a leading article / marker (Filipino and English). */
export function dropLeading(toks: string[]): string[] {
  for (const lead of LEADING) {
    if (toks.length > lead.length && lead.every((w, i) => toks[i] === w)) return toks.slice(lead.length);
  }
  return toks;
}
