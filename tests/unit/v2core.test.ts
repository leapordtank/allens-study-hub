import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Card, CardState, ReviewPack } from '../../src/types';
import { newState } from '../../src/core/scheduler';
import { addDays } from '../../src/core/dates';
import {
  answer,
  current,
  isFinished,
  isLightning,
  masteryPct,
  pickPool,
  pickType,
  roundOutcome,
  startRound,
  type RoundOptions,
} from '../../src/core/memorise';
import { buildMatch, buildTf, hintMask, orderingSources, truncate, buildOrder, checkOrder, buildFill, buildMc } from '../../src/core/questions';
import { autoHighlights, blankOut, chooseBlank, highlightSegments, toggleHighlight } from '../../src/core/highlights';
import {
  applyFreeze,
  breakRefill,
  buy,
  coinsFor,
  countQuestion,
  emptyRewards,
  loseHeart,
  mergeRewards,
  refillHearts,
  repairDay,
  useHint,
  xpFor,
} from '../../src/core/rewards';
import {
  advance,
  flowBreak,
  flowBreakMinutes,
  initialTimer,
  pause,
  remaining,
  setPreset,
  start,
  tick,
  type TimerState,
} from '../../src/core/timer';
import { gradeShort } from '../../src/core/grade';

const pack: ReviewPack = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8'));
const T = '2026-11-29';
const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};
const MIXED: RoundOptions = { style: 'mixed', answerWith: 'term', lightning: true };
const st = (box: number, extra: Partial<CardState> = {}): CardState => ({ ...newState('p', 'x', T), box, ...extra });

describe('memorise: question-type selection', () => {
  it('new cards start with recognition (mc or true/false), then typing', () => {
    let r = startRound(['a'], {}, MIXED);
    const t1 = pickType(r, current(r)!, 'Katipunan', seq([0.1]));
    expect(['mc', 'tf']).toContain(t1);
    r = answer(r, { qtype: 'mc', correct: true });
    expect(pickType(r, current(r)!, 'Katipunan', seq([0.1]))).toBe('type');
  });
  it('learning cards: typing ⅔ / recognition ⅓; review cards: typing', () => {
    const r = startRound(['l', 'v'], { l: st(1), v: st(4) }, MIXED);
    expect(pickType(r, r.cards.l, 'x', seq([0.2]))).toBe('type');
    expect(pickType(r, r.cards.l, 'x', seq([0.7]))).toBe('mc');
    expect(pickType(r, r.cards.l, 'x', seq([0.95]))).toBe('match');
    expect(pickType(r, r.cards.v, 'x', seq([0.99]))).toBe('type');
  });
  it('styles force their type; long answers fall back to multiple choice in typing style', () => {
    const r = startRound(['a'], {}, { ...MIXED, style: 'type' });
    expect(pickType(r, current(r)!, 'one two')).toBe('type');
    expect(pickType(r, current(r)!, 'a very long answer with way more than eight words in it')).toBe('mc');
    expect(pickType(startRound(['a'], {}, { ...MIXED, style: 'mc' }), current(startRound(['a'], {}, MIXED))!, 'x')).toBe('mc');
    const f = startRound(['a'], {}, { ...MIXED, style: 'flash' });
    expect(pickType(f, current(f)!, 'x')).toBe('flip');
  });
  it('lightning: never first question or new cards; never long typing', () => {
    let r = startRound(['a', 'b'], { a: st(3), b: st(3) }, MIXED);
    expect(isLightning(r, current(r)!, 'type', 'x', () => 0)).toBe(false); // first question
    r = { ...r, qIndex: 3 };
    expect(isLightning(r, current(r)!, 'type', 'x', () => 0)).toBe(true);
    expect(isLightning(r, current(r)!, 'type', 'four words long answer', () => 0)).toBe(false);
    expect(isLightning(r, current(r)!, 'flip', 'x', () => 0)).toBe(false);
    const n = { ...startRound(['a'], {}, MIXED), qIndex: 3 };
    expect(isLightning(n, current(n)!, 'mc', 'x', () => 0)).toBe(false);
  });
});

