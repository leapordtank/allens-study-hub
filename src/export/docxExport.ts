// Export a pack as a .docx in the make-reviewer house style. Loaded on demand (dynamic import),
// so the `docx` library is not part of the main bundle.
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
  type IParagraphOptions,
} from 'docx';
import type { Block, ReviewPack } from '../types';
import { parseMarkup, stripMarkup } from '../core/markup';
import { blocksText, headingCount, linkCard } from '../core/blocks';
import { findSpans } from '../core/highlights';

/** Green words are written as bold so they come back as green words when the file is imported again. */
function boldGreen(blocks: Block[], hl: string[]): Block[] {
  if (!hl.length) return blocks;
  return blocks.map((b) => {
    if (b.type !== 'p' || /\*|__/.test(b.text)) return b; // already has its own markup
    const plain = stripMarkup(b.text);
    const spans = hl.flatMap((h) => findSpans(plain, h)).sort((x, y) => x[0] - y[0]);
    let out = '';
    let at = 0;
    for (const [a, e] of spans) {
      if (a < at) continue;
      out += plain.slice(at, a) + '**' + plain.slice(a, e) + '**';
      at = e;
    }
    return { ...b, text: out + plain.slice(at) };
  });
}

const FONT = 'Calibri';
const SIZE = 21; // 10.5 pt
const NOTE = '1F4E9A';
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const hair = { style: BorderStyle.SINGLE, size: 2, color: 'BFBFBF' };
const noBorders = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };

function runs(markup: string, extra: { bold?: boolean; color?: string } = {}): TextRun[] {
  return parseMarkup(markup).map(
    (s) =>
      new TextRun({
        text: s.text,
        bold: s.b || extra.bold,
        italics: s.i,
        underline: s.u ? {} : undefined,
        color: extra.color,
        font: FONT,
        size: SIZE,
      }),
  );
}

function dataUrlBytes(url: string): { data: Uint8Array; type: 'png' | 'jpg' | 'gif' } | null {
  const m = url.match(/^data:image\/(png|jpe?g|gif);base64,(.+)$/i);
  if (!m) return null;
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const t = m[1].toLowerCase();
  return { data, type: t === 'png' ? 'png' : t === 'gif' ? 'gif' : 'jpg' };
}

function imageRun(pack: ReviewPack, id: string, width: number): ImageRun | null {
  const img = pack.images[id] ? dataUrlBytes(pack.images[id]) : null;
  if (!img) return null;
  const w = Math.max(40, Math.min(width || 220, 620));
  return new ImageRun({ type: img.type, data: img.data, transformation: { width: w, height: Math.round(w * 0.66) } });
}

type Out = Paragraph | Table;

function para(markup: string, opts: Partial<IParagraphOptions> = {}, extra: { bold?: boolean; color?: string } = {}): Paragraph {
  return new Paragraph({ children: runs(markup, extra), spacing: { after: 60 }, ...opts });
}

