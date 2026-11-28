// Multiple-choice distractors: same lesson + same kind first, similar length, never the answer.
import type { Card } from '../types';
import { accepted } from './grade';
import { fuzzyEq } from './fuzzy';
import { normalize } from './normalize';
import { stripMarkup } from './markup';

export type Field = 'term' | 'prompt';
export type Rng = () => number;

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickDistractors(card: Card, all: Card[], n = 3, rng: Rng = Math.random, field: Field = 'term'): string[] {
  const answer = normalize(stripMarkup(card[field]));
  const bad = new Set<string>([answer]);
  if (field === 'term') accepted(card).forEach((v) => bad.add(normalize(v)));
  const tooClose = (v: string): boolean => {
    if (!v || bad.has(v)) return true;
    for (const b of bad) {
      if (b.includes(v) || v.includes(b)) return true;
      if (fuzzyEq(v, b)) return true;
    }
    return false;
  };
  const tiers = [
    all.filter((c) => c.lesson === card.lesson && c.kind === card.kind),
    all.filter((c) => c.lesson !== card.lesson && c.kind === card.kind),
    all.filter((c) => c.kind !== card.kind),
  ];
  const picked: string[] = [];
  const seen = new Set<string>();
  const targetLen = stripMarkup(card[field]).length;
  for (const tier of tiers) {
    const cands = shuffle(tier.filter((c) => c.id !== card.id), rng)
      .map((c) => stripMarkup(c[field]).trim())
      .filter((v) => {
        const nv = normalize(v);
        if (seen.has(nv) || tooClose(nv)) return false;
        seen.add(nv);
        return true;
      })
      .sort((a, b) => Math.abs(a.length - targetLen) - Math.abs(b.length - targetLen));
    // pick among the closest in length, with a little randomness
    const pool = cands.slice(0, Math.max(n * 2, 4));
    for (const v of shuffle(pool, rng)) {
      if (picked.length >= n) break;
      picked.push(v);
    }
    if (picked.length >= n) break;
  }
  return picked;
}

/** Build the 4 shuffled options (or fewer). Returns [] when no distractor exists. */
export function buildOptions(card: Card, all: Card[], rng: Rng = Math.random, field: Field = 'term'): string[] {
  const ds = pickDistractors(card, all, 3, rng, field);
  if (!ds.length) return [];
  return shuffle([stripMarkup(card[field]).trim(), ...ds], rng);
}