describe('memorise: mastery rules', () => {
  it('a new card needs 2 correct recalls with one typed; recognition never finishes it', () => {
    let r = startRound(['a'], {}, MIXED);
    r = answer(r, { qtype: 'mc', correct: true });
    r = answer(r, { qtype: 'tf', correct: true });
    expect(isFinished(r)).toBe(false);
    expect(current(r)!.need).toBe(1);
    r = answer(r, { qtype: 'type', correct: true });
    expect(isFinished(r)).toBe(true);
  });
  it('a new card answered only by typing needs 2 typed', () => {
    let r = startRound(['a'], {}, { ...MIXED, style: 'type' });
    r = answer(r, { qtype: 'type', correct: true });
    expect(isFinished(r)).toBe(false);
    r = answer(r, { qtype: 'type', correct: true });
    expect(isFinished(r)).toBe(true);
  });
  it('a review card needs 1 typed recall', () => {
    let r = startRound(['a'], { a: st(3) }, MIXED);
    r = answer(r, { qtype: 'type', correct: true });
    expect(isFinished(r)).toBe(true);
  });
  it('a miss tags Forgotten, requeues 3–5 later and resets need', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    let r = startRound(ids, Object.fromEntries(ids.map((i) => [i, st(2)])), MIXED);
    r = answer(r, { qtype: 'type', correct: false }, seq([0]));
    expect(r.queue.indexOf('a')).toBe(3);
    expect(r.cards.a.forgotten).toBe(true);
    expect(r.cards.a.need).toBe(1);
    r = startRound(ids, Object.fromEntries(ids.map((i) => [i, st(2)])), MIXED);
    r = answer(r, { qtype: 'type', correct: false }, seq([0.99]));
    expect(r.queue.indexOf('a')).toBe(5);
    let n = startRound(['x', 'y'], {}, { ...MIXED, style: 'type' });
    n = answer(n, { qtype: 'type', correct: false }, seq([0]));
    expect(n.cards.x.need).toBe(2);
  });
  it('multiple choice only: MC counts, but the box is capped at 2 until typed once', () => {
    let r = startRound(['a'], { a: st(2, { due: T }) }, { ...MIXED, style: 'mc' });
    r = answer(r, { qtype: 'mc', correct: true });
    expect(isFinished(r)).toBe(true);
    const out = roundOutcome(r, { a: st(2, { due: T }) }, (id) => newState('p', id, T), T);
    expect(out.updates[0].box).toBe(2);
    expect(out.capped).toEqual(['a']);
    const typedBefore = roundOutcome(r, { a: st(2, { due: T, typedOnce: true }) }, (id) => newState('p', id, T), T);
    expect(typedBefore.updates[0].box).toBe(3);
  });
  it('outcome: lapses get the Forgotten tag; quitting keeps untouched states', () => {
    const states = { a: st(3), b: st(3), c: st(3) };
    let r = startRound(['a', 'b', 'c'], states, MIXED);
    r = answer(r, { qtype: 'type', correct: true });
    r = answer(r, { qtype: 'type', correct: false }, seq([0]));
    const out = roundOutcome(r, states, (id) => newState('p', id, T), T);
    const by = Object.fromEntries(out.updates.map((u) => [u.cardId ?? '', u]));
    expect(out.updates).toHaveLength(2);
    expect(out.updates.find((u) => u.box === 4)).toBeTruthy();
    const lapsed = out.updates.find((u) => u.box === 1)!;
    expect(lapsed.forgottenAt).toBe(T);
    expect(lapsed.lapses).toBe(1);
    expect(Object.keys(by)).toBeTruthy();
    expect(out.lapsedIds).toEqual(['b']);
  });
  it('round completion counts done cards', () => {
    let r = startRound(['a', 'b'], { a: st(3), b: st(3) }, MIXED);
    r = answer(r, { qtype: 'type', correct: true });
    r = answer(r, { qtype: 'type', correct: true });
    expect(isFinished(r)).toBe(true);
    expect(r.doneCount).toBe(2);
  });
});

