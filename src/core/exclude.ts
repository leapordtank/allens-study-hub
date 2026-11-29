// Pack Studio's mode toggles: a block, a defs row or a card can be left out of Learn, Blurt or Recite.
import type { Block, Card, ReviewPack, StudyMode } from '../types';
import { blocksText, linkCard } from './blocks';

export const excludes = (x: { exclude?: StudyMode[] } | undefined, mode: StudyMode): boolean => !!x?.exclude?.includes(mode);

/** Card ids that a mode leaves out: excluded cards, and cards linked to excluded defs rows / blocks. */
export function excludedCardIds(pack: ReviewPack, mode: StudyMode): Set<string> {
  const out = new Set<string>();
  for (const c of pack.cards) if (excludes(c, mode)) out.add(c.id);
  for (const l of pack.lessons) {
    const cards = pack.cards.filter((c) => c.lesson === l.id);
    const walk = (blocks: Block[], inherited: boolean) => {
      for (const b of blocks) {
        const off = inherited || excludes(b, mode);
        if (b.type === 'defs') {
          for (const it of b.items ?? []) {
            if (!off && !excludes(it, mode)) continue;
            const c = linkCard(it.term, blocksText(it.def), cards);
            if (c) out.add(c.id);
          }
        }
        if (b.type === 'side') walk(b.text ?? [], off);
        if (b.type === 'row') (b.cols ?? []).forEach((c) => walk(c, off));
      }
    };
    walk(l.blocks, false);
  }
  return out;
}

/** Cards Learn may quiz. */
export function learnableCards(pack: ReviewPack): Card[] {
  const ex = excludedCardIds(pack, 'learn');
  return pack.cards.filter((c) => !ex.has(c.id));
}
