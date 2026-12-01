// The Learn round engine ("Memorise"-style), pure and unit-tested.
// R2/R3: new cards need 2 correct recalls with at least one typed; review cards need 1;
// recognition (multiple choice, true/false, match) never gives the final mastering recall,
// except in "Multiple choice only" mode where the box is capped at 2 until typed once.
import type { Card, CardState } from '../types';
import { isDue, scheduleAfterSession, type FsrsOpts } from './scheduler';
import type { QType } from './rewards';
import { wordCount } from './questions';
import { daysBetween } from './dates';

export type AnswerStyle = 'mixed' | 'mc' | 'type' | 'flash';
export type AnswerWith = 'term' | 'definition' | 'both';
export type Rng = () => number;
export type Dir = 'term' | 'definition';

export interface RoundCard {
  cardId: string;
  isNew: boolean;
  box: number;
  need: number;
  firstTry: 'correct' | 'wrong' | null;
  tries: number;
  misses: number;
  done: boolean;
  forgotten: boolean;
  typedOk: boolean;
  typedTried: boolean;
  dir: Dir;
  types: QType[];
  msTotal: number;
}

export interface RoundOptions {
  style: AnswerStyle;
  answerWith: AnswerWith;
  lightning: boolean;
  termOnly?: Set<string>; // Q cards
}

export interface Round {
  cards: Record<string, RoundCard>;
  queue: string[];
  poolSize: number;
  doneCount: number;
  opts: RoundOptions;
  qIndex: number;
  matchUsed: boolean;
  orderUsed: boolean;
  startedAt: number;
}

export function startRound(cardIds: string[], states: Record<string, CardState | undefined>, opts: RoundOptions, now = Date.now()): Round {
  const cards: Record<string, RoundCard> = {};
  cardIds.forEach((id, i) => {
    const st = states[id];
    const box = st?.box ?? 0;
    const termOnly = opts.termOnly?.has(id) ?? false;
    let dir: Dir = 'term';
    if (!termOnly && opts.answerWith === 'definition') dir = 'definition';
    if (!termOnly && opts.answerWith === 'both') dir = i % 2 ? 'definition' : 'term';
    cards[id] = {
      cardId: id,
      isNew: box === 0,
      box,
      need: box === 0 ? 2 : 1,
      firstTry: null,
      tries: 0,
      misses: 0,
      done: false,
      forgotten: !!st?.forgottenAt,
      typedOk: false,
      typedTried: false,
      dir,
      types: [],
      msTotal: 0,
    };
  });
  return { cards, queue: [...cardIds], poolSize: cardIds.length, doneCount: 0, opts, qIndex: 0, matchUsed: false, orderUsed: false, startedAt: now };
}

export function current(r: Round): RoundCard | null {
  const id = r.queue[0];
  return id ? r.cards[id] : null;
}

export function isFinished(r: Round): boolean {
  return r.doneCount >= r.poolSize;
}

export function setStyle(r: Round, style: AnswerStyle): Round {
  return { ...r, opts: { ...r.opts, style } };
}

const RECOGNITION: QType[] = ['mc', 'tf', 'match'];
const isRecognition = (t: QType): boolean => RECOGNITION.includes(t);

/** Question type for this card, from the answer style and the card's stage. */
export function pickType(r: Round, rc: RoundCard, answer: string, rng: Rng = Math.random): QType {
  const style = r.opts.style;
  const tooLongToType = rc.dir === 'term' && wordCount(answer) > 8;
  if (style === 'flash') return 'flip';
  if (style === 'mc') return 'mc';
  if (style === 'type') return tooLongToType ? 'mc' : 'type';
  // mixed
  const needsTyping = rc.isNew ? rc.types.some((t) => isRecognition(t)) || rc.typedTried : true;
  if (rc.isNew && !needsTyping) return rng() < 0.7 ? 'mc' : 'tf';
  if (tooLongToType) return 'mc';
  if (rc.isNew) return 'type';
  if (rc.box >= 3) return 'type';
  // learning (box 1–2): typing ⅔, recognition ⅓ (match at most once per round)
  const x = rng();
  if (x < 2 / 3) return 'type';
  if (!r.matchUsed && x > 0.9) return 'match';
  return 'mc';
}

/** About 1 in 8 questions is a Lightning round, never the first question or a new card,
 *  never flip/match/order, and never typing with answers longer than 3 words. */
export function isLightning(r: Round, rc: RoundCard, qtype: QType, answer: string, rng: Rng = Math.random): boolean {
  if (!r.opts.lightning || r.qIndex === 0 || rc.isNew) return false;
  if (qtype === 'flip' || qtype === 'match' || qtype === 'order') return false;
  if ((qtype === 'type' || qtype === 'fill') && wordCount(answer) > 3) return false;
  return rng() < 1 / 8;
}

