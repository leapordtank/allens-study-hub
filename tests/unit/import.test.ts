import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { validateReviewPack } from '../../src/import/reviewpack';
import { parseCsv, parseTsv } from '../../src/import/tsv';
import { autoAssign } from '../../src/import/autoAssign';
import { importDocx } from '../../src/import/docx';
import { detectBytes } from '../../src/import/detect';
import type { Block, ReviewPack } from '../../src/types';
import { cardId } from '../../src/core/ids';

const raw = readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8');
const mini: ReviewPack = JSON.parse(raw);

describe('reviewpack validation', () => {
  it('accepts the fixture with every block type', () => {
    const r = validateReviewPack(JSON.parse(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pack.lessons).toHaveLength(2);
    expect(r.pack.cards).toHaveLength(8);
    const types = new Set(r.pack.lessons.flatMap((l) => l.blocks.map((b) => b.type)));
    for (const t of ['h2', 'p', 'note', 'list', 'defs', 'table', 'image', 'side', 'row']) expect(types.has(t as Block['type'])).toBe(true);
    // fixture ids are the documented stable hash
    for (const c of r.pack.cards) expect(c.id).toBe(cardId(c.kind, c.term, c.prompt));
  });
  it('rejects a bad file', () => {
    expect(validateReviewPack({ hello: 1 }).ok).toBe(false);
    expect(validateReviewPack({ format: 'reviewpack', version: 1, lessons: [] }).ok).toBe(false);
    expect(validateReviewPack(null).ok).toBe(false);
  });
  it('gives a friendly message for a newer version', () => {
    const r = validateReviewPack({ ...mini, version: 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.newer).toBe(true);
      expect(r.error).toMatch(/newer make-reviewer/);
    }
  });
  it('version 2: accepted; a card may have no term when it has green words; caption and alt are separate', () => {
    const r = validateReviewPack({
      ...mini,
      version: 2,
      studyStyle: 'defonly',
      lessons: [{ id: 'L1', title: 'A', keyTerms: [], blocks: [{ type: 'image', src: 'i1', width: 200, caption: 'Mapa', alt: 'Mapa ng Cebu' }] }],
      cards: [
        { lesson: 'L1', kind: 'D', term: '', prompt: 'Lihim na samahang itinatag noong 1892.', highlights: ['1892'] },
        { lesson: 'L1', kind: 'D', term: '', prompt: 'Walang green words dito.' },
      ],
      images: { i1: 'data:image/png;base64,AAAA' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pack.version).toBe(2);
    expect(r.pack.studyStyle).toBe('defonly');
    expect(r.pack.cards).toHaveLength(1);
    expect(r.pack.cards[0].highlights).toEqual(['1892']);
    expect(r.warnings.join(' ')).toMatch(/no term and no green words/);
    expect(r.pack.lessons[0].blocks[0]).toMatchObject({ type: 'image', caption: 'Mapa', alt: 'Mapa ng Cebu' });
  });
  it('version 1: an old alt is the visible caption', () => {
    const r = validateReviewPack({ ...mini, lessons: [{ id: 'L1', title: 'A', keyTerms: [], blocks: [{ type: 'image', src: 'i1', width: 200, alt: 'Watawat' }] }], images: { i1: 'x' } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pack.lessons[0].blocks[0]).toMatchObject({ caption: 'Watawat', alt: 'Watawat' });
  });
  it('ignores unknown top-level fields, keeps unknown blocks, repairs missing ids', () => {
    const v = JSON.parse(raw);
    v.somethingNew = 42;
    v.lessons[0].blocks.push({ type: 'callout', text: 'Hello' });
    delete v.cards[0].id;
    const r = validateReviewPack(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.pack.lessons[0].blocks.at(-1)).toMatchObject({ type: 'callout', text: 'Hello' });
    expect(r.pack.cards[0].id).toBe(mini.cards[0].id);
    expect('somethingNew' in r.pack).toBe(false);
  });
});

describe('detect by content', () => {
  const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
  it('detects each format', () => {
    expect(detectBytes(enc(raw)).kind).toBe('reviewpack');
    expect(detectBytes(enc('{"format":"reviewhub-backup","version":1}')).kind).toBe('backup');
    expect(detectBytes(enc('a\tb\nc\td\n')).kind).toBe('tsv');
    expect(detectBytes(enc('"a, b",c\nd,e\n')).kind).toBe('csv');
    expect(detectBytes(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]).buffer).kind).toBe('docx');
    expect(detectBytes(enc('just words')).kind).toBe('unknown');
  });
});

describe('tsv / csv + auto-assign', () => {
  const tsv = readFileSync('tests/fixtures/quizlet.tsv', 'utf8');
  it('parses Quizlet export order and marks questions', () => {
    const cards = parseTsv(tsv);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toMatchObject({ term: 'Emilio Aguinaldo', kind: 'Q' });
    expect(cards[1].kind).toBe('D');
  });
  it('parses CSV with quotes', () => {
    const c = parseCsv('"Tula, maikli","May ""tugma"" ito"\nBugtong,Riddle\n');
    expect(c).toEqual([
      { term: 'Tula, maikli', prompt: 'May "tugma" ito', kind: 'D' },
      { term: 'Bugtong', prompt: 'Riddle', kind: 'D' },
    ]);
  });
  it('assigns each card to the lesson that mentions its term (or the best keyword overlap)', () => {
    const lessons = autoAssign(parseTsv(tsv), mini.lessons);
    expect(lessons).toEqual(['L1', 'L2', 'L2']);
  });
});

// 1×1 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

async function houseStyleDocx(): Promise<Uint8Array> {
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
  const cell = (t: string, opts: { bold?: boolean; fill?: string } = {}) =>
    new TableCell({
      children: [new Paragraph({ children: [new TextRun({ text: t, bold: opts.bold })] })],
      shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill, color: 'auto' } : undefined,
    });
  const doc = new Document({
    numbering: {
      config: [
        {
          reference: 'bul',
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: '•' },
            { level: 1, format: LevelFormat.BULLET, text: '◦' },
          ],
        },
        { reference: 'num', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.' }] },
      ],
    },
    sections: [
      {
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'PKLP Term Reviewer', bold: true, size: 32 })] }),
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 1 } },
            children: [new TextRun({ text: 'Aralin 1: Ang Wika', bold: true, size: 24 })],
          }),
          new Paragraph({ children: [new TextRun({ text: 'Key terms: Wika · Dayalekto · Sosyolek' })] }),
          new Paragraph({ children: [new TextRun({ text: 'Mga Katangian ng Wika (3)', bold: true, size: 22 })] }),
          new Paragraph({ children: [new TextRun('Ang wika ay '), new TextRun({ text: 'masistemang', bold: true }), new TextRun(' balangkas.')] }),
          new Paragraph({ numbering: { reference: 'bul', level: 0 }, children: [new TextRun('Arbitraryo')] }),
          new Paragraph({ numbering: { reference: 'bul', level: 1 }, children: [new TextRun({ text: 'walang', italics: true }), new TextRun(' tiyak na dahilan')] }),
          new Paragraph({ numbering: { reference: 'num', level: 0 }, children: [new TextRun('Dinamiko')] }),
          new Paragraph({ children: [new TextRun({ text: '* ', bold: true, color: '1F4E9A' }), new TextRun({ text: 'Itanong kay Ma’am ang halimbawa.', color: '1F4E9A' })] }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [cell('Dayalekto', { bold: true }), cell('Barayti ng wika batay sa lugar.')] }),
              new TableRow({ children: [cell('Sosyolek', { bold: true }), cell('Barayti ng wika batay sa pangkat panlipunan.')] }),
            ],
          }),
          new Table({
            rows: [
              new TableRow({ tableHeader: true, children: [cell('Uri', { bold: true, fill: 'D9D9D9' }), cell('Halimbawa', { bold: true, fill: 'D9D9D9' })] }),
              new TableRow({ children: [cell('Idyolek'), cell('Paraan ng pagsasalita ni Kris')] }),
            ],
          }),
          new Table({
            borders: noBorders,
            rows: [
              new TableRow({
                children: [
                  cell('Ang mapa ng mga wika sa Pilipinas.'),
                  new TableCell({ children: [new Paragraph({ children: [new ImageRun({ type: 'png', data: PNG, transformation: { width: 150, height: 100 } })] })] }),
                ],
              }),
            ],
          }),
          new Paragraph({ children: [new TextRun({ text: 'Aralin 2: Barayti', bold: true, size: 26 })] }),
          new Paragraph({ children: [new TextRun('Maikling talata.')] }),
        ],
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

