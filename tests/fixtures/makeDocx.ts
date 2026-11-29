// Generates a .docx in the make-reviewer house style (used by unit and e2e tests).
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

// 2×2 PNG (blue)
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNkYPj/n4GBgYGJAQoAKk4CAgS3PfwAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0),
);

export async function houseStyleDocx(): Promise<Uint8Array> {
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
