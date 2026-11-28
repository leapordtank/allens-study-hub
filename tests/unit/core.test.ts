import { describe, expect, it } from 'vitest';
import { normalize, tokens } from '../../src/core/normalize';
import { fuzzyEq, damerau, looseEq } from '../../src/core/fuzzy';
import { accepted, gradeShort, gradeLong } from '../../src/core/grade';
import { splitIdeaUnits, gradeIdeaUnits } from '../../src/core/ideaUnits';
import { parseMarkup, stripMarkup } from '../../src/core/markup';
import { cardId, sha1Hex } from '../../src/core/ids';
import { addDays, daysBetween } from '../../src/core/dates';
import { headingCount } from '../../src/core/blocks';
import { createHash } from 'node:crypto';

describe('normalize', () => {
  it('strips accents including ñ and é', () => {
    expect(normalize('Señor Andrés')).toBe('senor andres');
    expect(normalize('ÑAÑO')).toBe('nano');
  });
  it('turns dashes and slashes into spaces', () => {
    expect(normalize('Lam-ang — epiko/tula – ito')).toBe('lam ang epiko tula ito');
  });
  it('removes markup characters and punctuation, keeps internal apostrophes', () => {
    expect(normalize('**Bold** __under__ *it*!')).toBe('bold under it');
    expect(normalize("Children’s ‘book’, (1897).")).toBe("children's book 1897");
  });
  it('collapses whitespace', () => {
    expect(normalize('  a   b \n c ')).toBe('a b c');
    expect(tokens('')).toEqual([]);
  });
});

describe('fuzzyEq', () => {
  it('uses length-based thresholds', () => {
    expect(fuzzyEq('kkk', 'kkk')).toBe(true);
    expect(fuzzyEq('kkk', 'kkl')).toBe(false); // ≤3 letters: exact
    expect(fuzzyEq('tula', 'tulo')).toBe(true); // 4–7: 1
    expect(fuzzyEq('tula', 'tali')).toBe(false);
    expect(fuzzyEq('convention', 'convension')).toBe(true); // ≥8: 2
    expect(fuzzyEq('convention', 'conventoinx')).toBe(true);
    expect(fuzzyEq('convention', 'cnvnsion')).toBe(false);
  });
  it('counts a transposition as one edit', () => {
    expect(damerau('tejeros', 'tejeors')).toBe(1);
  });
  it('requires numbers to match exactly', () => {
    expect(fuzzyEq('1897', '1898')).toBe(false);
    expect(fuzzyEq('1897', '1897')).toBe(true);
  });
  it('looseEq handles rough Filipino affixes', () => {
    expect(looseEq('nagtatag', 'tagapagtatag')).toBe(true);
    expect(looseEq('itinatag', 'itinatag')).toBe(true);
    expect(looseEq('bata', 'batas')).toBe(true); // fuzzy
    expect(looseEq('kalayaan', 'kasaysayan')).toBe(false);
  });
});