function randIn(lo: number, hi: number, rng: Rng): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function requeue(r: Round, later: number): Round {
  const [head, ...rest] = r.queue;
  const pos = Math.min(later, rest.length);
  return { ...r, queue: [...rest.slice(0, pos), head, ...rest.slice(pos)] };
}

/** Progress for the bar: done cards count 1, a new card answered right once counts half. */
export function roundProgress(r: Round): number {
  return Object.values(r.cards).reduce((a, c) => a + (c.done ? 1 : c.isNew && c.need === 1 ? 0.5 : 0), 0);
}

export interface AnswerInput {
  qtype: QType;
  correct: boolean;
  ms?: number;
}

/** Record an answer for the current card. Wrong (incl. Reveal and time-outs) → Forgotten, back 3–5 later. */
export function answer(r: Round, a: AnswerInput, rng: Rng = Math.random): Round {
  const rc = current(r);
  if (!rc) return r;
  const firstTry = rc.firstTry ?? (a.correct ? 'correct' : 'wrong');
  const typed = a.qtype === 'type' || a.qtype === 'fill';
  const base: RoundCard = {
    ...rc,
    firstTry,
    tries: rc.tries + 1,
    types: [...rc.types, a.qtype],
    msTotal: rc.msTotal + (a.ms ?? 0),
    typedTried: rc.typedTried || typed,
  };
  let next: Round = { ...r, qIndex: r.qIndex + 1, matchUsed: r.matchUsed || a.qtype === 'match' };
  if (a.correct) {
    let need = base.need;
    if (typed || a.qtype === 'flip' || r.opts.style === 'mc') need -= 1;
    else if (isRecognition(a.qtype)) need = Math.max(need - 1, 1); // counts, but never as the final recall
    const card: RoundCard = { ...base, need: Math.max(0, need), typedOk: base.typedOk || typed };
    if (card.need === 0) {
      next = { ...next, cards: { ...next.cards, [rc.cardId]: { ...card, done: true } } };
      const [, ...rest] = next.queue;
      return { ...next, queue: rest, doneCount: next.doneCount + 1 };
    }
    next = { ...next, cards: { ...next.cards, [rc.cardId]: card } };
    return requeue(next, typed ? 5 : randIn(2, 3, rng));
  }
  let need = Math.max(base.need, 1);
  if (base.isNew && !rc.typedTried && typed) need = 2;
  const card: RoundCard = { ...base, need, misses: base.misses + 1, forgotten: true };
  next = { ...next, cards: { ...next.cards, [rc.cardId]: card } };
  return requeue(next, randIn(3, 5, rng));
}

/** Count a bonus question (ordering) that isn't tied to a card. */
export function bonusAnswered(r: Round, kind: 'order'): Round {
  return { ...r, qIndex: r.qIndex + 1, orderUsed: r.orderUsed || kind === 'order' };
}

export interface RoundOutcome {
  updates: CardState[];
  lapsedIds: string[];
  capped: string[]; // multiple-choice-only cards held at box 2 until typed once
}

/** New CardStates. Finished cards are scheduled; unfinished cards keep their state unless they lapsed. */
export function roundOutcome(
  r: Round,
  states: Record<string, CardState | undefined>,
  base: (id: string) => CardState,
  today: string,
  examDate?: string,
  sched: { fsrs?: FsrsOpts; cram?: boolean } = {},
): RoundOutcome {
  const updates: CardState[] = [];
  const lapsedIds: string[] = [];
  const capped: string[] = [];
  for (const rc of Object.values(r.cards)) {
    if (rc.tries === 0) continue;
    const old = states[rc.cardId] ?? base(rc.cardId);
    const lapsed = rc.firstTry === 'wrong';
    if (lapsed) lapsedIds.push(rc.cardId);
    const counted: CardState = {
      ...old,
      seen: old.seen + 1,
      correct: old.correct + Math.max(0, rc.tries - rc.misses),
      wrong: old.wrong + rc.misses,
      typedOnce: old.typedOnce || rc.typedOk,
    };
    // Exam cram: practice only, the schedule is never touched (counts still go up)
    if (sched.cram) {
      updates.push({ ...counted, updatedAt: Date.now() });
      continue;
    }
    if (rc.done || lapsed) {
      // reviewing a card that is not due yet is an early review (never hurts the schedule)
      const early = !!states[rc.cardId] && old.box > 0 && !isDue(old, today, examDate);
      let s = scheduleAfterSession(counted, lapsed, today, examDate, { early, fsrs: sched.fsrs });
      if (lapsed) s = { ...s, forgottenAt: today };
      else if (rc.done) s = { ...s, forgottenAt: undefined };
      if (r.opts.style === 'mc' && !s.typedOnce && s.box >= 2) {
        s = { ...s, box: 2 };
        capped.push(rc.cardId);
      }
      updates.push(s);
    } else updates.push({ ...counted, updatedAt: Date.now() });
  }
  return { updates, lapsedIds, capped };
}

