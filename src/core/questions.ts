// Question builders (text only, R11): multiple choice, typing, flip, true/false, match, ordering, fill-the-blank.
import type { Block, Card, Lesson } from '../types';
import { buildOptions, pickDistractors, type Rng } from './distractors';
import { stripMarkup } from './markup';
import { normalize } from './normalize';
import { headingCount } from './blocks';
import { answerVariants, blankAll } from './highlights';

export type Dir = 'term' | 'definition';

export interface McQ {
  type: 'mc';
  prompt: string;
  options: string[];
  answer: string;
}
export interface TypeQ {
  type: 'type';
  prompt: string;
  answer: string;
  long: boolean; // graded with idea units
}
export interface FlipQ {
  type: 'flip';
  front: string;
  back: string;
}
export interface TfQ {
  type: 'tf';
  prompt: string;
  shown: string;
  truth: boolean;
  answer: string;
}
export interface MatchQ {
  type: 'match';
  pairs: { cardId: string; term: string; prompt: string; full: string }[];
  /** prompts in shuffled order */
  order: number[];
}
export interface OrderQ {
  type: 'order';
  heading: string;
  items: string[]; // correct order
  shuffled: number[];
}
export interface FillQ {
  type: 'fill';
  prompt: string; // definition with ____
  hint: string; // the term
  answer: string;
}
export type Question = McQ | TypeQ | FlipQ | TfQ | MatchQ | OrderQ | FillQ;

function shuffleIdx(n: number, rng: Rng): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Prompt with the answer blanked when the answer itself appears in it. */
export function promptFor(card: Card, dir: Dir): { prompt: string; answer: string } {
  if (dir === 'definition') return { prompt: stripMarkup(card.term), answer: stripMarkup(card.prompt) };
  const term = stripMarkup(card.term);
  // blank EVERY occurrence of the answer and each accepted spelling (no answer may stay visible)
  const prompt = blankAll(stripMarkup(card.prompt), [{ answer: term, alts: card.alts }]);
  return { prompt, answer: term };
}

export function buildMc(card: Card, all: Card[], dir: Dir, rng: Rng = Math.random): McQ | null {
  const { prompt, answer } = promptFor(card, dir);
  const options = buildOptions(card, all, rng, dir === 'definition' ? 'prompt' : 'term');
  if (options.length < 2) return null;
  return { type: 'mc', prompt, options, answer };
}

export const wordCount = (s: string): number => normalize(s).split(' ').filter(Boolean).length;

export function buildType(card: Card, dir: Dir): TypeQ {
  const { prompt, answer } = promptFor(card, dir);
  return { type: 'type', prompt, answer, long: dir === 'definition' && wordCount(answer) > 5 };
}

export function buildFlip(card: Card, dir: Dir): FlipQ {
  const { prompt, answer } = promptFor(card, dir);
  return { type: 'flip', front: prompt, back: answer };
}

/** True/false: the shown term is the right one or a distractor, 50/50. */
export function buildTf(card: Card, all: Card[], rng: Rng = Math.random): TfQ {
  const { prompt, answer } = promptFor(card, 'term');
  const wantTrue = rng() < 0.5;
  if (!wantTrue) {
    const d = pickDistractors(card, all, 1, rng)[0];
    if (d) return { type: 'tf', prompt, shown: d, truth: false, answer };
  }
  return { type: 'tf', prompt, shown: answer, truth: true, answer };
}

export function truncate(s: string, n = 90): string {
  const t = s.trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut).trimEnd() + '…';
}

/** Match the pairs: 4–5 cards with distinct terms. */
export function buildMatch(cards: Card[], rng: Rng = Math.random): MatchQ | null {
  const seen = new Set<string>();
  const pick = cards.filter((c) => {
    const k = normalize(c.term);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (pick.length < 4) return null;
  const n = pick.length >= 5 ? 5 : 4;
  const chosen = pick.slice(0, n);
  const answers = chosen.map((c) => ({ answer: stripMarkup(c.term), alts: c.alts }));
  const pairs = chosen.map((c) => {
    // blank every pair's answer in every prompt, so one prompt can't give away another card
    const full = blankAll(stripMarkup(c.prompt), answers);
    return { cardId: c.id, term: stripMarkup(c.term), prompt: truncate(full), full };
  });
  return { type: 'match', pairs, order: shuffleIdx(n, rng) };
}

export interface OrderSource {
  lessonId: string;
  heading: string;
  items: string[];
}

const NUMBERED = /^\s*(\d+|[a-z])[.)]\s+/i;

/** Ordering questions come from counted lists ("(4)") and numbered steps, 3–7 items of ≤ 120 chars. */
export function orderingSources(lessons: Lesson[]): OrderSource[] {
  const out: OrderSource[] = [];
  for (const l of lessons) {
    const scan = (blocks: Block[]) => {
      blocks.forEach((b, i) => {
        if (b.type === 'side') scan(b.text ?? []);
        if (b.type === 'row') (b.cols ?? []).forEach(scan);
        if (b.type !== 'list') return;
        const prev = blocks[i - 1];
        const items = (b.items ?? []).filter((it) => it.level === 0).map((it) => stripMarkup(it.text).trim());
        const counted = prev?.type === 'h2' && headingCount(prev.text) !== null;
        const numbered = items.length > 0 && items.every((t) => NUMBERED.test(t));
        if (!counted && !numbered) return;
        if (items.length < 3 || items.length > 7 || items.some((t) => t.length > 120 || !t)) return;
        out.push({ lessonId: l.id, heading: prev?.type === 'h2' ? prev.text : l.title, items: items.map((t) => t.replace(NUMBERED, '')) });
      });
    };
    scan(l.blocks);
  }
  return out;
}

export function buildOrder(src: OrderSource, rng: Rng = Math.random): OrderQ {
  let shuffled = shuffleIdx(src.items.length, rng);
  if (shuffled.every((v, i) => v === i)) shuffled = [...shuffled.slice(1), shuffled[0]];
  return { type: 'order', heading: src.heading, items: src.items, shuffled };
}

export function checkOrder(q: OrderQ, picked: number[]): boolean {
  return picked.length === q.items.length && picked.every((v, i) => v === i);
}

/** Fill the blank in the definition (progressive testing, box ≥ 2). */
export function buildFill(card: Card, word: string): FillQ | null {
  const text = stripMarkup(card.prompt);
  const hint = stripMarkup(card.term);
  // the term is shown as the hint, so the blanked word must not be part of it
  if (blankAll(hint, [word]) !== hint) return null;
  const prompt = blankAll(text, [word]);
  if (prompt === text) return null;
  // the answer is a real spelling of the word (not "(KKK)" with its brackets)
  return { type: 'fill', prompt, hint, answer: answerVariants(word).find((v) => !/[()]/.test(v)) ?? word };
}

/** Hint mask: first letter of each word and its length, e.g. "T_______ C_________". */
export function hintMask(answer: string): string {
  return answer
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const chars = [...w];
      // the first LETTER or digit is shown (not an opening bracket)
      const first = chars.findIndex((ch) => /[\p{L}\p{N}]/u.test(ch));
      return chars.map((ch, i) => (i === first || !/[\p{L}\p{N}]/u.test(ch) ? ch : '_')).join('');
    })
    .join(' ');
}
