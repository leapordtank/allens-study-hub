// Answer-hiding property test: for every card in the fixtures and samples, in both card styles and
// every question type, no answer (or accepted spelling) may be visible before answering.
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Card, ReviewPack } from '../../src/types';
import { buildFill, buildFlip, buildMatch, buildMc, buildTf, buildType, hintMask } from '../../src/core/questions';
import {
  blankHints,
  blankPassageText,
  buildDefFlip,
  buildDefMatch,
  buildDefMc,
  buildDefTf,
  buildDefType,
  buildPassage,
  chooseBlanks,
  gradeBlanks,
  blankCount,
} from '../../src/core/defcards';
import { answersOf, leaks, visibleStrings } from '../../src/core/audit';
import { autoHighlights, answerVariants, blankAll, blankNumbered, defaultHighlights, filterHighlights, boldWordsIn } from '../../src/core/highlights';
import { lessonDefs, blockText } from '../../src/core/blocks';
import { findPassage } from '../../src/apps/Learn/explain';
import { stripMarkup } from '../../src/core/markup';

function loadPacks(): { name: string; pack: ReviewPack }[] {
  const out = [{ name: 'mini', pack: JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack }];
  if (existsSync('samples'))
    for (const f of readdirSync('samples').filter((x) => x.endsWith('.reviewpack.json'))) out.push({ name: f, pack: JSON.parse(readFileSync(`samples/${f}`, 'utf8')) });
  return out;
}

function markupOfDef(pack: ReviewPack, card: Card): string | undefined {
  const lesson = pack.lessons.find((l) => l.id === card.lesson);
  const d = lesson ? lessonDefs(lesson, pack.cards).find((x) => x.cardId === card.id) : undefined;
  return d?.def.map((b) => ('text' in b ? String(b.text) : '')).join(' ');
}

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('blankAll', () => {
  it('blanks every occurrence and every accepted spelling, ignoring case and accents', () => {
    expect(blankAll('Ang Katipunan (KKK) ay itinatag. Ang KKK ay lihim. katipunan!', [{ answer: 'Katipunan (KKK)' }])).toBe('Ang ____ ay itinatag. Ang ____ ay lihim. ____!');
    expect(blankAll('Si Andrés at si ANDRES', ['Andres'])).toBe('Si ____ at si ____');
    expect(blankAll('Awit at korido ay tula', ['Awit / Korido'])).toBe('____ at ____ ay tula');
    expect(blankAll('noong 1897 sa Tejeros', ['Tejeros Convention (1897)'])).toBe('noong ____ sa Tejeros');
    expect(blankAll('ang Supremo', [{ answer: 'Bonifacio', alts: ['Supremo'] }])).toBe('ang ____');
    expect(blankAll('Katipunan', ['Kati'])).toBe('Katipunan'); // whole words only
  });
  it('numbers blanks and merges overlapping answers', () => {
    expect(blankNumbered('Si Emilio Aguinaldo ang pangulo', ['Emilio Aguinaldo', 'pangulo'])).toBe('Si [1] ____ ang [2] ____');
    expect(blankNumbered('Si Emilio Aguinaldo', ['Aguinaldo', 'Emilio Aguinaldo'])).toBe('Si [1] ____');
  });
  it('variants', () => {
    expect(answerVariants('Katipunan (KKK)')).toEqual(['Katipunan (KKK)', 'Katipunan', 'KKK']);
  });
});

describe('highlights', () => {
  it('bold phrases stay whole', () => {
    expect(boldWordsIn('Pulong ng **Emilio Aguinaldo** at **ang pangulo,**')).toEqual(['Emilio Aguinaldo', 'ang pangulo']);
  });
  it('import keeps only highlights found in the term or prompt (1–4 words)', () => {
    const card = { term: 'Katipunan', prompt: 'Lihim na samahan laban sa Espanya.' };
    expect(filterHighlights(['espanya', 'Lihim na samahan', 'Mexico', 'a b c d e', 'Katipunan', 42], card)).toEqual(['espanya', 'Lihim na samahan', 'Katipunan']);
  });
  it('defaults: pack highlights → term inside the prompt (cloze) → bold phrases of the linked definition → none', () => {
    expect(defaultHighlights({ term: 'X', prompt: 'Y z', highlights: ['z'] })).toEqual(['z']);
    expect(defaultHighlights({ term: 'Katipunan (KKK)', prompt: 'Ang Katipunan ay lihim.' })).toEqual(['Katipunan']);
    expect(defaultHighlights({ term: 'Tejeros', prompt: 'Pulong ni Emilio Aguinaldo.' }, 'Pulong ni **Emilio Aguinaldo**.')).toEqual(['Emilio Aguinaldo']);
    expect(defaultHighlights({ term: 'Tejeros', prompt: 'Pulong.' })).toEqual([]);
  });
});