describe('memorise: picking and mastery %', () => {
  const cards = pack.cards;
  it('due Forgotten first, then due review oldest first, then new in source order (capped)', () => {
    const states = new Map<string, CardState>([
      [cards[0].id, { ...st(2, { due: addDays(T, -1) }), cardId: cards[0].id }],
      [cards[1].id, { ...st(2, { due: addDays(T, -3) }), cardId: cards[1].id }],
      [cards[2].id, { ...st(1, { due: T, forgottenAt: addDays(T, -1) }), cardId: cards[2].id }],
    ]);
    const pool = pickPool(cards, states, { kind: 'pack' }, T, { newCap: 2, size: 10 });
    expect(pool.map((c) => c.id)).toEqual([cards[2].id, cards[1].id, cards[0].id, cards[3].id, cards[4].id]);
    expect(pickPool(cards, states, { kind: 'due' }, T, { newCap: 25, size: 10 })).toHaveLength(3);
    expect(pickPool(cards, states, { kind: 'lesson', lessonId: 'L2' }, T, { newCap: 25, size: 10 }).every((c) => c.lesson === 'L2')).toBe(true);
  });
  it('mastery % = Σ min(box,4) / (4 × cards)', () => {
    const two = cards.slice(0, 2);
    const s = new Map([[two[0].id, st(6)], [two[1].id, st(2)]]);
    expect(masteryPct(two, s)).toBe(75);
  });
});

