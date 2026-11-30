import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { ReviewPack } from '../../src/types';
import { describeReport, newPackFromRows, packToRows, parseNotes, rowsToPack, splitDef, validateRows } from '../../src/editor/quick';
import { buildPassage, chooseBlanks } from '../../src/core/defcards';

const defsOf = (t: string, o = {}) => parseNotes({ text: t }, o).rows.filter((r) => r.kind === 'def').map((r) => [r.term, r.text]);

describe('splitDef: every definition line shape', () => {
  const D = 'lihim na samahang itinatag noong 1892';
  it.each([
    ['Katipunan: ' + D, 'Katipunan'],
    ['Katipunan - ' + D, 'Katipunan'],
    ['Katipunan – ' + D, 'Katipunan'],
    ['Katipunan — ' + D, 'Katipunan'],
    ['Katipunan = ' + D, 'Katipunan'],
    ['Katipunan\t' + D, 'Katipunan'],
    ['Ang Katipunan ay ' + D, 'Katipunan'],
    ['Si Andrés Bonifacio ay ang supremo ng Katipunan', 'Andrés Bonifacio'],
  ])('%s', (line, term) => expect(splitDef(line)?.term).toBe(term));
  it('does not split ordinary sentences with a colon late in them', () => {
    expect(splitDef('Maraming bagay ang dapat tandaan sa pag-aaral ng kasaysayan: lahat ito')).toBeNull();
  });
});

describe('parseNotes', () => {
  it('numbered definitions, lessons in ALL CAPS and ARALIN, counted lists', () => {
    const t = ['ARALIN 1: ANG KATIPUNAN', '', '1. Pampolitika - tungkol sa gobyerno at pamumuno ng bayan', 'Tejeros Convention: pulong kung saan nahalal si Aguinaldo', '', 'Mga Layunin (3):', '- Pampolitika', '- Moral', '- Sibiko', '', 'KABANATA 2', 'Tanaga', 'Maikling tula na may apat na taludtod at pitong pantig.'].join('\n');
    const { rows, report } = parseNotes({ text: t });
    expect(report.lessons).toBe(2);
    expect(report.defs).toBe(3);
    expect(report.lists).toBe(1);
    expect(defsOf(t).map((d) => d[0])).toEqual(['Pampolitika', 'Tejeros Convention', 'Tanaga']);
    const li = rows.filter((r) => r.kind === 'li');
    expect(li).toHaveLength(3);
    expect(li[0].listCount).toBe(true);
    expect(describeReport(report, [3])).toBe('3 definitions, 1 list of 3, 2 lessons');
  });
  it('a term on one line and its definition on the next', () => {
    expect(defsOf('Epiko\nMahabang tulang pasalaysay tungkol sa kabayanihan ng pangunahing tauhan.')).toEqual([['Epiko', 'Mahabang tulang pasalaysay tungkol sa kabayanihan ng pangunahing tauhan.']]);
  });
  it('Taglish and accents survive', () => {
    expect(defsOf('Señor Santo Niño - imaheng ibinigay ni Magellan kay Reyna Juana')[0][0]).toBe('Señor Santo Niño');
  });
  it('a paste with no definitions: every paragraph becomes a definition-only card with key words', () => {
    const { rows, report } = parseNotes({ text: 'Lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya.\n\nNilagdaan ang Kasunduan sa Biak-na-Bato noong 1897 nina Aguinaldo at Pedro Paterno.' });
    const defs = rows.filter((r) => r.kind === 'def');
    expect(report.termless).toBeGreaterThan(0);
    expect(defs.length).toBeGreaterThan(0);
    for (const d of defs.filter((x) => !x.term)) expect(d.highlights!.length).toBeGreaterThan(0);
  });
  it('lines that are not understood are listed, never lost', () => {
    const { report, rows } = parseNotes({ text: 'Katipunan: lihim na samahan itinatag 1892\nIsang mahabang pangungusap lamang ito na walang kahulugan para sa pag-aaral\n' });
    expect(report.unknown).toHaveLength(1);
    expect(rows.some((r) => r.kind === 'p')).toBe(true);
  });
  it('rich text (Google Docs) follows the same rules, bold is not required', () => {
    const html = '<h1>Aralin 1</h1><p><b>Katipunan</b> – lihim na samahang itinatag noong 1892</p><p>Tanaga – maikling tula na may apat na taludtod</p><ul><li>isa</li><li>dalawa</li></ul>';
    const { rows, report } = parseNotes({ html });
    expect(report.lessons).toBe(1);
    expect(report.defs).toBe(2);
    expect(rows.find((r) => r.kind === 'def')!.term).toBe('**Katipunan**');
    expect(rows.filter((r) => r.kind === 'li')).toHaveLength(2);
  });
});

