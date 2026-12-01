import { describe, expect, it } from 'vitest';
import type { Card, CardState } from '../../src/types';
import { newState, scheduleAfterSession, GAP } from '../../src/core/scheduler';
import { addDays } from '../../src/core/dates';
import { answer, pickPool, roundOutcome, startRound, weakest, weightedSample } from '../../src/core/memorise';
import { addXp, checkAchievements, comboMult, ghostRace, goalProgress, levelInfo, nextCombo, pastBedtime, questProgress, questsFor } from '../../src/core/gamify';
import { emptyRewards, xpFor } from '../../src/core/rewards';

const T = '2026-11-29';
const st = (id: string, box: number, extra: Partial<CardState> = {}): CardState => ({ ...newState('p', id, T), box, ...extra });
const cards: Card[] = Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, lesson: i < 4 ? 'L1' : 'L2', kind: 'D', term: `T${i}`, prompt: `P${i}` }));

describe('early review rule', () => {
  it('a right answer before half the interval keeps box and due date', () => {
    const s = st('a', 3, { due: addDays(T, 5), lastReviewed: addDays(T, -2) }); // interval 7, 2 days passed
    const r = scheduleAfterSession(s, false, T, undefined, { early: true });
    expect(r.box).toBe(3);
    expect(r.due).toBe(s.due);
    expect(r.lastReviewed).toBe(s.lastReviewed); // kept: resetting it would trap the card forever (B37)
  });
  it('reviewing early every day still lets the card move up once half the interval has passed', () => {
    let s2 = st('a', 3, { due: addDays(T, 5), lastReviewed: addDays(T, -2) });
    for (let d = 0; d < 4; d++) s2 = scheduleAfterSession(s2, false, addDays(T, d), undefined, { early: true });
    expect(s2.box).toBe(4);
  });
  it('a right answer after half the interval promotes normally', () => {
    const s = st('a', 3, { due: addDays(T, 3), lastReviewed: addDays(T, -4) }); // 4 of 7 days passed
    const r = scheduleAfterSession(s, false, T, undefined, { early: true });
    expect(r.box).toBe(4);
    expect(r.due).toBe(addDays(T, GAP[4]));
  });
  it('a miss during an early review is a normal lapse', () => {
    const s = st('a', 4, { due: addDays(T, 10), lastReviewed: T });
    const r = scheduleAfterSession(s, true, T, undefined, { early: true });
    expect(r.box).toBe(1);
    expect(r.due).toBe(addDays(T, 1));
    expect(r.lapses).toBe(1);
  });
  it('roundOutcome marks not-yet-due cards as early', () => {
    const states = { a: st('a', 3, { due: addDays(T, 6), lastReviewed: addDays(T, -1) }) };
    let r = startRound(['a'], states, { style: 'type', answerWith: 'term', lightning: false });
    r = answer(r, { qtype: 'type', correct: true });
    const out = roundOutcome(r, states, (id) => newState('p', id, T), T);
    expect(out.updates[0].box).toBe(3);
    expect(out.updates[0].due).toBe(addDays(T, 6));
  });
});

describe('Learn pools', () => {
  const states = new Map<string, CardState>([
    ['c0', st('c0', 1, { lapses: 3, due: addDays(T, 1), lastLapse: addDays(T, -1) })],
    ['c1', st('c1', 5, { due: addDays(T, 20) })],
    ['c2', st('c2', 2, { lapses: 1, due: T })],
    ['c3', st('c3', 3, { due: addDays(T, 2) })],
  ]);
  it('Everything reviews ahead: due first, then not-yet-due soonest first, then new', () => {
    const p = pickPool(cards, states, { kind: 'everything' }, T, { newCap: 2, size: 20 }).map((c) => c.id);
    expect(p.slice(0, 4)).toEqual(['c2', 'c0', 'c3', 'c1']);
    expect(p).toHaveLength(6);
  });
  it('Weakest: most lapses / lowest box / recent misses first; new cards last', () => {
    expect(weakest(cards, states, T).slice(0, 4).map((c) => c.id)).toEqual(['c0', 'c2', 'c3', 'c1']);
    expect(pickPool(cards, states, { kind: 'weakest', lessonId: 'L1' }, T, { newCap: 0, size: 2 }).map((c) => c.id)).toEqual(['c0', 'c2']);
  });
  it('Endless: a weak-weighted sample of distinct cards from the whole pack', () => {
    const p = pickPool(cards, states, { kind: 'endless' }, T, { newCap: 0, size: 5 });
    expect(new Set(p.map((c) => c.id)).size).toBe(5);
    let weakFirst = 0;
    for (let i = 0; i < 300; i++) if (weightedSample(cards, states, 1)[0].id === 'c0') weakFirst++;
    let strongFirst = 0;
    for (let i = 0; i < 300; i++) if (weightedSample(cards, states, 1)[0].id === 'c1') strongFirst++;
    expect(weakFirst).toBeGreaterThan(strongFirst);
  });
  it('Study these now', () => {
    expect(pickPool(cards, states, { kind: 'cards', ids: ['c5', 'c1'] }, T, { newCap: 0, size: 10 }).map((c) => c.id)).toEqual(['c1', 'c5']);
  });
});

