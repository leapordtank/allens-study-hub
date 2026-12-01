import type { Card, CardEdit, ReviewPack } from '../../types';
import { resolveHighlights } from '../../core/highlights';

/** A card's green words: the same answer on every screen (see resolveHighlights). */
export function cardHighlights(_pack: ReviewPack, card: Card, edit?: CardEdit): string[] {
  return resolveHighlights(card, edit).hl;
}