describe('docx import (house style)', () => {
  it('reads title, lessons, key terms, defs/table/side, lists, notes and makes D cards', async () => {
    const buf = await houseStyleDocx();
    const { pack } = await importDocx(buf, 'pklp.docx');
    expect(pack.title).toBe('PKLP Term Reviewer');
    expect(pack.lessons.map((l) => l.title)).toEqual(['Aralin 1: Ang Wika', 'Aralin 2: Barayti']);
    const l1 = pack.lessons[0];
    expect(l1.keyTerms).toEqual(['Wika', 'Dayalekto', 'Sosyolek']);
    const types = l1.blocks.map((b) => b.type);
    expect(types).toEqual(['h2', 'p', 'list', 'note', 'defs', 'table', 'side']);
    expect(l1.blocks[0]).toEqual({ type: 'h2', text: 'Mga Katangian ng Wika (3)' });
    expect(l1.blocks[1]).toEqual({ type: 'p', text: 'Ang wika ay **masistemang** balangkas.' });
    const list = l1.blocks[2] as Extract<Block, { type: 'list' }>;
    expect(list.items).toEqual([
      { text: 'Arbitraryo', level: 0 },
      { text: '*walang* tiyak na dahilan', level: 1 },
      { text: '1. Dinamiko', level: 0 },
    ]);
    expect(l1.blocks[3]).toEqual({ type: 'note', text: 'Itanong kay Ma’am ang halimbawa.' });
    const table = l1.blocks[5] as Extract<Block, { type: 'table' }>;
    expect(table.head).toHaveLength(2);
    expect(table.rows).toHaveLength(1);
    const side = l1.blocks[6] as Extract<Block, { type: 'side' }>;
    expect(side.images).toHaveLength(1);
    expect(pack.images[side.images[0]]).toMatch(/^data:image\/png;base64,/);
    expect(pack.cards).toEqual([
      { id: cardId('D', 'Dayalekto', 'Barayti ng wika batay sa lugar.'), lesson: 'L1', kind: 'D', term: 'Dayalekto', prompt: 'Barayti ng wika batay sa lugar.', highlights: ['Dayalekto'] },
      {
        id: cardId('D', 'Sosyolek', 'Barayti ng wika batay sa pangkat panlipunan.'),
        lesson: 'L1',
        kind: 'D',
        term: 'Sosyolek',
        prompt: 'Barayti ng wika batay sa pangkat panlipunan.',
        highlights: ['Sosyolek'],
      },
    ]);
    expect(pack.lessons[1].blocks).toEqual([{ type: 'p', text: 'Maikling talata.' }]);
  });
  it('a document without headings becomes one lesson named after the file', async () => {
    const doc = new Document({ sections: [{ children: [new Paragraph('Isang talata lamang. Wala nang iba.')] }] });
    const { pack, warnings } = await importDocx(new Uint8Array(await Packer.toBuffer(doc)), 'My_Notes.docx');
    expect(pack.lessons).toHaveLength(1);
    expect(pack.lessons[0].title).toBe('My Notes');
    expect(pack.cards).toHaveLength(0);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
