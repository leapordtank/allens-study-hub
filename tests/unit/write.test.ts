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
