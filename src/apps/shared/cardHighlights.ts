import type { Card, CardEdit, ReviewPack } from '../../types';
import { autoHighlights } from '../../core/highlights';

/** A card's highlights: his saved edits, or the automatic choice (term + up to 3 key words). */
export function cardHighlights(pack: ReviewPack, card: Card, edit?: CardEdit): string[] {
  if (edit?.highlights !== undefined) return edit.highlights; // [] = he removed them all
  const lesson = pack.lessons.find((l) => l.id === card.lesson);
  void lesson; // bold is formatting only: it never decides what is a green word
  return autoHighlights(card, []);
}
