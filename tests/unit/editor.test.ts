import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Packer } from 'docx';
import type { Block, ReviewPack } from '../../src/types';
import { htmlToMarkup, markupToHtml } from '../../src/editor/markupHtml';
import { htmlToPack, makeCards, packToTsv, runChecks, setCountList, textToPack, isCountList } from '../../src/editor/packTools';
import { buildDocx } from '../../src/export/docxExport';
import { importDocx } from '../../src/import/docx';
import { excludedCardIds, learnableCards } from '../../src/core/exclude';
import { buildFacts } from '../../src/core/blurt';
import { validateReviewPack } from '../../src/import/reviewpack';

const mini: ReviewPack = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8'));

describe('markup ↔ contenteditable', () => {
  const samples = ['plain text', 'Ang **Katipunan** ay *lihim* na __samahan__.', '**__bold underline__** and *it*', 'a **b** c **d e** f', 'Señor **Niño** 1897'];
  it.each(samples)('round-trips %s', (m) => {
    expect(htmlToMarkup(markupToHtml(m))).toBe(m);
  });
  it('reads strong/em/span styles from pasted HTML', () => {
    expect(htmlToMarkup('<strong>Term</strong> <em>x</em> <span style="font-weight:700">y</span> <span style="text-decoration: underline">z</span>')).toBe('**Term** *x* **y** __z__');
    expect(markupToHtml('<script>')).toBe('&lt;script&gt;');
  });
});

describe('pasted HTML / text → pack', () => {
  it('maps headings, bold-term lines, lists, tables and pasted images', () => {
    const html = `
      <h1>Aralin 1: Ang Wika</h1>
      <h2>Mga Katangian (2)</h2>
      <ul><li>Arbitraryo<ul><li>walang tiyak na dahilan</li></ul></li><li>Dinamiko</li></ul>
      <p><b>Dayalekto</b>: Barayti ng wika batay sa lugar.</p>
      <p><strong>Sosyolek</strong> – Barayti batay sa pangkat.</p>
      <table><tr><th>Uri</th><th>Halimbawa</th></tr><tr><td>Idyolek</td><td>Kris</td></tr></table>
      <img src="data:image/png;base64,iVBORw0KGgo=" width="120">
      <h1>Aralin 2</h1><ol><li>Una</li><li>Ikalawa</li></ol>`;
    const { pack } = htmlToPack(html, 'Pasted');
    expect(pack.lessons.map((l) => l.title)).toEqual(['Aralin 1: Ang Wika', 'Aralin 2']);
    const types = pack.lessons[0].blocks.map((b) => b.type);
    expect(types).toEqual(['h2', 'list', 'defs', 'table', 'image']);
    const list = pack.lessons[0].blocks[1] as Extract<Block, { type: 'list' }>;
    expect(list.items).toEqual([
      { text: 'Arbitraryo', level: 0 },
      { text: 'walang tiyak na dahilan', level: 1 },
      { text: 'Dinamiko', level: 0 },
    ]);
    const defs = pack.lessons[0].blocks[2] as Extract<Block, { type: 'defs' }>;
    expect(defs.items.map((d) => d.term)).toEqual(['Dayalekto', 'Sosyolek']);
    expect(pack.cards.map((c) => c.term)).toEqual(['Dayalekto', 'Sosyolek']);
    expect(Object.keys(pack.images)).toHaveLength(1);
    expect((pack.lessons[1].blocks[0] as Extract<Block, { type: 'list' }>).items[0].text).toBe('1. Una');
    expect(validateReviewPack(JSON.parse(JSON.stringify(pack))).ok).toBe(true);
  });
  it('plain text falls back to line rules', () => {
    const { pack } = textToPack('Aralin 1: Kasaysayan\nMGA PINUNO\n- Bonifacio\n- Aguinaldo\nKatipunan: Lihim na samahan.\nIsang talata dito.');
    expect(pack.lessons[0].title).toBe('Aralin 1: Kasaysayan');
    expect(pack.lessons[0].blocks.map((b) => b.type)).toEqual(['h2', 'list', 'defs', 'p']);
    expect(pack.cards).toHaveLength(1);
  });
});

