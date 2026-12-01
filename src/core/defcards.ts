// Gizmo-style "definition" cards: the card shown as one passage with its green words blanked.
// Progressive blanking: box 0 → 1 blank, box 1–2 → up to 2, box ≥ 3 → all (max 3). Blanks rotate.
import type { Card } from '../types';
import { isTermless } from './cardinfo';
import { stripMarkup } from './markup';
import { normalize } from './normalize';
import { fuzzyEq } from './fuzzy';
import { answerVariants, blankAll, blankNumbered, containsPhrase, findSpans } from './highlights';
import { gradeShort } from './grade';
import { truncate } from './questions';
import type { Rng } from './distractors';

export interface Blank {
  n: number; // 1-based number shown as [n]
  answer: string;
  /** when the blank is the card's term, its alts / variants are accepted too */
  alts?: string[];
  /** hidden but not asked in this question (multiple choice / true-false test one blank): drawn as a grey mask */
  mask?: boolean;
}

/** The blanks a question actually asks (masked ones are hidden but not asked). */
export const askedBlanks = (blanks: Blank[]): Blank[] => blanks.filter((b) => !b.mask);

export interface DefPassage {
  label: string | null; // term line (small caps), already blanked; null when the term is itself a highlight
  text: string; // prompt with numbered blanks
  blanks: Blank[];
}

export function blankCount(box: number, available: number): number {
  const want = box <= 0 ? 1 : box <= 2 ? 2 : 3;
  return Math.max(0, Math.min(want, available, 3));
}