describe('gradeShort', () => {
  const tej = { term: 'Tejeros Convention (1897)' };
  it('accepts parentheses variants and typos', () => {
    expect(gradeShort('tejeros convention', tej).correct).toBe(true);
    expect(gradeShort('Tejeros Convention 1897', tej).correct).toBe(true);
    expect(gradeShort('tejeros convension', tej).correct).toBe(true);
    expect(gradeShort('1897', tej).correct).toBe(true); // a year inside parentheses
  });
  it('accepts an acronym inside parentheses', () => {
    expect(gradeShort('KKK', { term: 'Katipunan (KKK)' }).correct).toBe(true);
    expect(gradeShort('katipunan', { term: 'Katipunan (KKK)' }).correct).toBe(true);
    expect(accepted({ term: 'Katipunan (KKK)' })).toContain('KKK');
  });
  it('drops leading Si / Ang / the on both sides', () => {
    expect(gradeShort('Si Andres Bonifacio', { term: 'Andrés Bonifacio' }).correct).toBe(true);
    expect(gradeShort('ang katipunan', { term: 'Katipunan' }).correct).toBe(true);
    expect(gradeShort('Katipunan', { term: 'Ang Katipunan' }).correct).toBe(true);
    expect(gradeShort('the epic', { term: 'Epic' }).correct).toBe(true);
  });
  it('accepts alternatives split by " / " or " o " and alts', () => {
    expect(gradeShort('awit', { term: 'Awit / Korido' }).correct).toBe(true);
    expect(gradeShort('korido', { term: 'Awit o Korido' }).correct).toBe(true);
    expect(gradeShort('supremo', { term: 'Andrés Bonifacio', alts: ['Supremo'] }).correct).toBe(true);
  });
  it('rejects a different term and flags close misses', () => {
    expect(gradeShort('Emilio Aguinaldo', { term: 'Andrés Bonifacio' }).correct).toBe(false);
    expect(gradeShort('Biak na Bato', tej).correct).toBe(false);
    expect(gradeShort('', tej).correct).toBe(false);
    const r = gradeShort('tejero convenshun', tej);
    expect(r.correct).toBe(false);
    expect(r.close).toBe(true);
  });
  it('ñ and accents never matter', () => {
    expect(gradeShort('senor santo nino', { term: 'Señor Santo Niño' }).correct).toBe(true);
  });
});

describe('idea units', () => {
  const def = 'Lihim na samahang itinatag ni Bonifacio, upang makamit ang kalayaan mula sa Espanya at magkaisa ang mga Pilipino';
  it('splits on commas and conjunctions and merges tiny units', () => {
    const u = splitIdeaUnits(def);
    expect(u.length).toBe(3);
    expect(u[0]).toContain('Lihim na samahang');
    expect(u[2]).toContain('magkaisa');
    // a unit with < 2 content words gets merged into a neighbour
    expect(splitIdeaUnits('Tula, maikli at may apat na taludtod')).toEqual(['Tula maikli', 'may apat na taludtod']);
  });
  it('does not split inside parentheses', () => {
    expect(splitIdeaUnits('Isang pulong (sa Tejeros, Cavite) ng mga rebolusyonaryo')).toHaveLength(1);
  });
  it('reports a missing unit', () => {
    const r = gradeIdeaUnits('lihim na samahan itinatag ni bonifacio upang makamit ang kalayaan mula sa espanya', def);
    expect(r.correct).toBe(false);
    expect(r.units.filter((x) => !x.present)).toHaveLength(1);
    expect(r.close).toBe(false); // 2 of 3 = 67%
  });
  it('accepts a correct answer in a different word order', () => {
    const r = gradeLong('magkaisa ang mga Pilipino at makamit ang kalayaan mula sa Espanya; samahang lihim na itinatag ni Bonifacio', def);
    expect(r.correct).toBe(true);
    expect(r.units.every((x) => x.present)).toBe(true);
  });
});

describe('markup', () => {
  it('parses nested bold/underline/italic', () => {
    const segs = parseMarkup('a **__b__** *c*');
    expect(segs).toEqual([
      { text: 'a ', b: false, u: false, i: false },
      { text: 'b', b: true, u: true, i: false },
      { text: ' ', b: false, u: false, i: false },
      { text: 'c', b: false, u: false, i: true },
    ]);
  });
  it('leaves unpaired markers as text', () => {
    expect(stripMarkup('* note here')).toBe('* note here');
    expect(stripMarkup('5 * 3 = 15')).toBe('5 * 3 = 15');
  });
});

describe('ids and dates', () => {
  it('sha1 matches node crypto, ids are 12 chars', () => {
    for (const s of ['', 'abc', 'D|Señor|Imahe ñ é', 'x'.repeat(200)]) {
      expect(sha1Hex(s)).toBe(createHash('sha1').update(s, 'utf8').digest('hex'));
    }
    expect(cardId('D', 'a', 'b')).toHaveLength(12);
  });
  it('date math crosses months and DST-safe', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
  it('reads counted headings', () => {
    expect(headingCount('Mga Uri ng Tula (4)')).toBe(4);
    expect(headingCount('Parts (3):')).toBe(3);
    expect(headingCount('No count')).toBeNull();
  });
});