describe('make cards, checks, count lists, tsv', () => {
  it('makes one card per defs row (bold does not decide green words), never duplicating linked cards', () => {
    const pack: ReviewPack = {
      ...mini,
      lessons: [{ id: 'L1', title: 'T', keyTerms: [], blocks: [{ type: 'defs', items: [{ term: 'Tejeros', def: [{ type: 'p', text: 'Pulong ni **Emilio Aguinaldo**.' }] }, { term: 'Biak', def: [{ type: 'p', text: 'Isang kasunduan.' }] }] }, { type: 'p', text: 'Ang **Katipunan** ay itinatag noong 1892 sa Tondo.' }] }],
      cards: [{ id: 'x', lesson: 'L1', kind: 'D', term: 'Biak', prompt: 'Isang kasunduan.' }],
    };
    const made = makeCards(pack, 'L1');
    expect(made.map((c) => [c.term, c.highlights])).toEqual([['Tejeros', undefined]]); // bold **Emilio Aguinaldo** is formatting, not a green word
    expect(makeCards(pack, 'L1', { cloze: true }).map((c) => c.term)).toEqual(['Tejeros', 'Katipunan']);
  });
  it('checks find missing cards, visible answers, Q without ?, few cards, no key terms, stray highlights', () => {
    const pack: ReviewPack = {
      ...mini,
      lessons: [{ id: 'L1', title: 'T', keyTerms: [], blocks: [{ type: 'defs', items: [{ term: 'Orphan', def: [{ type: 'p', text: 'No card for this one.' }] }] }] }],
      cards: [
        { id: 'a', lesson: 'L1', kind: 'Q', term: 'Bonifacio', prompt: 'Sino ang Supremo' },
        { id: 'b', lesson: 'L1', kind: 'D', term: 'Katipunan', prompt: 'Ang Katipunan ay lihim.', highlights: ['Mexico'] },
      ],
    };
    const kinds = runChecks(pack).map((p) => p.kind).sort();
    expect(kinds).toEqual(['def-no-card', 'few-cards', 'highlight-missing', 'no-key-terms', 'q-no-question-mark']);
    expect(runChecks(pack).find((p) => p.kind === 'answer-visible')).toBeUndefined(); // blanked prompts hide it
  });
  it('count lists add or update "(N)" on the heading', () => {
    let blocks: Block[] = [{ type: 'h2', text: 'Mga Uri' }, { type: 'list', items: [{ text: 'a', level: 0 }, { text: 'b', level: 0 }, { text: 'x', level: 1 }, { text: 'c', level: 0 }] }];
    blocks = setCountList(blocks, 1, true);
    expect((blocks[0] as { text: string }).text).toBe('Mga Uri (3)');
    expect(isCountList(blocks, 1)).toBe(true);
    blocks = setCountList(blocks, 1, false);
    expect((blocks[0] as { text: string }).text).toBe('Mga Uri');
  });
  it('tsv export blanks cloze answers', () => {
    const pack = { ...mini, cards: [{ id: 'c', lesson: 'L1', kind: 'D' as const, term: 'Katipunan (KKK)', prompt: 'Ang Katipunan, o KKK, ay\tlihim.' }] };
    expect(packToTsv(pack)).toBe('Katipunan (KKK)\tAng _____, o _____, ay lihim.\n');
  });
});