describe('progressive blanking and grading', () => {
  it('counts blanks by box and rotates them', () => {
    expect(blankCount(0, 3)).toBe(1);
    expect(blankCount(2, 3)).toBe(2);
    expect(blankCount(3, 5)).toBe(3);
    expect(blankCount(5, 1)).toBe(1);
    const hl = ['a', 'b', 'c'];
    expect(chooseBlanks(hl, 0, 0)).toEqual(['a']);
    expect(chooseBlanks(hl, 0, 1)).toEqual(['b']);
    expect(chooseBlanks(hl, 1, 2)).toEqual(['c', 'a']);
    expect(chooseBlanks(hl, 4, 0)).toEqual(['a', 'b', 'c']);
  });
  it('grades several blanks separately with fuzzy, any-order words', () => {
    const card: Card = { id: 'x', lesson: 'L', kind: 'D', term: 'Tejeros Convention', prompt: 'Pulong kung saan nahalal si Emilio Aguinaldo bilang pangulo.' };
    const p = buildPassage(card, ['Emilio Aguinaldo', 'pangulo'], ['Emilio Aguinaldo', 'pangulo']);
    expect(p.text).toBe('Pulong kung saan nahalal si [1] ____ bilang [2] ____.');
    expect(p.label).toBe('Tejeros Convention');
    expect(gradeBlanks(['aguinaldo emilio', 'panglo'], p.blanks)).toEqual([true, true]);
    expect(gradeBlanks(['Bonifacio', 'pangulo'], p.blanks)).toEqual([false, true]);
  });
  it('a term that is a highlight is not shown as a label; its alts count', () => {
    const card: Card = { id: 'k', lesson: 'L', kind: 'D', term: 'Katipunan (KKK)', prompt: 'Ang Katipunan ay lihim na samahan.' };
    const p = buildPassage(card, ['Katipunan'], ['Katipunan']);
    expect(p.label).toBeNull();
    expect(p.text).toBe('Ang [1] ____ ay lihim na samahan.');
    expect(gradeBlanks(['KKK'], p.blanks)).toEqual([true]);
  });
});

