import { describe, expect, it } from 'vitest';
import { scheduleAfterSession, newState } from '../../src/core/scheduler';
import { roundOutcome, startRound, answer, current } from '../../src/core/memorise';
import { addDays } from '../../src/core/dates';

const T = '2026-12-02';
const F = { fsrs: { retention: 0.9 } };

describe('FSRS scheduling', () => {
  it('a new card answered right is due again within a few days, then the gap grows', () => {
    let s = scheduleAfterSession(newState('p', 'c', T), false, T, undefined, F);
    expect(s.stability).toBeGreaterThan(0);
    const first = s.due;
    expect(first > T).toBe(true);
    s = scheduleAfterSession(s, false, first, undefined, F);
    const gap2 = (new Date(s.due).getTime() - new Date(first).getTime()) / 864e5;
    expect(gap2).toBeGreaterThan((new Date(first).getTime() - new Date(T).getTime()) / 864e5);
  });
  it('a miss brings the card back tomorrow and counts a lapse', () => {
    const s0 = { ...newState('p', 'c', T), box: 4, due: T, lastReviewed: addDays(T, -14), seen: 4 };
    const s = scheduleAfterSession(s0, true, T, undefined, F);
    expect(s.due).toBe(addDays(T, 1));
    expect(s.lapses).toBe(1);
    expect(s.box).toBe(1);
  });
  it('old box-only cards keep working (stability seeded from their gap)', () => {
    const s0 = { ...newState('p', 'c', T), box: 3, due: T, lastReviewed: addDays(T, -7), seen: 3 };
    const s = scheduleAfterSession(s0, false, T, undefined, F);
    expect(s.box).toBeGreaterThanOrEqual(3);
    expect(s.due > addDays(T, 7)).toBe(true);
  });
  it('higher retention means sooner reviews', () => {
    const s0 = { ...newState('p', 'c', T), box: 3, due: T, lastReviewed: addDays(T, -7), seen: 3 };
    const lo = scheduleAfterSession(s0, false, T, undefined, { fsrs: { retention: 0.8 } });
    const hi = scheduleAfterSession(s0, false, T, undefined, { fsrs: { retention: 0.97 } });
    expect(hi.due < lo.due).toBe(true);
  });
  it('exam compression still applies', () => {
    const s0 = { ...newState('p', 'c', T), box: 5, due: T, lastReviewed: addDays(T, -30), seen: 5 };
    const s = scheduleAfterSession(s0, false, T, addDays(T, 5), F);
    expect(s.due <= addDays(T, 4)).toBe(true);
  });
  it('Exam cram never changes the schedule', () => {
    const st = { ...newState('p', 'c', T), box: 3, due: addDays(T, 5), lastReviewed: addDays(T, -2), seen: 3 };
    let r = startRound(['c'], { c: st }, { style: 'mixed', answerWith: 'term', lightning: false } as never);
    while (current(r)) r = answer(r, { qtype: 'type', correct: true });
    const out = roundOutcome(r, { c: st }, () => st, T, undefined, { cram: true, fsrs: { retention: 0.9 } });
    expect(out.updates[0].due).toBe(st.due);
    expect(out.updates[0].box).toBe(3);
    expect(out.updates[0].seen).toBe(4);
  });
});
