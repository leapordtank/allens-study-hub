// Learn mode as a pure state machine (R2, R3, R5).
// New cards: MC step, then 2 correct typed recalls. Review cards: 1 typed recall. Misses come back later.
import type { CardState } from '../types';
import { scheduleAfterSession } from './scheduler';
import type { Rng } from './distractors';

export type Stage = 'mc' | 'typed';
export type Dir = 'term' | 'definition';

export interface SessionCard {
  cardId: string;
  stage: Stage;
  need: number;
  firstTry: 'correct' | 'wrong' | null;
  typedTried: boolean;
  isNew: boolean;
  tries: number;
  misses: number;
  done: boolean;
  dir: Dir;
}

export interface LearnOptions {
  mcFirst: boolean;
  activeSize: number;
  /** answer direction for each card; 'both' alternates */
  answerWith: 'term' | 'definition' | 'both';
  /** cards that must be answered with the term (Q cards) */
  termOnly?: Set<string>;
}

export interface Session {
  cards: Record<string, SessionCard>;
  queue: string[]; // active set, front = current
  waiting: string[]; // pool not yet active
  poolSize: number;
  doneCount: number;
  opts: LearnOptions;
  startedAt: number;
}

export function startSession(
  cardIds: string[],
  states: Record<string, CardState | undefined>,
  opts: LearnOptions,
  now = Date.now(),
): Session {
  const cards: Record<string, SessionCard> = {};
  cardIds.forEach((id, i) => {
    const isNew = !states[id] || states[id]!.box === 0;
    const termOnly = opts.termOnly?.has(id) ?? false;
    let dir: Dir = 'term';
    if (!termOnly && opts.answerWith === 'definition') dir = 'definition';
    if (!termOnly && opts.answerWith === 'both') dir = i % 2 ? 'definition' : 'term';
    cards[id] = {
      cardId: id,
      stage: isNew && opts.mcFirst ? 'mc' : 'typed',
      need: isNew ? 2 : 1,
      firstTry: null,
      typedTried: false,
      isNew,
      tries: 0,
      misses: 0,
      done: false,
      dir,
    };
  });
  const size = Math.max(1, opts.activeSize);
  return {
    cards,
    queue: cardIds.slice(0, size),
    waiting: cardIds.slice(size),
    poolSize: cardIds.length,
    doneCount: 0,
    opts,
    startedAt: now,
  };
}

export function current(s: Session): SessionCard | null {
  const id = s.queue[0];
  return id ? s.cards[id] : null;
}

export function isFinished(s: Session): boolean {
  return s.doneCount >= s.poolSize;
}

function randIn(lo: number, hi: number, rng: Rng): number {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

/** Move the current card `later` positions back (or to the end). */
function requeue(s: Session, later: number): Session {
  const [head, ...rest] = s.queue;
  const pos = Math.min(later, rest.length);
  const queue = [...rest.slice(0, pos), head, ...rest.slice(pos)];
  return { ...s, queue };
}

function finishCurrent(s: Session): Session {
  const [, ...rest] = s.queue;
  const waiting = [...s.waiting];
  const next = waiting.shift();
  return { ...s, queue: next ? [...rest, next] : rest, waiting, doneCount: s.doneCount + 1 };
}

function patch(s: Session, id: string, p: Partial<SessionCard>): Session {
  return { ...s, cards: { ...s.cards, [id]: { ...s.cards[id], ...p } } };
}

/** Card has no usable distractors: skip its MC step. */
export function skipMc(s: Session): Session {
  const c = current(s);
  if (!c || c.stage !== 'mc') return s;
  return patch(s, c.cardId, { stage: 'typed' });
}

export function answerMc(s: Session, correct: boolean, rng: Rng = Math.random): Session {
  const c = current(s);
  if (!c || c.stage !== 'mc') return s;
  let next = patch(s, c.cardId, {
    firstTry: c.firstTry ?? (correct ? 'correct' : 'wrong'),
    tries: c.tries + 1,
    misses: c.misses + (correct ? 0 : 1),
    stage: correct ? 'typed' : 'mc',
  });
  // right: typed recall a little later (not straight after seeing the options); wrong: 2–4 later
  next = requeue(next, correct ? randIn(2, 3, rng) : randIn(2, 4, rng));
  return next;
}

export function answerTyped(s: Session, correct: boolean, rng: Rng = Math.random): Session {
  const c = current(s);
  if (!c || c.stage !== 'typed') return s;
  const firstTry = c.firstTry ?? (correct ? 'correct' : 'wrong');
  const both = s.opts.answerWith === 'both' && !(s.opts.termOnly?.has(c.cardId) ?? false);
  const dir: Dir = both ? (c.dir === 'term' ? 'definition' : 'term') : c.dir;
  if (correct) {
    const need = c.need - 1;
    let next = patch(s, c.cardId, { firstTry, need, tries: c.tries + 1, typedTried: true, dir });
    if (need <= 0) {
      next = patch(next, c.cardId, { done: true, need: 0 });
      return finishCurrent(next);
    }
    return requeue(next, 5); // ≥ 5 cards later, or the end
  }
  let need = Math.max(c.need, 1);
  if (c.isNew && !c.typedTried) need = 2;
  const next = patch(s, c.cardId, { firstTry, need, tries: c.tries + 1, misses: c.misses + 1, typedTried: true, dir });
  return requeue(next, randIn(3, 5, rng));
}

export interface SessionOutcome {
  updates: CardState[];
  lapsedIds: string[];
}

/** New CardStates. Finished cards are scheduled; unfinished cards keep their state unless they lapsed. */
export function sessionOutcome(
  s: Session,
  states: Record<string, CardState | undefined>,
  base: (id: string) => CardState,
  today: string,
  examDate?: string,
): SessionOutcome {
  const updates: CardState[] = [];
  const lapsedIds: string[] = [];
  for (const sc of Object.values(s.cards)) {
    const old = states[sc.cardId] ?? base(sc.cardId);
    const lapsed = sc.firstTry === 'wrong';
    if (lapsed) lapsedIds.push(sc.cardId);
    const counted: CardState = {
      ...old,
      seen: old.seen + (sc.tries > 0 ? 1 : 0),
      correct: old.correct + Math.max(0, sc.tries - sc.misses),
      wrong: old.wrong + sc.misses,
    };
    if (sc.done) updates.push(scheduleAfterSession(counted, lapsed, today, examDate));
    else if (lapsed) {
      // quit mid-session: misses already recorded still count as lapses
      updates.push(scheduleAfterSession(counted, true, today, examDate));
    } else if (sc.tries > 0) updates.push({ ...counted, updatedAt: Date.now() });
  }
  return { updates, lapsedIds };
}

export function hardest(s: Session, n = 5): SessionCard[] {
  return Object.values(s.cards)
    .filter((c) => c.misses > 0)
    .sort((a, b) => b.misses - a.misses || b.tries - a.tries)
    .slice(0, n);
}
