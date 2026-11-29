// Helpers for walking review-pack blocks.
import type { Block, Card, Lesson } from '../types';
import { stripMarkup } from './markup';
import { normalize } from './normalize';

/** Plain text of a block array (unknown blocks: any `text` field). */
export function blocksText(blocks: Block[] | undefined): string {
  return (blocks ?? []).map(blockText).filter(Boolean).join(' ');
}

export function blockText(b: Block): string {
  const anyB = b as unknown as Record<string, unknown>;
  switch (b.type) {
    case 'h2':
    case 'p':
    case 'note':
      return stripMarkup(b.text ?? '');
    case 'list':
      return (b.items ?? []).map((i) => stripMarkup(i.text)).join(' ');
    case 'defs':
      return (b.items ?? []).map((i) => `${stripMarkup(i.term)} ${blocksText(i.def)}`).join(' ');
    case 'table':
      return [...(b.head ?? []), ...(b.rows ?? []).flat()].map((c) => blocksText(c as Block[])).join(' ');
    case 'side':
      return blocksText(b.text);
    case 'row':
      return (b.cols ?? []).map(blocksText).join(' ');
    case 'image':
      return '';
    default:
      return typeof anyB.text === 'string' ? stripMarkup(anyB.text) : '';
  }
}

export function lessonText(l: Lesson): string {
  return `${l.title} ${l.keyTerms.join(' ')} ${blocksText(l.blocks)}`;
}

/** Visit every block (depth-first, including nested ones). */
function walkBlocks(blocks: Block[], fn: (b: Block, path: number[]) => void, path: number[] = []): void {
  blocks.forEach((b, i) => {
    const p = [...path, i];
    fn(b, p);
    if (b.type === 'side') walkBlocks(b.text ?? [], fn, p);
    if (b.type === 'row') (b.cols ?? []).forEach((c) => walkBlocks(c, fn, p));
    if (b.type === 'defs') (b.items ?? []).forEach((it) => walkBlocks(it.def ?? [], fn, p));
  });
}

export interface DefItemRef {
  key: string; // `${lessonId}:${n}` stable within a pack version
  term: string;
  def: Block[];
  defText: string;
  cardId?: string;
}

/** A defs item links to a card when normalized term == card term, or normalized def == card prompt. */
export function linkCard(term: string, defText: string, cards: Card[]): Card | undefined {
  const nt = normalize(stripMarkup(term));
  const nd = normalize(defText);
  // a definition without a term links by its text only (an empty term would match every term-less card)
  return (nt ? cards.find((c) => normalize(stripMarkup(c.term)) === nt) : undefined) ?? cards.find((c) => nd && normalize(stripMarkup(c.prompt)) === nd);
}

export function lessonDefs(lesson: Lesson, cards: Card[]): DefItemRef[] {
  const out: DefItemRef[] = [];
  const lc = cards.filter((c) => c.lesson === lesson.id);
  const pool = lc.length ? lc : cards;
  walkBlocks(lesson.blocks, (b) => {
    if (b.type !== 'defs') return;
    for (const it of b.items ?? []) {
      const defText = blocksText(it.def);
      out.push({ key: `${lesson.id}:${out.length}`, term: it.term, def: it.def, defText, cardId: linkCard(it.term, defText, pool)?.id });
    }
  });
  return out;
}

/** Counted headings like "Mga Uri (4)" or "Parts (3):" — the number of items to recall. */
export function headingCount(text: string): number | null {
  const m = stripMarkup(text).match(/\((\d{1,2})\)\s*:?\s*$/);
  return m ? Number(m[1]) : null;
}