describe('questions', () => {
  const card = (i: number): Card => pack.cards[i];
  it('true/false is roughly balanced and correct about its truth', () => {
    let t = 0;
    for (let k = 0; k < 400; k++) {
      const q = buildTf(card(0), pack.cards);
      if (q.truth) {
        t++;
        expect(q.shown).toBe(q.answer);
      } else expect(q.shown).not.toBe(q.answer);
    }
    expect(t).toBeGreaterThan(150);
    expect(t).toBeLessThan(250);
  });
  it('match pairs truncate long prompts to 90 chars with an ellipsis', () => {
    const long = 'x'.repeat(10) + ' ' + 'word '.repeat(40);
    expect(truncate(long).length).toBeLessThanOrEqual(90);
    expect(truncate(long).endsWith('…')).toBe(true);
    const cs: Card[] = ['a', 'b', 'c', 'd', 'e', 'f'].map((t, i) => ({ id: t, lesson: 'L', kind: 'D', term: t.toUpperCase() + 'term', prompt: long + i }));
    const m = buildMatch(cs)!;
    expect(m.pairs).toHaveLength(5);
    expect(m.pairs.every((p) => p.prompt.length <= 90 && p.full.length > 90)).toBe(true);
    expect([...m.order].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(buildMatch(cs.slice(0, 3))).toBeNull();
  });
  it('ordering only from counted or numbered lists with 3–7 short items', () => {
    const lessons = [
      {
        id: 'L',
        title: 'T',
        keyTerms: [],
        blocks: [
          { type: 'h2' as const, text: 'Steps (4)' },
          { type: 'list' as const, items: ['a', 'b', 'c', 'd'].map((t) => ({ text: t, level: 0 })) },
          { type: 'h2' as const, text: 'Not counted' },
          { type: 'list' as const, items: ['a', 'b', 'c'].map((t) => ({ text: t, level: 0 })) },
          { type: 'list' as const, items: ['1. one', '2. two', '3. three'].map((t) => ({ text: t, level: 0 })) },
          { type: 'h2' as const, text: 'Too many (8)' },
          { type: 'list' as const, items: 'abcdefgh'.split('').map((t) => ({ text: t, level: 0 })) },
          { type: 'h2' as const, text: 'Too few (2)' },
          { type: 'list' as const, items: ['a', 'b'].map((t) => ({ text: t, level: 0 })) },
        ],
      },
    ];
    const src = orderingSources(lessons);
    expect(src.map((s) => s.items)).toEqual([
      ['a', 'b', 'c', 'd'],
      ['one', 'two', 'three'],
    ]);
    const q = buildOrder(src[0]);
    expect(q.shuffled.every((v, i) => v === i)).toBe(false);
    expect(checkOrder(q, [0, 1, 2, 3])).toBe(true);
    expect(checkOrder(q, [1, 0, 2, 3])).toBe(false);
    // the mini fixture's counted list has only 2 items → no ordering question
    expect(orderingSources(pack.lessons)).toHaveLength(0);
  });
  it('multiple choice blanks the answer inside the prompt', () => {
    const c: Card = { id: 'z', lesson: 'L1', kind: 'D', term: 'Katipunan', prompt: 'Ang Katipunan ay lihim na samahan.' };
    const q = buildMc(c, [c, ...pack.cards], 'term')!;
    expect(q.prompt).toBe('Ang ____ ay lihim na samahan.');
    expect(q.options).toContain('Katipunan');
  });
  it('hint mask shows first letters and lengths', () => {
    expect(hintMask('Tejeros Convention')).toBe('T______ C_________');
  });
  it('typing accepts multi-word answers in any order', () => {
    expect(gradeShort('Bonifacio Andres', { term: 'Andrés Bonifacio' }).correct).toBe(true);
  });
});

describe('highlights', () => {
  it('auto-picks the term plus up to 3 key words (numbers, proper nouns, bold, longest)', () => {
    const hl = autoHighlights({ term: 'Tejeros Convention (1897)', prompt: 'Pulong kung saan nahalal si Emilio Aguinaldo noong Marso 22 bilang pangulo.' }, ['pangulo']);
    expect(hl[0]).toBe('Tejeros Convention (1897)');
    expect(hl.length).toBeLessThanOrEqual(4);
    expect(hl).toContain('22');
    expect(hl).not.toContain('pangulo'); // bold is formatting only, never a reason to be green
    expect(hl).toContain('Emilio Aguinaldo'); // a name stays whole
  });
  it('progressive blanking only at box ≥ 2', () => {
    const hl = ['Katipunan', 'lihim', 'Espanya'];
    expect(chooseBlank(1, hl, 'Katipunan', () => 0)).toEqual({ kind: 'term' });
    const b = chooseBlank(2, hl, 'Katipunan', () => 0);
    expect(b.kind).toBe('def');
    const fill = buildFill({ id: 'k', lesson: 'L', kind: 'D', term: 'Katipunan', prompt: 'Lihim na samahan laban sa Espanya.' }, 'Espanya')!;
    expect(fill.prompt).toBe('Lihim na samahan laban sa ____.');
    expect(fill.hint).toBe('Katipunan');
  });
  it('segments, toggling and blanking are accent-insensitive', () => {
    expect(blankOut('Si Andrés ang Supremo', 'andres')).toBe('Si ____ ang Supremo');
    const segs = highlightSegments('Ang Niño ay imahe', ['nino']);
    expect(segs.filter((s) => s.hl).map((s) => s.text)).toEqual(['Niño']);
    expect(toggleHighlight(['T', 'a'], 'a', 'T')).toEqual(['T']);
    expect(toggleHighlight(['T'], 'b', 'T')).toEqual(['T', 'b']);
    expect(toggleHighlight(['T'], 'T', 'T')).toEqual([]); // the term can be un-greened too
  });
});

describe('rewards', () => {
  const now = 1_000_000_000_000;
  it('XP: +10 plus a speed bonus, typing ×1.5, lightning ×2, flip 0', () => {
    expect(xpFor({ qtype: 'mc', correct: true, ms: 0 }).xp).toBe(20);
    expect(xpFor({ qtype: 'mc', correct: true, ms: 15000 }).xp).toBe(10);
    expect(xpFor({ qtype: 'mc', correct: true, ms: 7500 }).xp).toBe(15);
    expect(xpFor({ qtype: 'type', correct: true, ms: 15000 }).xp).toBe(15);
    expect(xpFor({ qtype: 'mc', correct: true, ms: 15000, lightning: true })).toEqual({ xp: 20, multiplier: 2 });
    expect(xpFor({ qtype: 'flip', correct: true, ms: 0 }).xp).toBe(0);
    expect(xpFor({ qtype: 'mc', correct: false, ms: 0 }).xp).toBe(0);
  });
  it('coins only on first-try correct', () => {
    expect(coinsFor(true)).toBe(1);
    expect(coinsFor(false)).toBe(0);
  });
  it('hearts: −1 per wrong; free for flip, reveal and lightning time-out; red before super', () => {
    let r = emptyRewards(now);
    r = loseHeart(r, 'wrong', now).rewards;
    expect(r.hearts).toBe(14);
    for (const c of ['flip', 'reveal', 'timeout'] as const) expect(loseHeart(r, c, now).rewards.hearts).toBe(14);
    r = { ...r, hearts: 1, superHearts: 2 };
    let x = loseHeart(r, 'wrong', now);
    expect(x.lost).toBe('red');
    x = loseHeart(x.rewards, 'wrong', now);
    expect(x.lost).toBe('super');
    expect(x.rewards.superHearts).toBe(1);
    expect(x.out).toBe(false);
    x = loseHeart(x.rewards, 'wrong', now);
    expect(x.out).toBe(true);
    expect(breakRefill(x.rewards, now).hearts).toBe(5);
  });
  it('hearts refill +1 every 10 minutes up to 15', () => {
    const r = { ...emptyRewards(now), hearts: 10, heartsUpdatedAt: now };
    expect(refillHearts(r, now + 9 * 60000).hearts).toBe(10);
    expect(refillHearts(r, now + 25 * 60000).hearts).toBe(12);
    expect(refillHearts(r, now + 24 * 3600000).hearts).toBe(15);
  });
  it('streak needs ≥ 10 questions a day; freeze covers one missed day; repair within 7 days', () => {
    let r = emptyRewards(now);
    r = countQuestion(r, T, 9);
    expect(r.streakDays).toEqual([]);
    r = countQuestion(r, T, 1);
    expect(r.streakDays).toEqual([T]);
    expect(r.streak).toBe(1);
    // two days later: yesterday missed → freeze auto-applies
    const later = addDays(T, 2);
    r = { ...r, freezes: 1 };
    r = applyFreeze(r, later);
    expect(r.freezes).toBe(0);
    expect(r.streakDays).toContain(addDays(T, 1));
    r = countQuestion(r, later, 10);
    expect(r.streak).toBe(3);
    // repair: needs a bought repair, only within 7 days
    const day = addDays(later, -5);
    expect(repairDay(r, day, later).ok).toBe(false);
    const withRepair = { ...r, repairs: 1 };
    expect(repairDay(withRepair, addDays(later, -9), later).ok).toBe(false);
    const ok = repairDay(withRepair, day, later);
    expect(ok.ok).toBe(true);
    expect(ok.rewards.streakDays).toContain(day);
  });
  it('shop prices and hints', () => {
    let r = { ...emptyRewards(now), coins: 20 };
    r = buy(r, 'hints').rewards;
    expect(r.coins).toBe(15);
    expect(r.hints).toBe(3);
    expect(buy({ ...r, coins: 10 }, 'superHearts').ok).toBe(false);
    expect(useHint({ ...emptyRewards(now), coins: 0 }, true).ok).toBe(true);
    expect(useHint({ ...emptyRewards(now), coins: 0 }, false).ok).toBe(false);
    expect(useHint({ ...emptyRewards(now), coins: 3 }, false).rewards.coins).toBe(2);
  });
  it('merge takes max totals and unions streak days', () => {
    const a = { ...emptyRewards(1), xpTotal: 100, coins: 3, streakDays: ['2026-11-01'], updatedAt: 5 };
    const b = { ...emptyRewards(1), xpTotal: 50, coins: 9, streakDays: ['2026-11-02'], updatedAt: 9 };
    const m = mergeRewards(a, b);
    expect(m.xpTotal).toBe(100);
    expect(m.coins).toBe(9);
    expect(m.streakDays).toEqual(['2026-11-01', '2026-11-02']);
  });
});

describe('timer', () => {
  const t0 = 1_700_000_000_000;
  const auto = { autoBreaks: true, autoFocus: true };
  const run = (s: TimerState, n: number) => {
    const phases: string[] = [];
    let cur = start(s, t0);
    let now = t0;
    for (let i = 0; i < n; i++) {
      now = (cur.startedAt ?? now) + cur.durationMs;
      const r = tick(cur, now, auto);
      phases.push(r.state.phase);
      cur = r.state;
    }
    return phases;
  };
  it('presets: phase sequence and long-break cadence', () => {
    expect(run(initialTimer(), 8)).toEqual(['short', 'focus', 'short', 'focus', 'short', 'focus', 'long', 'focus']);
    expect(run(setPreset(initialTimer(), 'deep'), 4)).toEqual(['short', 'focus', 'long', 'focus']);
    const s = start(setPreset(initialTimer(), 'short'), t0);
    expect(s.durationMs).toBe(12 * 60000);
    const c = start(setPreset(initialTimer(), 'custom', { focus: 1, short: 1, long: 5, every: 2 }), t0);
    expect(c.durationMs).toBe(60000);
    expect(setPreset(initialTimer(), 'custom', { focus: 500, short: 0, long: 1, every: 9 }).custom).toEqual({ focus: 120, short: 1, long: 5, every: 8 });
  });
  it('Flowtime break rules', () => {
    expect(flowBreakMinutes(10 * 60000)).toBe(5);
    expect(flowBreakMinutes(30 * 60000)).toBe(8);
    expect(flowBreakMinutes(60 * 60000)).toBe(10);
    expect(flowBreakMinutes(120 * 60000)).toBe(15);
    let s = start(setPreset(initialTimer(), 'flow'), t0);
    expect(s.phase).toBe('flow');
    expect(remaining(s, t0 + 40 * 60000)).toBe(40 * 60000);
    const r = flowBreak(s, t0 + 40 * 60000);
    s = r.state;
    expect(s.phase).toBe('flowbreak');
    expect(s.durationMs).toBe(8 * 60000);
    expect(r.event.focusMs).toBe(40 * 60000);
  });
  it('resumes after a reload with correct remaining time, and pauses without drift', () => {
    const s = start(initialTimer(), t0);
    const saved = JSON.parse(JSON.stringify(s)) as TimerState; // "reload"
    expect(remaining(saved, t0 + 10 * 60000)).toBe(14 * 60000);
    let p = pause(saved, t0 + 10 * 60000);
    expect(remaining(p, t0 + 60 * 60000)).toBe(14 * 60000);
    p = start(p, t0 + 60 * 60000);
    expect(remaining(p, t0 + 61 * 60000)).toBe(13 * 60000);
  });
  it('a phase that ended while the app was closed is reported on reopen', () => {
    const s = start(initialTimer(), t0);
    const r = tick(s, t0 + 26 * 60000, { autoBreaks: true, autoFocus: false });
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ ended: 'focus', at: t0 + 24 * 60000, focusMs: 24 * 60000, next: 'short' });
    expect(r.state.phase).toBe('short');
    expect(remaining(r.state, t0 + 26 * 60000)).toBe(4 * 60000);
    // without auto-start the next phase waits
    const w = tick(s, t0 + 26 * 60000, { autoBreaks: false, autoFocus: false });
    expect(w.state.running).toBe(false);
    expect(w.state.phase).toBe('short');
    expect(advance(s, t0 + 5 * 60000, auto).event.focusMs).toBe(5 * 60000);
  });
});
