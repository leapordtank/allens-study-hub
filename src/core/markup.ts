// Inline markup: **bold**  __underline__  *italic*  (nestable). Unpaired markers stay literal.

export interface Seg {
  text: string;
  b: boolean;
  u: boolean;
  i: boolean;
}

type Tok = { kind: 'text'; text: string } | { kind: 'mark'; m: '**' | '__' | '*'; pair: boolean };

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let buf = '';
  for (let k = 0; k < s.length; ) {
    const two = s.slice(k, k + 2);
    if (two === '**' || two === '__') {
      if (buf) out.push({ kind: 'text', text: buf }), (buf = '');
      out.push({ kind: 'mark', m: two, pair: false });
      k += 2;
    } else if (s[k] === '*') {
      if (buf) out.push({ kind: 'text', text: buf }), (buf = '');
      out.push({ kind: 'mark', m: '*', pair: false });
      k += 1;
    } else {
      buf += s[k];
      k += 1;
    }
  }
  if (buf) out.push({ kind: 'text', text: buf });
  return out;
}

export function parseMarkup(s: string): Seg[] {
  const toks = tokenize(s ?? '');
  // pair markers with a stack per kind; a lone "* " (note prefix / bullet) never opens italics
  const open: Record<string, number[]> = { '**': [], __: [], '*': [] };
  toks.forEach((t, idx) => {
    if (t.kind !== 'mark') return;
    const st = open[t.m];
    if (st.length) {
      const o = st.pop()!;
      (toks[o] as { pair: boolean }).pair = true;
      t.pair = true;
    } else {
      const next = toks[idx + 1];
      const opensSpace = next?.kind === 'text' && /^\s/.test(next.text);
      if (!opensSpace) st.push(idx);
    }
  });
  const segs: Seg[] = [];
  const state = { b: false, u: false, i: false };
  for (const t of toks) {
    if (t.kind === 'mark' && t.pair) {
      if (t.m === '**') state.b = !state.b;
      else if (t.m === '__') state.u = !state.u;
      else state.i = !state.i;
      continue;
    }
    const text = t.kind === 'text' ? t.text : t.m;
    const last = segs[segs.length - 1];
    if (last && last.b === state.b && last.u === state.u && last.i === state.i) last.text += text;
    else segs.push({ text, ...state });
  }
  return segs;
}

export function stripMarkup(s: string): string {
  return parseMarkup(s)
    .map((x) => x.text)
    .join('');
}
