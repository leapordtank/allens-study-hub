import type { Card, CardEdit, ReviewPack } from '../../types';
import { autoHighlights, boldWordsIn } from '../../core/highlights';
import { lessonDefs } from '../../core/blocks';
import type { Block } from '../../types';

function markupOf(blocks: Block[]): string {
  return blocks.map((b) => ('text' in b && typeof b.text === 'string' ? b.text : '')).join(' ');
}

/** A card's highlights: his saved edits, or the automatic choice (term + up to 3 key words). */
export function cardHighlights(pack: ReviewPack, card: Card, edit?: CardEdit): string[] {
  if (edit?.highlights?.length) return edit.highlights;
  const lesson = pack.lessons.find((l) => l.id === card.lesson);
  let bold: string[] = [];
  if (lesson) {
    const d = lessonDefs(lesson, pack.cards).find((x) => x.cardId === card.id);
    if (d) bold = boldWordsIn(markupOf(d.def));
  }
  return autoHighlights(card, bold);
}