// ---------- picking cards ----------

export type Scope =
  | { kind: 'pack' } // Smart: due + new
  | { kind: 'everything' } // review ahead
  | { kind: 'weakest'; lessonId?: string }
  | { kind: 'endless' }
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'due' }
  | { kind: 'missed' }
  | { kind: 'cards'; ids: string[] };

/** Order: due Forgotten cards, due review cards (oldest first), then new cards in source order (capped). */
export function pickPool(
  cards: Card[],
  states: Map<string, CardState>,
  scope: Scope,
  today: string,
  opts: { examDate?: string; newCap: number; size: number; rng?: () => number },
): Card[] {
  let list = cards;
  if (scope.kind === 'lesson') list = cards.filter((c) => c.lesson === scope.lessonId);
  if (scope.kind === 'cards') return cards.filter((c) => scope.ids.includes(c.id)).slice(0, Math.max(opts.size, scope.ids.length));
  if (scope.kind === 'weakest') {
    const pool = scope.lessonId ? cards.filter((c) => c.lesson === scope.lessonId) : cards;
    return weakest(pool, states, today).slice(0, opts.size);
  }
  if (scope.kind === 'endless') return weightedSample(cards, states, opts.size, opts.rng ?? Math.random);
  const due = (c: Card) => {
    const s = states.get(c.id);
    return !!s && isDue(s, today, opts.examDate);
  };
  if (scope.kind === 'missed') {
    const recent = list.filter((c) => {
      const s = states.get(c.id);
      return !!s && ((s.lastLapse && daysBetween(s.lastLapse, today) <= 7) || !!s.forgottenAt);
    });
    return recent.slice(0, opts.size);
  }
  const dueCards = list.filter(due);
  const forgotten = dueCards.filter((c) => states.get(c.id)?.forgottenAt);
  const review = dueCards
    .filter((c) => !states.get(c.id)?.forgottenAt)
    .sort((a, b) => (states.get(a.id)!.due < states.get(b.id)!.due ? -1 : states.get(a.id)!.due > states.get(b.id)!.due ? 1 : 0));
  const out = [...forgotten, ...review];
  if (scope.kind === 'everything') {
    // review ahead: then every studied card that isn't due yet, soonest first
    const ahead = list
      .filter((c) => (states.get(c.id)?.box ?? 0) > 0 && !out.includes(c))
      .sort((a, b) => (states.get(a.id)!.due < states.get(b.id)!.due ? -1 : 1));
    out.push(...ahead);
  }
  if (scope.kind !== 'due') {
    const fresh = list.filter((c) => (states.get(c.id)?.box ?? 0) === 0 && !out.includes(c)).slice(0, opts.newCap);
    out.push(...fresh);
  }
  return out.slice(0, opts.size);
}

/** Weakest first: most lapses, lowest box, most recent miss. New cards come last. */
export function weakest(cards: Card[], states: Map<string, CardState>, today: string): Card[] {
  const score = (c: Card) => {
    const s = states.get(c.id);
    if (!s || s.box === 0) return -1;
    const recent = s.lastLapse ? Math.max(0, 14 - daysBetween(s.lastLapse, today)) : 0;
    return s.lapses * 10 + (6 - s.box) * 4 + recent + (s.forgottenAt ? 5 : 0);
  };
  return [...cards].sort((a, b) => score(b) - score(a));
}

/** Endless mode: a weak-weighted random sample from the whole pack. */
export function weightedSample(cards: Card[], states: Map<string, CardState>, size: number, rng: () => number = Math.random): Card[] {
  const pool = cards.map((c) => {
    const s = states.get(c.id);
    const w = 1 + (6 - (s?.box ?? 0)) + 2 * (s?.lapses ?? 0) + (s?.forgottenAt ? 3 : 0);
    return { c, w };
  });
  const out: Card[] = [];
  while (out.length < size && pool.length) {
    const total = pool.reduce((a, x) => a + x.w, 0);
    let r = rng() * total;
    let i = 0;
    while (i < pool.length - 1 && r >= pool[i].w) r -= pool[i++].w;
    out.push(pool[i].c);
    pool.splice(i, 1);
  }
  return out;
}

/** Pack mastery % = Σ min(box, 4) / (4 × cards). */
export function masteryPct(cards: Card[], states: Map<string, CardState>): number {
  if (!cards.length) return 0;
  const sum = cards.reduce((a, c) => a + Math.min(states.get(c.id)?.box ?? 0, 4), 0);
  return Math.round((sum / (4 * cards.length)) * 100);
}

export function forgottenCards(r: Round): RoundCard[] {
  return Object.values(r.cards).filter((c) => c.misses > 0);
}