/** Pick which highlights to blank: count by box (or every one when `all`), rotating the start each time the card is seen. */
export function chooseBlanks(hl: string[], box: number, seen: number, opts: { all?: boolean } = {}): string[] {
  const n = opts.all ? hl.length : blankCount(box, hl.length);
  if (!n) return [];
  const start = hl.length ? seen % hl.length : 0;
  const out: string[] = [];
  // never pick two green words that overlap ("Aguinaldo" inside "Emilio Aguinaldo")
  const overlaps = (a: string, b: string) => {
    const x = normalize(a);
    const y = normalize(b);
    return ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `);
  };
  for (let k = 0; k < hl.length && out.length < n; k++) {
    const h = hl[(start + k) % hl.length];
    if (!out.some((o) => overlaps(o, h))) out.push(h);
  }
  return out;
}

const same = (a: string, b: string) => normalize(a) === normalize(b);

function blankOf(card: Card, h: string, n: number, only = false): Blank {
  const isTerm = same(h, stripMarkup(card.term).replace(/\([^)]*\)/g, ' ').trim()) || same(h, stripMarkup(card.term));
  // "Also accept" answers belong to the term; on a card with one blank they are for that blank too
  return { n, answer: h, alts: isTerm ? [...(card.alts ?? []), ...answerVariants(card.term)] : only && card.alts?.length ? [...card.alts] : undefined };
}

function termIsHighlight(card: Card, hl: string[]): boolean {
  const t = stripMarkup(card.term);
  const bare = t.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  return hl.some((h) => same(h, t) || same(h, bare));
}

/** Build the passage for a card with the chosen highlights blanked (every occurrence, every variant). */
export function buildPassage(card: Card, hl: string[], chosen: string[], opts: { hideTerm?: boolean } = {}): DefPassage {
  // [1], [2], [3] in reading order (the label first, then the definition), whatever order they were chosen in
  const at = (h: string): number => {
    const inTerm = opts.hideTerm ? undefined : findSpans(stripMarkup(card.term), h)[0];
    if (inTerm) return inTerm[0] - 100000;
    return findSpans(stripMarkup(card.prompt), h)[0]?.[0] ?? 100000;
  };
  const ordered = [...chosen].sort((x, y) => at(x) - at(y));
  const blanks = ordered.map((h, i) => blankOf(card, h, i + 1, chosen.length === 1));
  const answers = blanks.map((b) => ({ answer: b.answer, alts: b.alts }));
  const prompt = stripMarkup(card.prompt);
  const term = stripMarkup(card.term);
  let label: string | null = term;
  if (opts.hideTerm || isTermless(card) || card.kind === 'Q') label = null;
  else if (termIsHighlight(card, hl)) {
    // the term is a green word: only show the label when its blank has nowhere else to go
    const termBlank = blanks.find((b) => b.alts);
    label = termBlank && !containsPhrase(prompt, termBlank.answer) ? blankNumbered(term, answers) : null;
  } else label = blankNumbered(term, answers);
  return { label, text: blankNumbered(prompt, answers), blanks };
}

export interface DefMcQ {
  type: 'dmc';
  passage: DefPassage;
  /** the choices and answer of the first blank */
  options: string[];
  answer: string;
  /** with several missing words: the next blanks, asked one after another */
  more?: { options: string[]; answer: string }[];
}
export interface DefTypeQ {
  type: 'dtype';
  passage: DefPassage;
}
export interface DefFlipQ {
  type: 'dflip';
  passage: DefPassage;
  /** the passage with answers filled in, for the back */
  full: { label: string | null; text: string };
}
export interface DefTfQ {
  type: 'dtf';
  passage: DefPassage;
  candidate: string;
  truth: boolean;
}
export interface DefMatchQ {
  type: 'dmatch';
  pairs: { cardId: string; answer: string; prompt: string; full: string }[];
  order: number[];
}
export type DefQuestion = DefMcQ | DefTypeQ | DefFlipQ | DefTfQ | DefMatchQ;

function shuffle<T>(a: T[], rng: Rng): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

const words = (s: string) => normalize(s).split(' ').filter(Boolean).length;

/** The kind of answer, so the wrong options look like the right one (a year next to years, a name next to names). */
export type AnswerShape = 'year' | 'number' | 'proper' | 'short' | 'phrase';
export function answerShape(s: string): AnswerShape {
  const t = stripMarkup(s).trim();
  if (/^\d{4}s?$/.test(t)) return 'year';
  if (/\d/.test(t)) return 'number';
  const wc = words(t);
  if (wc >= 4) return 'phrase';
  if (/^\p{Lu}/u.test(t) && t.split(/\s+/).every((w) => /^\p{Lu}|^(?:of|the|de|ng|sa|and|ni|y)$/u.test(w))) return 'proper';
  return 'short';
}

/** Distractors: other cards' highlights from the same lesson first, similar length and word count. */
function defDistractors(card: Card, answer: Blank, all: Card[], hlOf: (c: Card) => string[], rng: Rng = Math.random, n = 3, avoid: string[] = []): string[] {
  const bad = new Set([...answerVariants(answer.answer, answer.alts), ...avoid].map(normalize));
  const tooClose = (v: string) => {
    const nv = normalize(v);
    if (!nv || bad.has(nv)) return true;
    for (const b of bad) if (b.includes(nv) || nv.includes(b)) return true;
    return false;
  };
  const target = answer.answer.length;
  const tw = words(answer.answer);
  const shape = answerShape(answer.answer);
  const cost = (v: string) => (answerShape(v) === shape ? 0 : 1000) + Math.abs(words(v) - tw) * 20 + Math.abs(v.length - target);
  const picked: string[] = [];
  const seen = new Set<string>();
  const tiers = [all.filter((c) => c.id !== card.id && c.lesson === card.lesson), all.filter((c) => c.lesson !== card.lesson)];
  for (const tier of tiers) {
    const cands = shuffle(tier.flatMap(hlOf), rng)
      .filter((v) => {
        const nv = normalize(v);
        if (seen.has(nv) || tooClose(v)) return false;
        seen.add(nv);
        return true;
      })
      // same kind of answer first (years with years, names with names), then similar word count and length
      .sort((a, b) => cost(a) - cost(b));
    for (const v of shuffle(cands.slice(0, Math.max(6, n * 2)), rng)) {
      if (picked.length >= n) break;
      if (picked.some((p) => fuzzyEq(normalize(p), normalize(v)))) continue; // no two options that are the same word
      picked.push(v);
    }
    if (picked.length >= n) break;
  }
  return picked;
}

export interface DefOpts {
  /** every green word stays hidden: the blanks that are not asked become grey masks */
  hideAll?: boolean;
  hideTerm?: boolean;
  /** multiple choice asks every blank in turn instead of one */
  multi?: boolean;
}

/** One blank is asked; the others are masked (hideAll) or shown again (old behaviour). */
function oneAsked(card: Card, passage: DefPassage, hlOf: (c: Card) => string[], o: DefOpts): DefPassage {
  const b = passage.blanks[0];
  if (o.hideAll) return { ...passage, blanks: passage.blanks.map((x, i) => (i ? { ...x, mask: true } : x)) };
  return buildPassage(card, hlOf(card), [b.answer], { hideTerm: o.hideTerm });
}

export function buildDefMc(card: Card, passage: DefPassage, all: Card[], hlOf: (c: Card) => string[], rng: Rng = Math.random, o: DefOpts = {}): DefMcQ | null {
  // multiple choice tests one blank
  const b = passage.blanks[0];
  if (!b) return null;
  if (o.multi && passage.blanks.length > 1) {
    // every blank is asked, one after another; a distractor never equals another blank of the same card
    const steps = passage.blanks.map((bl) => {
      const d = defDistractors(card, bl, all, hlOf, rng, 3, passage.blanks.filter((x) => x !== bl).map((x) => x.answer));
      return d.length ? { options: shuffle([bl.answer, ...d], rng), answer: bl.answer } : null;
    });
    if (steps.every(Boolean)) {
      const [first, ...rest] = steps as { options: string[]; answer: string }[];
      return { type: 'dmc', passage: { ...passage, blanks: passage.blanks.map((x) => ({ ...x, mask: undefined })) }, options: first.options, answer: first.answer, more: rest };
    }
  }
  const one = oneAsked(card, passage, hlOf, o);
  const ds = defDistractors(card, b, all, hlOf, rng, 3, passage.blanks.slice(1).map((x) => x.answer));
  if (ds.length < 1) return null;
  return { type: 'dmc', passage: one, options: shuffle([b.answer, ...ds], rng), answer: b.answer };
}

export function buildDefTf(card: Card, passage: DefPassage, all: Card[], hlOf: (c: Card) => string[], rng: Rng = Math.random, o: DefOpts = {}): DefTfQ {
  const b = passage.blanks[0];
  const one = oneAsked(card, passage, hlOf, o);
  if (rng() < 0.5) {
    const d = defDistractors(card, b, all, hlOf, rng, 1, passage.blanks.slice(1).map((x) => x.answer))[0];
    if (d) return { type: 'dtf', passage: one, candidate: d, truth: false };
  }
  return { type: 'dtf', passage: one, candidate: b.answer, truth: true };
}

export function buildDefFlip(card: Card, passage: DefPassage): DefFlipQ {
  return { type: 'dflip', passage, full: { label: termIsHighlightLabel(card, passage), text: stripMarkup(card.prompt) } };
}
function termIsHighlightLabel(card: Card, passage: DefPassage): string | null {
  return passage.label === null ? null : stripMarkup(card.term);
}

export function buildDefType(passage: DefPassage): DefTypeQ {
  return { type: 'dtype', passage };
}

/** Match: up to 5 cards, one blank each. Every prompt blanks ALL pair answers so none leaks another. */
export function buildDefMatch(cards: Card[], hlOf: (c: Card) => string[], rng: Rng = Math.random, o: DefOpts = {}): DefMatchQ | null {
  const seen = new Set<string>();
  const chosen: { card: Card; answer: string; alts?: string[] }[] = [];
  for (const c of cards) {
    const hl = hlOf(c);
    const h = hl[0];
    if (!h || seen.has(normalize(h))) continue;
    seen.add(normalize(h));
    chosen.push({ card: c, answer: h, alts: termIsHighlight(c, [h]) ? [...(c.alts ?? []), ...answerVariants(c.term)] : undefined });
    if (chosen.length === 5) break;
  }
  if (chosen.length < 3) return null;
  const allAnswers = chosen.map((x) => ({ answer: x.answer, alts: x.alts }));
  // hideAll: the other green words of these cards are hidden too
  if (o.hideAll) for (const x of chosen) for (const h of hlOf(x.card)) if (!allAnswers.some((a) => normalize(a.answer) === normalize(h))) allAnswers.push({ answer: h, alts: undefined });
  const pairs = chosen.map((x) => {
    const label = o.hideTerm || isTermless(x.card) || termIsHighlight(x.card, hlOf(x.card)) ? '' : `${stripMarkup(x.card.term)}: `;
    const full = blankAll(label + stripMarkup(x.card.prompt), allAnswers);
    return { cardId: x.card.id, answer: x.answer, prompt: truncate(full), full };
  });
  return { type: 'dmatch', pairs, order: shuffle(pairs.map((_, i) => i), rng) };
}

/** Grade typed blanks one by one (multi-word answers in any order, fuzzy per word). */
export function gradeBlanks(inputs: string[], blanks: Blank[]): boolean[] {
  return blanks.map((b, i) => gradeShort(inputs[i] ?? '', { term: b.answer, alts: b.alts }).correct);
}

/** Hint masks only for blanked words: first letter + underscores. */
export function blankHints(blanks: Blank[]): string[] {
  return blanks.map((b) =>
    b.answer
      .split(/\s+/)
      .map((w) => [...w].map((ch, i) => (i === 0 || !/[\p{L}\p{N}]/u.test(ch) ? ch : '_')).join(''))
      .join(' '),
  );
}

/** Explain before answering: the source passage with the same blanks. */
export function blankPassageText(text: string, blanks: Blank[]): string {
  return blankAll(text, blanks.map((b) => ({ answer: b.answer, alts: b.alts })));
}
