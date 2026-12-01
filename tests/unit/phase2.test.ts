import { describe, expect, it } from 'vitest';
import { autoHighlights, blankAll, cleanHighlight, filterHighlights, highlightSegments, toggleHighlight } from '../../src/core/highlights';
import { normalize } from '../../src/core/normalize';

describe('Phase 2: green words', () => {
  it('numbers with decimals, units and exponents stay one token (B07)', () => {
    expect(normalize('7.0')).toBe('7.0');
    expect(normalize('pH of 7.0.')).toBe('ph of 7.0');
    const segs = highlightSegments('Neutral pH is 7.0 at 25°C.', ['7.0', '25°C']);
    expect(segs.filter((s) => s.hl).map((s) => s.text)).toEqual(['7.0', '25°C']);
    expect(blankAll('pH is 7.0 here', ['7.0'])).toBe('pH is ____ here');
    expect(autoHighlights({ term: 'Neutral', prompt: 'A solution with a pH of 7.0 at 25°C' })).toContain('7.0');
  });
  it('the longer phrase wins when two start at the same word (B11)', () => {
    const segs = highlightSegments('The Calvin cycle makes sugar', ['Calvin', 'Calvin cycle']);
    expect(segs.find((s) => s.hl)!.text).toBe('Calvin cycle');
  });
  it('generic words are not auto-picked; the fallback tries the next word (B09, B10)', () => {
    const hl = autoHighlights({ term: 'photosynthesis', prompt: 'the different substance that produces photosynthesis energy' });
    expect(hl).not.toContain('different');
    expect(hl).not.toContain('substance');
    expect(hl.slice(1).length).toBeGreaterThan(0);
  });
  it('no trailing sentence punctuation in green words (B14)', () => {
    expect(cleanHighlight('daughter cells.')).toBe('daughter cells');
    expect(cleanHighlight('(KKK)')).toBe('(KKK)');
    expect(toggleHighlight([], 'daughter cells.')).toEqual(['daughter cells']);
    expect(filterHighlights(['daughter cells.'], { term: 'Mitosis', prompt: 'makes two daughter cells.' })).toEqual(['daughter cells']);
  });
});

describe('Phase 2: Blurt checks each sentence on its own (B40)', async () => {
  const { checkBlurt } = await import('../../src/core/blurt');
  const f = (id: string, term: string, def: string) => ({ id, term, def, cardIds: [], source: 'defs' as const });
  const facts = [
    f('a', 'Lysosome', 'cell part that breaks down waste with enzymes'),
    f('b', 'Ribosome', 'cell part that makes proteins'),
    f('c', 'Nucleus', 'cell part that holds the DNA'),
    f('d', 'Mitochondria', 'cell part that makes energy'),
  ];
  it('words spread over unrelated sentences give no credit to an unmentioned card', () => {
    const r = checkBlurt('Ribosome makes proteins.\nThe nucleus holds DNA.\nWaste is bad.\nEnzymes are cool.', facts, []);
    expect(r.find((x) => x.fact.id === 'a')!.grade).toBe('missed');
    expect(r.find((x) => x.fact.id === 'b')!.grade).toBe('recalled');
  });
});

describe('Phase 2: answers, hints, distractor kinds', async () => {
  const { answerShape } = await import('../../src/core/defcards');
  const { hintMask, buildFill } = await import('../../src/core/questions');
  const { accepted } = await import('../../src/core/grade');
  it('answer kinds (B29)', () => {
    expect(answerShape('1892')).toBe('year');
    expect(answerShape('7.0')).toBe('number');
    expect(answerShape('Emilio Aguinaldo')).toBe('proper');
    expect(answerShape('lihim')).toBe('short');
    expect(answerShape('a secret society of many people')).toBe('phrase');
  });
  it('hint shows the first letter, not a bracket; fill answer has no brackets (B23)', () => {
    expect(hintMask('(KKK)')).toBe('(K__)');
    const q = buildFill({ id: 'x', lesson: 'l', kind: 'D', term: 'Samahan', prompt: 'Ang (KKK) ay lihim.' }, '(KKK)');
    expect(q?.answer).toBe('KKK');
  });
  it('Also accept answers get the same variants as the term (B21)', () => {
    const a = accepted({ term: 'Katipunan', alts: ['Kataastaasang Katipunan (KKK)'] });
    expect(a).toContain('KKK');
    expect(a).toContain('Kataastaasang Katipunan');
  });
});
