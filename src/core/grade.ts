// Grading typed answers: forgiving short-answer check and idea-unit check for long answers.
import type { Card } from '../types';
import { damerau, fuzzyEq } from './fuzzy';
import { dropLeading, normalize, tokens } from './normalize';
import { stripMarkup } from './markup';
import { gradeIdeaUnits, type IdeaUnitResult } from './ideaUnits';

/** All accepted spellings of a card's answer (raw strings, not yet normalized). */
export function accepted(card: Pick<Card, 'term' | 'alts'>): string[] {
  const term = stripMarkup(card.term).trim();
  const out = new Set<string>();
  const add = (s: string) => {
    const t = s.replace(/\s+/g, ' ').trim();
    if (t) out.add(t);
  };
  add(term);
  const noParen = term.replace(/\([^)]*\)/g, ' ');
  add(noParen);
  for (const m of term.matchAll(/\(([^)]*)\)/g)) {
    const inside = m[1].trim();
    if (/^[A-Z]{2,6}$/.test(inside) || /^\d{4}$/.test(inside)) add(inside);
  }
  for (const base of [term, noParen]) {
    for (const sep of [' / ', ' o ']) {
      if (base.includes(sep)) base.split(sep).forEach(add);
    }
  }
  for (const a of card.alts ?? []) add(stripMarkup(a));
  return [...out];
}

export interface ShortResult {
  correct: boolean;
  close: boolean;
  expected: string;
}

/** Same number of words, each fuzzy-equal to a different expected word (any order). */
function tokEq(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  if (a.every((w, i) => fuzzyEq(w, b[i]))) return true;
  const left = [...b];
  for (const w of a) {
    const k = left.findIndex((x) => fuzzyEq(w, x));
    if (k < 0) return false;
    left.splice(k, 1);
  }
  return true;
}

export function gradeShort(answer: string, card: Pick<Card, 'term' | 'alts'>): ShortResult {
  const expected = stripMarkup(card.term);
  const ans = dropLeading(tokens(answer));
  if (!ans.length) return { correct: false, close: false, expected };
  let best = Infinity;
  for (const v of accepted(card)) {
    const exp = dropLeading(tokens(v));
    if (!exp.length) continue;
    if (tokEq(ans, exp) || ans.join('') === exp.join('')) return { correct: true, close: false, expected };
    const a = ans.join(' ');
    const e = exp.join(' ');
    best = Math.min(best, damerau(a, e) / Math.max(e.length, 1));
  }
  return { correct: false, close: best <= 0.3, expected };
}

export interface LongResult extends IdeaUnitResult {
  expected: string;
}

export function gradeLong(answer: string, expectedText: string): LongResult {
  const expected = stripMarkup(expectedText);
  return { ...gradeIdeaUnits(answer, expected), expected };
}

/** Short prompts (≤ 5 words) are graded like terms even in "Answer with: Definition" mode. */
export function isShortText(s: string): boolean {
  return tokens(stripMarkup(s)).length <= 5;
}

export function sameText(a: string, b: string): boolean {
  return normalize(stripMarkup(a)) === normalize(stripMarkup(b));
}