describe('combo, XP and levels', () => {
  it('combo multipliers', () => {
    expect([0, 2, 3, 5, 6, 9, 10, 30].map(comboMult)).toEqual([1, 1, 1.5, 1.5, 2, 2, 3, 3]);
    expect(nextCombo(5, true)).toBe(6);
    expect(nextCombo(5, false)).toBe(0);
    expect(xpFor({ qtype: 'mc', correct: true, ms: 15000, combo: 2 }).xp).toBe(20);
    // typed × combo ×3 would be ×4.5: capped at ×3
    expect(xpFor({ qtype: 'type', correct: true, ms: 15000, combo: 3 })).toEqual({ xp: 30, multiplier: 3 });
    expect(xpFor({ qtype: 'type', correct: true, ms: 15000, combo: 3, lightning: true }).multiplier).toBe(6);
  });
  it('level n needs 100 × n XP', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, into: 0, need: 100 });
    expect(levelInfo(99).level).toBe(1);
    expect(levelInfo(100)).toMatchObject({ level: 2, into: 0, need: 200 });
    expect(levelInfo(299).level).toBe(2);
    expect(levelInfo(300).level).toBe(3);
    expect(levelInfo(650)).toMatchObject({ level: 4, into: 50, need: 400 });
  });
  it('daily goal ring', () => {
    const r = addXp(emptyRewards(1), 225, T);
    expect(goalProgress(r, T, 150)).toEqual({ xp: 225, pct: 100, over: 50 });
    expect(goalProgress(r, addDays(T, 1), 150).xp).toBe(0);
  });
});

describe('quests', () => {
  it('3 rotating quests per day, one per kind', () => {
    const q = questsFor(T);
    expect(q).toHaveLength(3);
    expect(new Set(q.map((x) => x.kind)).size).toBe(3);
    const days = new Set(Array.from({ length: 10 }, (_, i) => questsFor(addDays(T, i)).map((x) => x.id).join()));
    expect(days.size).toBeGreaterThan(1);
  });
  it('progress pays out once and resets the next day', () => {
    let r = emptyRewards(1);
    const kind = questsFor(T)[0].kind;
    const def = questsFor(T)[0];
    let res = questProgress(r, kind, def.target - 1, T);
    expect(res.finished).toHaveLength(0);
    res = questProgress(res.rewards, kind, 5, T);
    expect(res.finished.map((f) => f.id)).toEqual([def.id]);
    expect(res.rewards.coins).toBe(def.coins);
    expect(res.rewards.xpTotal).toBe(def.xp);
    res = questProgress(res.rewards, kind, 5, T);
    expect(res.finished).toHaveLength(0);
    r = res.rewards;
    const next = questProgress(r, 'blurt', 0, addDays(T, 1)).rewards;
    expect(next.quests.day).toBe(addDays(T, 1));
    expect(next.quests.list.every((q) => q.progress === 0)).toBe(true);
  });
});

describe('achievements', () => {
  it('earned once, from progress and context', () => {
    let r = { ...emptyRewards(1), roundsDone: 1, totalCorrect: 120, perfectRounds: 1, streak: 7 };
    const a = checkAchievements(r, T, { lessonMastered: true });
    expect(a.earned.map((x) => x.id).sort()).toEqual(['correct-100', 'first-round', 'lesson-mastered', 'perfect-round', 'streak-7']);
    r = a.rewards;
    expect(checkAchievements(r, T, { lessonMastered: true }).earned).toEqual([]);
    expect(checkAchievements(r, T, { packMastered: true, comeback: true }).earned.map((x) => x.id)).toEqual(['pack-mastered', 'comeback']);
  });
});

