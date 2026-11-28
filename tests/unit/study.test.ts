import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { scheduleAfterSession, newState, isDue, GAP, dueReason } from '../../src/core/scheduler';
import { startSession, answerMc, answerTyped, current, isFinished, sessionOutcome, skipMc } from '../../src/core/learnSession';
import { pickDistractors, buildOptions } from '../../src/core/distractors';
import { buildFacts, checkBlurt, blurtScore, sortResults } from '../../src/core/blurt';
import { buildPlan, streak } from '../../src/core/plan';
import { addDays } from '../../src/core/dates';
import type { Card, CardState, PackRecord, ReviewPack } from '../../src/types';
import { normalize } from '../../src/core/normalize';
import { lessonDefs } from '../../src/core/blocks';
import { search } from '../../src/core/search';

const pack: ReviewPack = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8'));
const T = '2026-11-29';
const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('scheduler', () => {
  const s0 = newState('p', 'c', T);
  it('new card → box 1, due tomorrow', () => {
    const s = scheduleAfterSession(s0, false, T);
    expect(s.box).toBe(1);
    expect(s.due).toBe(addDays(T, 1));
    expect(s.introduced).toBe(T);
  });
  it('lapse → box 1 and lapses++', () => {
    const s = scheduleAfterSession({ ...s0, box: 4, lapses: 1 }, true, T);
    expect(s.box).toBe(1);
    expect(s.lapses).toBe(2);
    expect(s.due).toBe(addDays(T, 1));
  });
  it('promotes with expanding gaps 1,3,7,14,30,60', () => {
    let s: CardState = { ...s0, box: 1 };
    const dues: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = scheduleAfterSession(s, false, T);
      dues.push(s.box);
      expect(s.due).toBe(addDays(T, GAP[s.box]));
    }
    expect(dues).toEqual([2, 3, 4, 5, 6, 6]);
  });
  it('compresses to the exam eve', () => {
    const exam = addDays(T, 5);
    const s = scheduleAfterSession({ ...s0, box: 3 }, false, T, exam); // would be +14
    expect(s.due).toBe(addDays(exam, -1));
    const t2 = addDays(exam, -1);
    const s2 = scheduleAfterSession({ ...s0, box: 3 }, false, t2, exam);
    expect(s2.due).toBe(exam); // max(tomorrow, eve)
  });
  it('on exam eve every card is due; on exam day only recent lapses', () => {
    const exam = addDays(T, 1);
    const fresh = { ...s0, box: 5, due: addDays(T, 40) };
    expect(dueReason(fresh, T, exam)).toBe('exam-eve');
    expect(isDue({ ...fresh, lastReviewed: T }, T, exam)).toBe(false); // already relearned tonight
    const examDay = exam;
    expect(isDue({ ...fresh, lastReviewed: T }, examDay, exam)).toBe(false);
    expect(isDue({ ...fresh, lastLapse: addDays(examDay, -2), lastReviewed: T }, examDay, exam)).toBe(true);
    expect(isDue({ ...fresh, lastLapse: addDays(examDay, -5) }, examDay, exam)).toBe(false);
  });
  it('normal due rule', () => {
    expect(isDue({ ...s0, box: 2, due: T }, T)).toBe(true);
    expect(isDue({ ...s0, box: 2, due: addDays(T, 1) }, T)).toBe(false);
    expect(isDue(s0, T)).toBe(false); // new cards are not "due"
  });
});