describe('rows ↔ pack', () => {
  const mini = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack;
  const packs: [string, ReviewPack][] = [['mini', mini]];
  if (existsSync('samples/PKLP_Term_Exam.reviewpack.json')) packs.push(['PKLP', JSON.parse(readFileSync('samples/PKLP_Term_Exam.reviewpack.json', 'utf8'))]);
  it.each(packs)('%s: pack → rows → pack changes nothing (lessons, cards, images)', (_n, p) => {
    const back = rowsToPack(p, packToRows(p)).pack;
    expect(back.lessons).toEqual(p.lessons);
    expect(back.cards).toEqual(p.cards);
    expect(back.images).toEqual(p.images);
  });
  it('editing a definition keeps the card id (progress) and updates an untouched card', () => {
    const rows = packToRows(mini);
    const row = rows.find((r) => r.kind === 'def' && r.cardId)!;
    const id = row.cardId!;
    row.text = 'Isang bagong paglalarawan ng salita.';
    const { pack } = rowsToPack(mini, rows);
    const c = pack.cards.find((x) => x.id === id)!;
    expect(c.prompt).toBe('Isang bagong paglalarawan ng salita.');
  });
  it('deleting a definition row moves its card out (to the Recycle Bin)', () => {
    const rows = packToRows(mini);
    const idx = rows.findIndex((r) => r.kind === 'def' && r.cardId);
    const id = rows[idx].cardId!;
    rows.splice(idx, 1);
    const { pack, removed } = rowsToPack(mini, rows);
    expect(removed.map((c) => c.id)).toContain(id);
    expect(pack.cards.some((c) => c.id === id)).toBe(false);
  });
  it('highlight a word → the card passage hides it', () => {
    const { rows } = parseNotes({ text: 'Katipunan: lihim na samahang itinatag noong 1892' });
    const def = rows.find((r) => r.kind === 'def')!;
    def.highlights = ['1892'];
    const pack = newPackFromRows('Test', rows, 'termdef');
    const c = pack.cards[0];
    expect(c.highlights).toEqual(['1892']);
    const p = buildPassage(c, c.highlights!, chooseBlanks(c.highlights!, 0, 0, { all: true }));
    expect(p.text).toBe('lihim na samahang itinatag noong [1] ____');
  });
  it('a definition-only pack: no term anywhere, cards get an id from the definition', () => {
    const { rows } = parseNotes({ text: 'Lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya.' });
    const pack = newPackFromRows('Mga Tala', rows, 'defonly');
    expect(pack.studyStyle).toBe('defonly');
    expect(pack.cards.length).toBeGreaterThan(0);
    for (const c of pack.cards) expect(c.term).toBe('');
  });
  it('validation speaks plain words', () => {
    const rows = parseNotes({ text: 'Katipunan: lihim na samahan (itinatag noong 1892\nKATIPUNAN\nKATIPUNAN' }).rows;
    const msgs = validateRows(rows, 'termdef').map((p) => p.message).join(' | ');
    expect(msgs).toContain('bracket');
    expect(msgs).toContain('Two lessons');
    expect(validateRows([{ id: 'x', kind: 'def', term: '', text: 'isang depinisyon ito', newBlock: true }], 'termdef').map((p) => p.message).join()).toContain('Add a term');
  });
});