describe('ghost race and bedtime', () => {
  it("compares this week so far with last week up to the same weekday", () => {
    // 2026-11-29 is a Sunday → week started Monday 2026-11-23
    const r = { ...emptyRewards(1), xpByDay: { '2026-11-23': 50, '2026-11-29': 30, '2026-11-16': 20, '2026-11-22': 10, '2026-11-10': 999 } };
    expect(ghostRace(r, T)).toEqual({ thisWeek: 80, lastWeek: 30, diff: 50 });
  });
  it('bedtime nudge after the set time and before 5 am', () => {
    expect(pastBedtime(new Date(2026, 10, 29, 23, 5), '23:00')).toBe(true);
    expect(pastBedtime(new Date(2026, 10, 29, 2, 0), '23:00')).toBe(true);
    expect(pastBedtime(new Date(2026, 10, 29, 20, 0), '23:00')).toBe(false);
    expect(pastBedtime(new Date(2026, 10, 29, 23, 5), '')).toBe(false);
  });
});

describe('hearts: one rule everywhere', () => {
  it('+1 every 10 minutes up to 15; a break brings you back to at least 5', async () => {
    const { emptyRewards, refillHearts, breakRefill, MAX_HEARTS, HEART_REFILL_MS } = await import('../../src/core/rewards');
    expect(MAX_HEARTS).toBe(15);
    expect(HEART_REFILL_MS).toBe(10 * 60 * 1000);
    const r = { ...emptyRewards(0), hearts: 3, heartsUpdatedAt: 0 };
    expect(refillHearts(r, 25 * 60 * 1000).hearts).toBe(5);
    expect(refillHearts(r, 24 * 60 * 60 * 1000).hearts).toBe(15);
    expect(breakRefill({ ...r, hearts: 0 }, 1).hearts).toBe(5);
    expect(breakRefill({ ...r, hearts: 9 }, 1).hearts).toBe(9);
  });
});

describe('study style "both"', () => {
  it('a card with a term alternates; a card without one is always definition only', async () => {
    const { styleFor, defOnly } = await import('../../src/core/cardinfo');
    expect([0, 1, 2, 3].map((n) => defOnly({ term: 'Katipunan' }, styleFor('both', n)))).toEqual([false, true, false, true]);
    expect([0, 1, 2].map((n) => defOnly({ term: '' }, styleFor('both', n)))).toEqual([true, true, true]);
    expect(defOnly({ term: 'x' }, styleFor('termdef', 5))).toBe(false);
  });
  it('the importer keeps studyStyle "both"', async () => {
    const { validateReviewPack } = await import('../../src/import/reviewpack');
    const mini = (await import('node:fs')).readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8');
    const r = validateReviewPack({ ...JSON.parse(mini), version: 2, studyStyle: 'both' });
    expect(r.ok && r.pack.studyStyle).toBe('both');
  });
});


describe('Cover: type to reveal', () => {
  it('is off by default and a typo-tolerant answer reveals', async () => {
    const { DEFAULT_SETTINGS } = await import('../../src/types');
    const { gradeShort } = await import('../../src/core/grade');
    expect(DEFAULT_SETTINGS.coverType).toBe(false);
    expect(gradeShort('katipunan', { term: 'Katipunan' }).correct).toBe(true);
    expect(gradeShort('kalayaan', { term: 'Katipunan' }).correct).toBe(false);
  });
});

describe('tapping a merged green mark', () => {
  it('removes every green word inside it, and nothing outside', async () => {
    const { removeInside } = await import('../../src/core/highlights');
    expect(removeInside(['Lihim', 'na', 'samahang'], 'Lihim na')).toEqual(['samahang']);
    expect(removeInside(['Katipunan (KKK)', 'Espanya'], 'Katipunan (KKK')).toEqual(['Espanya']);
  });
});

describe('Question cards in a passage never show the answer as the label', async () => {
  const { buildPassage } = await import('../../src/core/defcards');
  it('label is null for kind Q', () => {
    const q = { id: 'q', lesson: 'l', kind: 'Q' as const, term: 'Mitosis', prompt: 'What process makes two identical daughter cells?' };
    expect(buildPassage(q, ['daughter cells'], ['daughter cells']).label).toBeNull();
  });
});
