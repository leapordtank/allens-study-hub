// "Explain", offline: find the exact source passage for a card in the reviewer. Never invents text.
import type { Card, ReviewPack } from '../../types';
import { blockText, blocksText } from '../../core/blocks';
import { normalize } from '../../core/normalize';
import { stripMarkup } from '../../core/markup';

export interface Passage {
  lessonId: string;
  lessonTitle: string;
  blockIndex: number;
  anchor: string;
  text: string;
}

export function findPassage(pack: ReviewPack, card: Card): Passage | null {
  const term = normalize(stripMarkup(card.term).replace(/\([^)]*\)/g, ' '));
  const prompt = normalize(stripMarkup(card.prompt)).slice(0, 60);
  const lessons = [...pack.lessons].sort((a, b) => (a.id === card.lesson ? -1 : b.id === card.lesson ? 1 : 0));
  const tryFind = (pred: (t: string) => boolean): Passage | null => {
    for (const l of lessons) {
      for (let i = 0; i < l.blocks.length; i++) {
        const b = l.blocks[i];
        // a list of definitions: only this card's own definition, not every definition run together
        if (b.type === 'defs') {
          for (const it of b.items) {
            const one = `${stripMarkup(it.term)}${stripMarkup(it.term) ? ' – ' : ''}${blocksText(it.def)}`;
            if (pred(normalize(one))) return { lessonId: l.id, lessonTitle: l.title, blockIndex: i, anchor: `blk-${l.id}-${i}`, text: one };
          }
          continue;
        }
        const text = blockText(b);
        if (text && pred(normalize(text))) return { lessonId: l.id, lessonTitle: l.title, blockIndex: i, anchor: `blk-${l.id}-${i}`, text };
      }
    }
    return null;
  };
  return (prompt && tryFind((t) => t.includes(prompt))) || (term && tryFind((t) => t.includes(term))) || null;
}