describe('learn session', () => {
  const opts = { mcFirst: true, activeSize: 7, answerWith: 'term' as const };
  it('a new card needs MC + 2 typed recalls', () => {
    let s = startSession(['a'], {}, opts);
    expect(current(s)!.stage).toBe('mc');
    s = answerMc(s, true);
    expect(current(s)!.stage).toBe('typed');
    s = answerTyped(s, true);
    expect(isFinished(s)).toBe(false);
    expect(current(s)!.need).toBe(1);
    s = answerTyped(s, true);
    expect(isFinished(s)).toBe(true);
  });
  it('a review card needs 1 typed recall', () => {
    let s = startSession(['a'], { a: { ...newState('p', 'a', T), box: 2 } }, opts);
    expect(current(s)!.stage).toBe('typed');
    s = answerTyped(s, true);
    expect(isFinished(s)).toBe(true);
  });
  it('a miss requeues the card 3–5 later and resets need', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const st = Object.fromEntries(ids.map((i) => [i, { ...newState('p', i, T), box: 2 }]));
    let s = startSession(ids, st, opts);
    s = answerTyped(s, false, seq([0])); // randIn(3,5) → 3
    expect(s.queue.indexOf('a')).toBe(3);
    expect(s.cards.a.need).toBe(1);
    expect(s.cards.a.firstTry).toBe('wrong');
    // new card: right once, then wrong → need stays ≥ 1; first typed miss → need 2
    let n = startSession(['x', 'y'], {}, { ...opts, mcFirst: false });
    n = answerTyped(n, false, seq([0]));
    expect(n.cards.x.need).toBe(2);
  });
  it('MC miss requeues 2–4 later and stays at mc; MC never counts toward need', () => {
    let s = startSession(['a', 'b', 'c', 'd', 'e'], {}, opts);
    s = answerMc(s, false, seq([0.99]));
    expect(s.cards.a.stage).toBe('mc');
    expect(s.queue.indexOf('a')).toBe(4);
    expect(s.cards.a.need).toBe(2);
  });
  it('refills the active set from the pool', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `c${i}`);
    const st = Object.fromEntries(ids.map((i) => [i, { ...newState('p', i, T), box: 1 }]));
    let s = startSession(ids, st, opts);
    expect(s.queue).toHaveLength(7);
    s = answerTyped(s, true);
    expect(s.queue).toHaveLength(7);
    expect(s.queue).toContain('c7');
    expect(s.doneCount).toBe(1);
  });
  it('outcome: finished cards scheduled, lapses counted, quitting keeps untouched states', () => {
    const st: Record<string, CardState> = {
      a: { ...newState('p', 'a', T), box: 3, due: T },
      b: { ...newState('p', 'b', T), box: 3, due: T },
      c: { ...newState('p', 'c', T), box: 3, due: T },
    };
    let s = startSession(['a', 'b', 'c'], st, opts);
    s = answerTyped(s, true); // a done
    s = answerTyped(s, false, seq([0])); // b missed, requeued
    // quit now
    const out = sessionOutcome(s, st, (id) => newState('p', id, T), T);
    const byId = Object.fromEntries(out.updates.map((u) => [u.cardId, u]));
    expect(byId.a.box).toBe(4);
    expect(byId.b.box).toBe(1); // a recorded miss still counts as a lapse
    expect(byId.b.lapses).toBe(1);
    expect(byId.c).toBeUndefined(); // untouched: keeps old state
  });
  it('skipMc moves a card with no distractors straight to typing', () => {
    let s = startSession(['a'], {}, opts);
    s = skipMc(s);
    expect(current(s)!.stage).toBe('typed');
  });
  it('"both" alternates direction; Q cards always use the term', () => {
    const s = startSession(['a', 'b', 'q'], {}, { ...opts, answerWith: 'both', termOnly: new Set(['q']) });
    expect(s.cards.a.dir).toBe('term');
    expect(s.cards.b.dir).toBe('definition');
    expect(s.cards.q.dir).toBe('term');
  });
});

describe('distractors', () => {
  const cards: Card[] = [
    { id: '1', lesson: 'L', kind: 'D', term: 'Katipunan (KKK)', prompt: 'x' },
    { id: '2', lesson: 'L', kind: 'D', term: 'Katipunan', prompt: 'y' },
    { id: '3', lesson: 'L', kind: 'D', term: 'KKK', prompt: 'z' },
    { id: '4', lesson: 'L', kind: 'D', term: 'La Liga Filipina', prompt: 'w' },
    { id: '5', lesson: 'L', kind: 'D', term: 'Kartilya', prompt: 'v' },
    { id: '6', lesson: 'M', kind: 'D', term: 'Tanaga', prompt: 'u' },
    { id: '7', lesson: 'L', kind: 'D', term: 'Katipunann', prompt: 't' },
  ];
  it('never picks the answer, an accepted variant, a substring or a near-duplicate', () => {
    for (let k = 0; k < 30; k++) {
      const d = pickDistractors(cards[0], cards);
      const n = d.map(normalize);
      expect(n).not.toContain('katipunan');
      expect(n).not.toContain('kkk');
      expect(n).not.toContain('katipunann');
      expect(new Set(n).size).toBe(n.length);
      expect(d).toHaveLength(3);
    }
  });
  it('prefers the same lesson and fills from others', () => {
    const d = pickDistractors(cards[0], cards, 3, seq([0.1, 0.5, 0.9]));
    expect(d).toContain('La Liga Filipina');
    expect(d).toContain('Kartilya');
    expect(d).toContain('Tanaga');
  });
  it('options include the answer once', () => {
    const o = buildOptions(cards[3], cards);
    expect(o.filter((x) => x === 'La Liga Filipina')).toHaveLength(1);
    expect(o.length).toBe(4);
    expect(buildOptions(cards[0], [cards[0]])).toEqual([]);
  });
});