describe.each(loadPacks())('answer-hiding audit: $name', ({ pack }) => {
  const cards = pack.cards;
  const hlCache = new Map<string, string[]>();
  // definition style: the pack's/default highlights, plus automatic ones to stress-test every card
  const hlOf = (c: Card): string[] => {
    if (!hlCache.has(c.id)) {
      const d = defaultHighlights(c, markupOfDef(pack, c));
      hlCache.set(c.id, d.length ? d : filterHighlights(autoHighlights(c).slice(1), c));
    }
    return hlCache.get(c.id)!;
  };
  const bad: string[] = [];
  const check = (label: string, q: Parameters<typeof visibleStrings>[0] | null, alts: string[] = [], extra: string[] = []) => {
    if (!q) return;
    const l = leaks(visibleStrings(q, extra), answersOf(q, alts));
    if (l.length) bad.push(`${label}: "${l[0].answer}" visible in "${l[0].text.slice(0, 80)}"`);
  };

  it('term style: mc, typing, flip, true/false, match, fill, explain, hint', () => {
    for (const c of cards) {
      const alts = c.alts ?? [];
      for (let k = 0; k < 4; k++) check(`mc ${c.term}`, buildMc(c, cards, 'term', seq([k / 4, 0.3, 0.7])), alts);
      const t = buildType(c, 'term');
      const explain = findPassage(pack, c);
      check(`type ${c.term}`, t, alts, [hintMask(t.answer).replace(/^\S/, ''), explain ? blankAll(explain.text, [{ answer: stripMarkup(c.term), alts }]) : '']);
      check(`flip ${c.term}`, buildFlip(c, 'term'), alts);
      for (let k = 0; k < 4; k++) check(`tf ${c.term}`, buildTf(c, cards, seq([k / 4])), alts);
      for (const h of filterHighlights(autoHighlights(c).slice(1), c)) check(`fill ${c.term}`, buildFill(c, h));
    }
    const byLesson = new Map<string, Card[]>();
    cards.forEach((c) => byLesson.set(c.lesson, [...(byLesson.get(c.lesson) ?? []), c]));
    for (const group of byLesson.values()) for (let i = 0; i + 4 <= group.length; i += 2) check('match', buildMatch(group.slice(i, i + 5)));
    expect(bad).toEqual([]);
  });

  it('definition style: every box, every rotation, every question type, explain and hints', () => {
    for (const c of cards) {
      const hl = hlOf(c);
      if (!hl.length) continue;
      for (const box of [0, 1, 2, 3, 5]) {
        for (let seen = 0; seen < Math.max(1, hl.length); seen++) {
          const p = buildPassage(c, hl, chooseBlanks(hl, box, seen));
          const explain = findPassage(pack, c);
          const extra = [explain ? blankPassageText(explain.text, p.blanks) : '', ...blankHints(p.blanks).map((h) => h.replace(/^\S/, ''))];
          check(`dtype ${c.term}`, buildDefType(p), [], extra);
          check(`dflip ${c.term}`, buildDefFlip(c, p));
          for (let k = 0; k < 3; k++) {
            check(`dmc ${c.term}`, buildDefMc(c, p, cards, hlOf, seq([k / 3, 0.5])));
            check(`dtf ${c.term}`, buildDefTf(c, p, cards, hlOf, seq([k / 3, 0.2])));
          }
        }
      }
    }
    const byLesson = new Map<string, Card[]>();
    cards.forEach((c) => byLesson.set(c.lesson, [...(byLesson.get(c.lesson) ?? []), c]));
    for (const group of byLesson.values()) for (let i = 0; i < group.length; i += 3) check('dmatch', buildDefMatch(group.slice(i, i + 5), hlOf));
    expect(bad).toEqual([]);
  });

  it('hideAllGreen: no green word of the card is visible in any question, hint, label or explain', () => {
    const bad2: string[] = [];
    const seeAll = (label: string, q: Parameters<typeof visibleStrings>[0] | null, all: string[], extra: string[] = []) => {
      if (!q) return;
      const specs = all.map((answer) => ({ answer }));
      // the tested option of a multiple-choice question is allowed in the options (it is the answer)
      const l = leaks(visibleStrings(q, extra), specs);
      if (l.length) bad2.push(`${label}: "${l[0].answer}" visible in "${l[0].text.slice(0, 80)}"`);
    };
    for (const c of cards) {
      const hl = hlOf(c);
      if (!hl.length) continue;
      for (const hideTerm of [false, true]) {
        for (const box of [0, 1, 2, 3, 5]) {
          for (let seen = 0; seen < Math.max(2, hl.length); seen++) {
            const chosen = chooseBlanks(hl, box, seen, { all: true });
            expect(chosen.length).toBeGreaterThan(0);
            const p = buildPassage(c, hl, chosen, { hideTerm });
            const o = { hideAll: true, hideTerm };
            const every = chosen; // all green words (after the overlap rule)
            const explain = findPassage(pack, c);
            const extra = [explain ? blankPassageText(explain.text, p.blanks) : '', ...blankHints(p.blanks).map((h) => h.replace(/^\S/, ''))];
            seeAll(`dtype ${c.term}`, buildDefType(p), every, extra);
            seeAll(`dflip ${c.term}`, buildDefFlip(c, p), every);
            for (let k = 0; k < 3; k++) {
              const mc = buildDefMc(c, p, cards, hlOf, seq([k / 3, 0.5]), o);
              // options may contain the asked answer only
              if (mc) seeAll(`dmc ${c.term}`, { ...mc, options: mc.options.filter((x) => x !== mc.answer) }, every);
              seeAll(`dtf ${c.term}`, buildDefTf(c, p, cards, hlOf, seq([k / 3, 0.2]), o), every);
            }
          }
        }
      }
    }
    const byLesson = new Map<string, Card[]>();
    cards.forEach((c) => byLesson.set(c.lesson, [...(byLesson.get(c.lesson) ?? []), c]));
    for (const group of byLesson.values())
      for (let i = 0; i < group.length; i += 3) {
        const slice = group.slice(i, i + 5);
        const m = buildDefMatch(slice, hlOf, Math.random, { hideAll: true });
        if (!m) continue;
        const ids = new Set(m.pairs.map((x) => x.cardId));
        seeAll('dmatch', m, slice.filter((c) => ids.has(c.id)).flatMap(hlOf));
      }
    expect(bad2).toEqual([]);
  });

  it('multi-step multiple choice: every blank has its own choices and no hidden green word of the card is an option', () => {
    const bad3: string[] = [];
    for (const c of cards) {
      const hl = hlOf(c);
      if (hl.length < 2) continue;
      const p = buildPassage(c, hl, chooseBlanks(hl, 0, 0, { all: true }), { hideTerm: true });
      const q = buildDefMc(c, p, cards, hlOf, seq([0.3, 0.6]), { hideAll: true, hideTerm: true, multi: true });
      if (!q || !q.more) continue;
      expect(q.more.length).toBe(p.blanks.length - 1);
      const steps = [{ options: q.options, answer: q.answer }, ...q.more];
      steps.forEach((st, i) => {
        expect(st.options).toContain(st.answer);
        expect(st.answer).toBe(p.blanks[i].answer);
        const others = p.blanks.filter((_, k) => k !== i).map((b) => b.answer);
        for (const o of st.options) if (o !== st.answer && others.some((x) => leaks([o], [{ answer: x }]).length)) bad3.push(c.id + ': option ' + o + ' is another blank');
      });
      // the sentence itself hides every blank
      if (leaks(visibleStrings(q), answersOf(q)).length) bad3.push(c.id + ': passage leaks');
    }
    expect(bad3).toEqual([]);
  });

  it('every reviewer block text is searchable (sanity)', () => {
    expect(pack.lessons.every((l) => l.blocks.every((b) => typeof blockText(b) === 'string'))).toBe(true);
  });
});