describe('typed trigger and slide import', () => {
  it('"Term:: meaning" is a definition', () => {
    expect(splitDef('Katipunan:: lihim na samahang itinatag noong 1892')).toEqual({ term: 'Katipunan', def: 'lihim na samahang itinatag noong 1892' });
  });
  it('a PowerPoint: slide titles become lessons, text lines become bullets, definitions are found', async () => {
    const JSZip = (await import('jszip')).default;
    const { pptxToHtml } = await import('../../src/import/notesFile');
    const slide = (title: string, lines: string[]) =>
      `<p:sld><a:p><a:r><a:t>${title}</a:t></a:r></a:p>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:sld>`;
    const z = new JSZip();
    z.file('ppt/slides/slide1.xml', slide('Ang Katipunan', ['Katipunan - lihim na samahang itinatag noong 1892', 'Bonifacio - supremo ng Katipunan at isa sa mga pinuno']));
    z.file('ppt/slides/slide2.xml', slide('Ang Himagsikan', ['Tejeros: pulong kung saan nahalal si Aguinaldo']));
    const html = await pptxToHtml(await z.generateAsync({ type: 'arraybuffer' }));
    const { rows, report } = parseNotes({ html });
    expect(report.lessons).toBe(2);
    expect(report.defs).toBe(3);
    expect(rows.filter((r) => r.kind === 'lesson').map((r) => r.text)).toEqual(['Ang Katipunan', 'Ang Himagsikan']);
  });
});

describe('a new card gets real green words, the same in every tab', () => {
  it('rowsToPack saves picked words (term first) and reports them for the rows', () => {
    const { rows } = parseNotes({ text: 'Katipunan: lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya' });
    const base = { ...(JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack), lessons: [], cards: [] };
    const r = rowsToPack(base, rows);
    const card = r.pack.cards[0];
    expect(card.highlights![0]).toBe('Katipunan');
    expect(card.highlights!.length).toBeGreaterThan(1);
    expect([...r.newHl.values()][0]).toEqual(card.highlights);
  });
});

describe('indented definitions keep their card', () => {
  it('term + bullets: saved as one card, reopened as the same row, edit keeps the link', () => {
    const base = { ...(JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8')) as ReviewPack), lessons: [], cards: [] };
    const { rows } = parseNotes({ text: 'Effective Communication: ties ideas' });
    const r0 = rows.find((x) => x.kind === 'def')!;
    r0.text = '';
    r0.sub = ['needed for school', 'needed for work'];
    r0.highlights = ['school'];
    const a = rowsToPack(base, rows);
    expect(a.pack.cards).toHaveLength(1);
    expect(a.pack.cards[0].prompt).toContain('needed for school');
    const back = packToRows(a.pack);
    const d = back.find((x) => x.kind === 'def')!;
    expect(d.sub).toEqual(['needed for school', 'needed for work']);
    expect(d.text).toBe('');
    const b = rowsToPack(a.pack, back);
    expect(b.pack.cards).toHaveLength(1);
    expect(b.pack.cards[0].id).toBe(a.pack.cards[0].id);
    d.sub = ['needed for school', 'needed for work', 'needed for life'];
    const c = rowsToPack(a.pack, back);
    expect(c.pack.cards).toHaveLength(1);
    expect(c.pack.cards[0].id).toBe(a.pack.cards[0].id);
    expect(c.pack.cards[0].prompt).toContain('needed for life');
  });
});

describe('pasting a term with bullets under it', () => {
  it('becomes one definition with sub-bullets', () => {
    const { rows } = parseNotes({ text: 'Effective Communication\n• needed for school\n• needed for work\n\nCohesion: ties ideas together' });
    const d = rows.filter((r) => r.kind === 'def');
    expect(d).toHaveLength(2);
    expect(d[0].term).toBe('Effective Communication');
    expect(d[0].sub).toEqual(['needed for school', 'needed for work']);
    expect(rows.some((r) => r.kind === 'li')).toBe(false);
  });
});
