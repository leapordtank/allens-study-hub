import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { ReviewPack } from '../../src/types';
import { coverStats, defTextOpts, segmentText, wordCount } from '../../src/core/cover';

const hidden = (m: string, o: Parameters<typeof segmentText>[1]) => segmentText(m, o).filter((s) => s.hide).map((s) => s.text);
const visible = (m: string, o: Parameters<typeof segmentText>[1]) => segmentText(m, o).filter((s) => !s.hide).map((s) => s.text).join('');

describe('segmentText', () => {
  it('level 1 hides every bold phrase and every extra green word', () => {
    expect(hidden('Ang **Katipunan** ay itinatag noong **1892** ni Bonifacio.', { level: 1 })).toEqual(['Katipunan', '1892']);
    expect(hidden('Ang Katipunan ay lihim na samahan.', { level: 1, extra: ['lihim na samahan'] })).toEqual(['lihim na samahan']);
  });
  it('level 1 leaves a paragraph with no bold untouched; level 2 picks key words for it', () => {
    const p = 'Si Emilio Aguinaldo ay nahalal noong 1897 sa Tejeros.';
    expect(hidden(p, { level: 1 })).toEqual([]);
    const l2 = hidden(p, { level: 2 });
    expect(l2.length).toBeGreaterThan(0);
    expect(l2.length).toBeLessThanOrEqual(3);
  });
  it('level 3 hides every sentence but keeps the spaces', () => {
    const t = 'Una ang lahat. Pangalawa ito! Ikatlo ba?';
    expect(hidden(t, { level: 3 })).toEqual(['Una ang lahat.', 'Pangalawa ito!', 'Ikatlo ba?']);
    expect(visible(t, { level: 3 }).trim()).toBe('');
  });
  it('blanks the term inside its own definition: every occurrence, accents and parentheses', () => {
    const o = defTextOpts('terms', 1, 'Katipunan (KKK)', { alts: ['KKK'] } as never)!;
    expect(hidden('Ang katipunan ay tinawag ding KKK; ang Katipunan ay lihim.', o)).toEqual(['katipunan', 'KKK', 'Katipunan']);
    expect(hidden('Señor Santo Niño', defTextOpts('terms', 1, 'Senor Santo Nino')!)).toEqual(['Señor Santo Niño']);
  });
  it('a hidden chip always has the text it hides (nothing is lost)', () => {
    const t = 'Ang **Katipunan** (KKK) ay itinatag noong 1892.';
    for (const level of [1, 2, 3] as const) expect(segmentText(t, { level }).map((s) => s.text).join('')).toBe('Ang Katipunan (KKK) ay itinatag noong 1892.');
  });
});

describe('coverStats', () => {
  const sample = existsSync('samples/PKLP_Term_Exam.reviewpack.json') ? (JSON.parse(readFileSync('samples/PKLP_Term_Exam.reviewpack.json', 'utf8')) as ReviewPack) : null;
  const mini = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack;
  for (const [name, pack] of [['mini', mini], ...(sample ? [['PKLP', sample] as const] : [])] as [string, ReviewPack][]) {
    it(`${name}: level 3 covers at least 95 % of body words, levels only grow`, () => {
      const at = (level: 1 | 2 | 3, side: 'terms' | 'keys' = 'terms') => coverStats(pack.lessons, pack.cards, { side, level });
      const [a, b, c] = [at(1), at(2), at(3)];
      expect(c.covered / c.words).toBeGreaterThanOrEqual(0.95);
      expect(b.covered).toBeGreaterThanOrEqual(a.covered);
      expect(c.covered).toBeGreaterThanOrEqual(b.covered);
      expect(a.words).toBe(c.words);
      expect(c.chips).toBeGreaterThan(0);
    });
  }
  it('terms mode: every defs term is a chip', () => {
    const defs = mini.lessons.flatMap((l) => l.blocks).filter((b) => b.type === 'defs').flatMap((b) => (b.type === 'defs' ? b.items : []));
    const terms = coverStats(mini.lessons, mini.cards, { side: 'terms', level: 1 });
    expect(terms.covered).toBeGreaterThanOrEqual(defs.reduce((n, d) => n + wordCount(d.term), 0));
  });
});

import { cardsForUnreached, coverageReport } from '../../src/core/coverage';
describe('coverage', () => {
  const mini = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack;
  it('cover reaches (almost) everything, Learn less; "make cards from these" raises Learn', () => {
    const r = coverageReport(mini);
    expect(r.coverPct).toBeGreaterThanOrEqual(95);
    expect(r.learnPct).toBeLessThanOrEqual(100);
    const made = cardsForUnreached(mini, r.unreached);
    const r2 = coverageReport({ ...mini, cards: [...mini.cards, ...made] });
    expect(r2.learnPct).toBeGreaterThanOrEqual(r.learnPct);
    for (const c of made) expect(c.term).toBe('');
  });
});