describe('blurt matching (Filipino sample)', () => {
  const l1 = pack.lessons[0];
  const facts = buildFacts(l1, pack.cards);
  it('builds facts from defs, tables and unlinked cards without duplicates', () => {
    expect(facts.filter((f) => f.source === 'defs')).toHaveLength(2);
    expect(facts.filter((f) => f.source === 'table')).toHaveLength(2);
    // Bonifacio is linked to the table row; Santo Niño is a card-only fact
    expect(facts.filter((f) => f.source === 'card').map((f) => f.term)).toEqual(['Señor Santo Niño']);
    expect(facts.find((f) => f.term.startsWith('Katipunan'))!.cardIds).toHaveLength(1);
  });
  it('grades recalled / partial / missed', () => {
    const text =
      'Ang KKK ay isang lihim na samahan na itinatag para makamit ang kalayaan sa Espanya. ' +
      'Sa Tejeros nagkaroon ng pulong. Si Bonifacio ang supremo.';
    const r = checkBlurt(text, facts, pack.cards);
    const g = (t: string) => r.find((x) => x.fact.term.startsWith(t))!.grade;
    expect(g('Katipunan')).toBe('recalled');
    expect(g('Tejeros')).toBe('partial');
    expect(g('Andrés')).toBe('recalled');
    expect(g('Señor')).toBe('missed');
    expect(g('Emilio Jacinto')).toBe('missed');
    const sorted = sortResults(r);
    expect(sorted[0].grade).toBe('missed');
    expect(blurtScore(r).recalled).toBe(2);
  });
});

describe('plan', () => {
  const rec: PackRecord = { id: pack.id, title: pack.title, subject: '', created: '', importedAt: 1, updatedAt: 1, data: pack };
  it('fresh pack → first-pass plan (read + new cards), capped', () => {
    const p = buildPlan({ packs: [{ pack: rec, states: new Map(), lessonStates: new Map() }], today: T, newPerDay: 5, mcFirst: true, logsToday: [] });
    const items = p.packs[0].items;
    expect(items.map((i) => i.kind)).toEqual(['read', 'new', 'read', 'new']);
    expect(items[1].count).toBe(4);
    expect(items[3].count).toBe(1); // cap of 5 total
  });
  it('due cards → blurt then learn; exam tomorrow flags the banner', () => {
    const states = new Map(pack.cards.map((c) => [c.id, { ...newState(pack.id, c.id, T), box: 2, due: T }]));
    const p = buildPlan({ packs: [{ pack: { ...rec, examDate: addDays(T, 1) }, states, lessonStates: new Map() }], today: T, newPerDay: 25, mcFirst: true, logsToday: [] });
    expect(p.packs[0].examTomorrow).toBe(true);
    expect(p.packs[0].items.map((i) => i.kind)).toEqual(['blurt', 'blurt', 'learn', 'learn']);
    expect(p.packs[0].items[2].count).toBe(4);
  });
  it('nothing due → all done with a next review date', () => {
    const states = new Map(pack.cards.map((c) => [c.id, { ...newState(pack.id, c.id, T), box: 2, due: addDays(T, 3), introduced: '2026-11-01' }]));
    const p = buildPlan({ packs: [{ pack: rec, states, lessonStates: new Map() }], today: T, newPerDay: 25, mcFirst: true, logsToday: [] });
    expect(p.allDone).toBe(true);
    expect(p.nextReview).toBe(addDays(T, 3));
  });
  it('streak counts consecutive days', () => {
    expect(streak([T, addDays(T, -1), addDays(T, -2), addDays(T, -4)], T)).toBe(3);
    expect(streak([addDays(T, -1)], T)).toBe(1);
    expect(streak([], T)).toBe(0);
  });
});

describe('defs linking and search', () => {
  it('links defs items to cards by term or prompt', () => {
    const d = lessonDefs(pack.lessons[0], pack.cards);
    expect(d.every((x) => x.cardId)).toBe(true);
  });
  it('search is accent-insensitive', () => {
    const rec: PackRecord = { id: pack.id, title: pack.title, subject: '', created: '', importedAt: 1, updatedAt: 1, data: pack };
    const hits = search([rec], 'senor santo nino');
    expect(hits.some((h) => h.kind === 'card')).toBe(true);
    expect(search([rec], 'andres').length).toBeGreaterThan(0);
  });
});
