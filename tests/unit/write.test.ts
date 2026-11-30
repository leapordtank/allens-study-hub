import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { ReviewPack } from '../../src/types';
import { packToRows, parseNotes, rowsToPack } from '../../src/editor/quick';
import { htmlToRows, rowsToHtml } from '../../src/editor/writeDoc';

const page = (html: string): HTMLElement => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d;
};
const mini = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack;

describe('Word-style page ⇄ rows', () => {
  it('pack → page → rows → pack changes nothing', () => {
    const rows = packToRows(mini);
    const back = htmlToRows(page(rowsToHtml(rows)), rows);
    const out = rowsToPack(mini, back).pack;
    expect(out.lessons.map((l) => l.title)).toEqual(mini.lessons.map((l) => l.title));
    expect(out.cards.map((c) => [c.id, c.term, c.prompt])).toEqual(mini.cards.map((c) => [c.id, c.term, c.prompt]));
  });
  it('typing "**Term** – meaning" makes a definition; a <mark> makes a green word', () => {
    const rows = htmlToRows(page('<h2>Aralin 1</h2><p><b>Katipunan</b> – lihim na samahan noong <mark>1892</mark></p><p>Isang tala lamang.</p><ul><li>isa</li><li>dalawa</li></ul>'), []);
    expect(rows.map((r) => r.kind)).toEqual(['lesson', 'def', 'p', 'li', 'li']);
    expect(rows[1]).toMatchObject({ term: 'Katipunan', text: 'lihim na samahan noong 1892', highlights: ['1892'] });
    const pack = rowsToPack({ ...mini, lessons: [], cards: [] }, rows).pack;
    expect(pack.cards[0]).toMatchObject({ term: 'Katipunan', highlights: ['1892'] });
  });
  it('a paragraph with a green word becomes a definition-only card', () => {
    const rows = htmlToRows(page('<h2>A</h2><p>Lihim na samahang itinatag noong <mark>1892</mark> sa Maynila.</p>'), []);
    expect(rows[1]).toMatchObject({ kind: 'def', term: '', highlights: ['1892'] });
  });
  it('rows keep their card through edits via data-id', () => {
    const rows = packToRows(mini);
    const el = page(rowsToHtml(rows));
    const p = el.querySelector('p[data-id]') as HTMLElement;
    const id = p.getAttribute('data-id');
    p.innerHTML = '<b>Bagong Termino</b> – bagong kahulugan na mahaba';
    const back = htmlToRows(el, rows);
    expect(back.find((r) => r.id === id)?.term).toBe('Bagong Termino');
  });
  it('plain parse still works for pasted notes', () => {
    expect(parseNotes({ text: 'Katipunan: lihim na samahan itinatag 1892' }).report.defs).toBe(1);
  });
});

describe('Page: removing a green mark removes the green word', () => {
  it('a definition whose <mark> was removed has no green words', () => {
    const rows = parseNotes({ text: 'Katipunan: lihim na samahang itinatag noong 1892' }).rows;
    const def = rows.find((r) => r.kind === 'def')!;
    def.highlights = ['1892'];
    const el = page(rowsToHtml(rows));
    expect(el.querySelectorAll('mark')).toHaveLength(1);
    el.querySelector('mark')!.replaceWith(document.createTextNode('1892')); // un-green in the page
    const back = htmlToRows(el, rows);
    expect(back.find((r) => r.kind === 'def')!.highlights).toBeUndefined();
  });
});

describe('green marks appear in place', () => {
  it('markWordsInPlace wraps whole words only, skips the bold term, and keeps the text', async () => {
    const { markWordsInPlace } = await import('../../src/editor/writeDoc');
    const root = document.createElement('div');
    root.innerHTML = '<p data-id="r1"><b>Katipunan</b> – lihim na samahang itinatag noong 1892 sa Katipunan</p>';
    markWordsInPlace(root, 'r1', ['samahang', '1892', 'Katipunan', 'tag']);
    const marks = Array.from(root.querySelectorAll('mark')).map((m) => m.textContent);
    expect(marks).toEqual(['samahang', '1892', 'Katipunan']); // the 2nd Katipunan (outside the bold term); "tag" is inside another word, so not marked
    expect(root.textContent).toBe('Katipunan – lihim na samahang itinatag noong 1892 sa Katipunan');
  });
});

describe('indented definitions (term with bullets under it)', () => {
  const html = '<h2>L</h2><p><b>Effective Communication</b></p><ul><li>needed for <mark>school</mark></li><li>needed for work</li></ul><p><b>Cohesion</b> – ties ideas:</p><ul><li>pronouns</li></ul><ul><li>plain list</li></ul>';
  it('a bold line plus a list becomes one definition with sub-bullets', () => {
    const rows = htmlToRows(page(html), []);
    const d = rows.filter((r) => r.kind === 'def');
    expect(d.length).toBe(2);
    expect(d[0].term).toBe('Effective Communication');
    expect(d[0].sub).toEqual(['needed for school', 'needed for work']);
    expect(d[0].highlights).toEqual(['school']);
    expect(d[1].term).toBe('Cohesion');
    expect(d[1].sub).toEqual(['pronouns']);
    expect(rows.some((r) => r.kind === 'li' || r.text === 'plain list')).toBe(true);
  });
  it('round-trips through the page', () => {
    const rows = htmlToRows(page(html), []);
    const back = htmlToRows(page(rowsToHtml(rows)), rows);
    expect(back.filter((r) => r.kind === 'def').map((r) => [r.term, r.sub])).toEqual(rows.filter((r) => r.kind === 'def').map((r) => [r.term, r.sub]));
  });
});
