// Successive relearning with expanding gaps (R2, R4) and exam compression.
import type { CardState } from '../types';
import { addDays, daysBetween, maxDate } from './dates';

export const GAP: Record<number, number> = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30, 6: 60 };

export function newState(packId: string, cardId: string, today: string): CardState {
  return { packId, cardId, box: 0, due: today, lapses: 0, seen: 0, correct: 0, wrong: 0, updatedAt: 0 };
}

/** Called when a card finishes a session (or when a quit session recorded a lapse). */
export function scheduleAfterSession(
  s: CardState,
  lapsed: boolean,
  today: string,
  examDate?: string,
  opts: { early?: boolean } = {},
): CardState {
  // Early review (card not due yet): a miss is a normal lapse; a right answer only promotes the card
  // when at least half of its current interval has passed. Otherwise box and due date stay the same.
  if (opts.early && !lapsed && s.box > 0) {
    const interval = GAP[s.box] ?? 1;
    const passed = s.lastReviewed ? daysBetween(s.lastReviewed, today) : interval;
    // too early to count: keep the card exactly where it was (lastReviewed too, or it could never be promoted)
    if (passed < interval * 0.5) return { ...s, updatedAt: Date.now() };
  }
  const next: CardState = { ...s };
  if (lapsed) {
    next.box = 1;
    next.lapses = s.lapses + 1;
    next.lastLapse = today;
  } else if (s.box === 0) {
    next.box = 1;
  } else {
    next.box = Math.min(s.box + 1, 6);
  }
  if (s.box === 0 && !s.introduced) next.introduced = today;
  let due = addDays(today, GAP[next.box]);
  if (examDate && examDate > today) {
    const eve = addDays(examDate, -1);
    if (due > eve) due = maxDate(addDays(today, 1), eve);
  }
  next.due = due;
  next.lastReviewed = today;
  next.updatedAt = Date.now();
  return next;
}

export type DueReason = 'scheduled' | 'exam-eve' | 'exam-morning' | null;

/** Is a studied card due today? New (box 0) cards are handled by the new-card plan, except on exam eve. */
export function dueReason(s: CardState, today: string, examDate?: string): DueReason {
  if (examDate) {
    const d = daysBetween(today, examDate);
    if (d === 1) return s.lastReviewed === today ? null : 'exam-eve';
    if (d === 0) {
      const recent = s.lastLapse && daysBetween(s.lastLapse, today) <= 3;
      return recent && s.lastReviewed !== today ? 'exam-morning' : null;
    }
  }
  if (s.box === 0) return null;
  return s.due <= today ? 'scheduled' : null;
}

export function isDue(s: CardState, today: string, examDate?: string): boolean {
  return dueReason(s, today, examDate) !== null;
}

export type Mastery = 'new' | 'learning' | 'mastered';
export function mastery(box: number): Mastery {
  if (box >= 3) return 'mastered';
  if (box >= 1) return 'learning';
  return 'new';
}

/** Make a card due today (blurt gaps, recite misses). */
export function makeDueToday(s: CardState, today: string): CardState {
  return { ...s, box: Math.min(s.box, 1), due: today, updatedAt: Date.now() };
}