function blocksToDocx(pack: ReviewPack, blocks: Block[], inCell = false): Out[] {
  const out: Out[] = [];
  for (const [bi, b] of blocks.entries()) {
    switch (b.type) {
      case 'h2': {
        // a "how many" list keeps its count in the heading, so it is a counted list again after re-import
        const nx = blocks[bi + 1];
        const text = nx?.type === 'list' && nx.count && headingCount(b.text) === null ? `${stripMarkup(b.text)} (${nx.items.filter((i) => i.level === 0).length})` : stripMarkup(b.text);
        out.push(new Paragraph({ children: [new TextRun({ text, bold: true, font: FONT, size: 22 })], spacing: { before: 120, after: 60 } }));
        break;
      }
      case 'p':
        out.push(para(b.text));
        break;
      case 'note':
        out.push(new Paragraph({ children: [new TextRun({ text: '* ', bold: true, color: NOTE, font: FONT, size: SIZE }), ...runs(b.text, { color: NOTE })], spacing: { after: 60 } }));
        break;
      case 'list':
        for (const it of b.items) {
          const numbered = /^\s*(\d+|[a-z])[.)]\s/i.test(stripMarkup(it.text));
          out.push(
            numbered
              ? para(it.text, { indent: { left: 360 + it.level * 360 } })
              : new Paragraph({ children: runs(it.text), numbering: { reference: 'bul', level: Math.min(it.level, 1) }, spacing: { after: 20 } }),
          );
        }
        break;
      case 'defs':
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: hair, bottom: hair, left: none, right: none, insideHorizontal: hair, insideVertical: none },
            rows: b.items.map(
              (it) =>
                new TableRow({
                  children: [
                    new TableCell({ width: { size: 30, type: WidthType.PERCENTAGE }, children: [para(it.term, {}, { bold: true })] }),
                    new TableCell({ width: { size: 70, type: WidthType.PERCENTAGE }, children: cellParas(pack, boldGreen(it.def, linkCard(it.term, blocksText(it.def), pack.cards)?.highlights ?? [])) }),
                  ],
                }),
            ),
          }),
        );
        break;
      case 'table': {
        const head = b.head.length
          ? [
              new TableRow({
                tableHeader: true,
                children: b.head.map((c) => new TableCell({ shading: { type: ShadingType.CLEAR, fill: 'D9D9D9', color: 'auto' }, children: cellParas(pack, c, true) })),
              }),
            ]
          : [];
        const rows = b.rows.map((r) => new TableRow({ children: r.map((c, ci) => new TableCell({ children: cellParas(pack, c, b.firstCol && ci === 0) })) }));
        if (head.length || rows.length) out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [...head, ...rows] }));
        break;
      }
      case 'image': {
        const r = imageRun(pack, b.src, b.width);
        if (r) out.push(new Paragraph({ children: [r], alignment: inCell ? undefined : AlignmentType.CENTER }));
        if (b.caption) out.push(para(`*${b.caption}*`, { alignment: AlignmentType.CENTER }));
        break;
      }
      case 'side': {
        const imgs = b.images.map((id) => imageRun(pack, id, 200)).filter((x): x is ImageRun => !!x);
        if (!imgs.length) {
          out.push(...blocksToDocx(pack, b.text));
          break;
        }
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorders,
            rows: [
              new TableRow({
                children: [
                  new TableCell({ width: { size: 68, type: WidthType.PERCENTAGE }, borders: { top: none, bottom: none, left: none, right: none }, children: cellParas(pack, b.text) }),
                  new TableCell({
                    width: { size: 32, type: WidthType.PERCENTAGE },
                    borders: { top: none, bottom: none, left: none, right: none },
                    children: imgs.map((r) => new Paragraph({ children: [r] })),
                  }),
                ],
              }),
            ],
          }),
        );
        break;
      }
      case 'row':
        for (const col of b.cols) out.push(...blocksToDocx(pack, col));
        break;
      default: {
        const t = (b as { text?: unknown }).text;
        if (typeof t === 'string') out.push(para(t));
      }
    }
  }
  return out;
}

function cellParas(pack: ReviewPack, blocks: Block[], bold = false): Paragraph[] {
  const out = blocksToDocx(pack, blocks, true).filter((x): x is Paragraph => x instanceof Paragraph);
  if (bold) {
    const text = blocks.map((b) => ('text' in b && typeof b.text === 'string' ? stripMarkup(b.text) : '')).join(' ');
    return [para(text, {}, { bold: true })];
  }
  return out.length ? out : [new Paragraph('')];
}

export function buildDocx(pack: ReviewPack): Document {
  const children: Out[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: pack.title, allCaps: true, bold: true, font: FONT, size: 32 })],
      spacing: { after: 160 },
    }),
  ];
  for (const l of pack.lessons) {
    children.push(
      new Paragraph({
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 1 } },
        children: [new TextRun({ text: l.title, bold: true, font: FONT, size: 26 })],
        spacing: { before: 240, after: 80 },
      }),
    );
    if (l.keyTerms.length) children.push(new Paragraph({ children: [new TextRun({ text: `Key terms: ${l.keyTerms.join(' · ')}`, font: FONT, size: SIZE })], spacing: { after: 80 } }));
    children.push(...blocksToDocx(pack, l.blocks));
  }
  const doc = new Document({
    creator: "Allen's Study Hub",
    title: pack.title,
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    numbering: {
      config: [
        {
          reference: 'bul',
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: '•', style: { paragraph: { indent: { left: 360, hanging: 240 } } } },
            { level: 1, format: LevelFormat.BULLET, text: '◦', style: { paragraph: { indent: { left: 720, hanging: 240 } } } },
          ],
        },
      ],
    },
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }],
  });
  return doc;
}

export async function exportDocx(pack: ReviewPack): Promise<Blob> {
  return Packer.toBlob(buildDocx(pack));
}