describe('exclude', () => {
  it('Learn, Blurt and Recite respect exclude on blocks, defs rows and cards', () => {
    const pack: ReviewPack = JSON.parse(JSON.stringify(mini));
    const defs = pack.lessons[0].blocks.find((b) => b.type === 'defs') as Extract<Block, { type: 'defs' }>;
    defs.items[0].exclude = ['learn', 'blurt'];
    pack.cards[3].exclude = ['learn'];
    const learn = learnableCards(pack).map((c) => c.term);
    expect(learn).not.toContain('Katipunan (KKK)');
    expect(learn).not.toContain('Señor Santo Niño');
    expect(learn).toHaveLength(6);
    const facts = buildFacts(pack.lessons[0], pack.cards).map((f) => f.term);
    expect(facts).not.toContain('Katipunan (KKK)');
    expect(facts).toContain('Tejeros Convention (1897)');
    (pack.lessons[0].blocks.find((b) => b.type === 'table') as Block).exclude = ['blurt'];
    expect(buildFacts(pack.lessons[0], pack.cards).filter((f) => f.source === 'table')).toHaveLength(0);
    expect(excludedCardIds(pack, 'recite').size).toBe(0);
  });
  it('import keeps exclude, count, cover, alt and highlights', () => {
    const v = JSON.parse(JSON.stringify(mini));
    v.lessons[0].blocks[0].exclude = ['blurt', 'nope'];
    v.lessons[0].blocks.push({ type: 'image', src: 'img1', width: 10, alt: 'Watawat' });
    v.cards[0].highlights = ['Espanya', 'not there'];
    const r = validateReviewPack(v);
    if (!r.ok) throw new Error('invalid');
    expect(r.pack.lessons[0].blocks[0].exclude).toEqual(['blurt']);
    expect((r.pack.lessons[0].blocks.at(-1) as { alt?: string }).alt).toBe('Watawat');
    expect(r.pack.cards[0].highlights).toEqual(['Espanya']);
  });
});

describe('docx export', () => {
  it('opens in the docx importer and round-trips its block types', async () => {
    const buf = await Packer.toBuffer(buildDocx(mini));
    const { pack } = await importDocx(new Uint8Array(buf), 'mini.docx');
    // the title keeps its case (the house style shows it in capitals, but the text is as written)
    expect(pack.title).toBe(mini.title);
    expect(pack.lessons.map((l) => l.title)).toEqual(mini.lessons.map((l) => l.title));
    expect(pack.lessons[0].keyTerms).toEqual(mini.lessons[0].keyTerms);
    const types = new Set(pack.lessons.flatMap((l) => l.blocks.map((b) => b.type)));
    for (const t of ['h2', 'p', 'note', 'list', 'defs', 'table', 'image', 'side']) expect(types.has(t as Block['type']), t).toBe(true);
    // every defs row comes back as a D card
    expect(pack.cards.map((c) => c.term)).toEqual(expect.arrayContaining(['Katipunan (KKK)', 'Tejeros Convention (1897)', 'Tanaga']));
  });
  it('green words are written as bold (formatting only); they do not come back as green words', async () => {
    const p = JSON.parse(JSON.stringify(mini)) as typeof mini;
    const c = p.cards.find((x) => x.term.startsWith('Katipunan'))!;
    c.highlights = ['Espanya'];
    const { pack } = await importDocx(new Uint8Array(await Packer.toBuffer(buildDocx(p))), 'mini.docx');
    const defs = pack.lessons[0].blocks.find((b) => b.type === 'defs') as Extract<Block, { type: 'defs' }>;
    const text = JSON.stringify(defs.items[0].def);
    expect(text).toContain('**Espanya**');
    // bold decides nothing: the imported card has no green words until he highlights some
    expect(pack.cards.find((x) => x.term.startsWith('Katipunan'))!.highlights).toBeUndefined();
  });
});

describe('one resolver for green words (every screen)', async () => {
  const { resolveHighlights } = await import('../../src/core/highlights');
  const card = { id: 'c', lesson: 'l', kind: 'D' as const, term: 'Mitosis', prompt: 'cell division that makes two identical daughter cells' };
  it('an explicit [] (removed all) is never auto-picked again', () => {
    expect(resolveHighlights(card, { highlights: [] })).toEqual({ hl: [], auto: false });
    expect(resolveHighlights({ ...card, highlights: [] })).toEqual({ hl: [], auto: false });
  });
  it('his edit wins over the pack; no green words at all = auto-picks, flagged', () => {
    expect(resolveHighlights({ ...card, highlights: ['cell division'] }, { highlights: ['daughter cells'] }).hl).toEqual(['daughter cells']);
    const r = resolveHighlights(card);
    expect(r.auto).toBe(true);
    expect(r.hl.length).toBeGreaterThan(0);
  });
  it('Question cards never get automatic green words', () => {
    expect(resolveHighlights({ ...card, kind: 'Q', term: 'Mitosis', prompt: 'What makes two identical cells?' }).hl).toEqual([]);
  });
});
