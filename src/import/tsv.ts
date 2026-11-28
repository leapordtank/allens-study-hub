// Quizlet export (term<TAB>definition) and simple 2-column CSV.
import type { Card } from '../types';
import { cardId } from '../core/ids';

export interface RawCard {
  term: string;
  prompt: string;
  kind: 'D' | 'Q';
}

function mk(term: string, def: string): RawCard | null {
  const t = term.trim();
  const p = def.trim();
  if (!t || !p) return null;
  return { term: t, prompt: p, kind: p.endsWith('?') ? 'Q' : 'D' };
}

export function parseTsv(text: string): RawCard[] {
  const out: RawCard[] = [];
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const i = line.indexOf('\t');
    if (i < 0) continue;
    const c = mk(line.slice(0, i), line.slice(i + 1).replace(/\t/g, ' '));
    if (c) out.push(c);
  }
  return out;
}

/** RFC-4180-ish CSV: quoted fields, doubled quotes, newlines inside quotes. Uses the first two columns. */
export function parseCsv(text: string): RawCard[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') (f += '"'), i++;
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') row.push(f), (f = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += c;
  }
  if (f || row.length) row.push(f), rows.push(row);
  return rows.filter((r) => r.length >= 2).map((r) => mk(r[0], r[1])).filter((x): x is RawCard => !!x);
}

export function toCards(raw: RawCard[], lessonFor: (i: number) => string): Card[] {
  return raw.map((r, i) => ({ id: cardId(r.kind, r.term, r.prompt), lesson: lessonFor(i), kind: r.kind, term: r.term, prompt: r.prompt }));
}
