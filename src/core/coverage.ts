// Coverage: how much of a pack's text each study mode actually reaches.
import type { Block, Card, ReviewPack } from '../types';
import { stripMarkup } from './markup';
import { normalize } from './normalize';
import { autoPicks } from './highlights';
import { cardId } from './ids';
import { blocksText, headingCount, linkCard } from './blocks';
import { coverStats, wordCount } from './cover';

export interface Unreached {
  lessonId: string;
  kind: 'p' | 'note' | 'list';
  text: string; // paragraph / note text, or the heading + items of a counted list
  heading?: string;
  items?: string[];
}

export interface CoverageReport {
  words: number;
  learnPct: number;
  blurtPct: number;
  coverPct: number;
  unreached: Unreached[];
}

const reachedBy = (cardsN: string[], text: string): boolean => {
  const n = normalize(stripMarkup(text));
  if (!n) return true;
  return cardsN.some((c) => c.includes(n) || (n.length > 60 && n.includes(c.slice(0, 60)) && c.length > 30));
};

export function coverageReport(pack: ReviewPack): CoverageReport {
  const cardsN = pack.cards.map((c) => normalize(stripMarkup(c.prompt)));
  let words = 0;
  let learn = 0;
  let blurt = 0;
  const unreached: Unreached[] = [];
  for (const l of pack.lessons) {
    const lc = pack.cards.filter((c) => c.lesson === l.id);
    const walk = (blocks: Block[]) => {
      blocks.forEach((b, i) => {
        const prev = blocks[i - 1];
        const counted = b.type === 'list' && ((prev?.type === 'h2' && headingCount(prev.text) !== null) || b.count);
        switch (b.type) {
          case 'p':
          case 'note': {
            const w = wordCount(stripMarkup(b.text));
            words += w;
            if (reachedBy(cardsN, b.text)) learn += w;
            else if (w >= 4) unreached.push({ lessonId: l.id, kind: b.type, text: stripMarkup(b.text) });
            break;
          }
          case 'list': {
            const w = b.items.reduce((n, it) => n + wordCount(stripMarkup(it.text)), 0);
            words += w;
            blurt += counted ? w : 0;
            const joined = b.items.map((it) => it.text).join(' ');
            if (reachedBy(cardsN, joined) || b.items.every((it) => reachedBy(cardsN, it.text))) learn += w;
            else if (counted) {
              const hd = prev?.type === 'h2' ? stripMarkup(prev.text).replace(/\(\d+\)\s*:?\s*$/, '').trim() : '';
              unreached.push({ lessonId: l.id, kind: 'list', text: joined, heading: hd, items: b.items.map((it) => stripMarkup(it.text)) });
            }
            break;
          }
          case 'defs':
            for (const it of b.items) {
              const w = wordCount(stripMarkup(it.term)) + wordCount(stripMarkup(blocksText(it.def)));
              words += w;
              if (it.exclude?.includes('blurt') === false || !it.exclude?.includes('blurt')) blurt += w;
              if (linkCard(it.term, blocksText(it.def), lc)) learn += w;
            }
            break;
          case 'table': {
            const cells = [...b.head, ...b.rows.flat()].map((c) => wordCount(stripMarkup(blocksText(c))));
            const w = cells.reduce((a, x) => a + x, 0);
            words += w;
            blurt += w;
            learn += b.rows.flat().some((c) => reachedBy(cardsN, blocksText(c))) ? w : 0;
            break;
          }
          case 'side':
            walk(b.text);
            break;
          case 'row':
            b.cols.forEach(walk);
            break;
        }
      });
    };
    walk(l.blocks);
  }
  const cs = coverStats(pack.lessons, pack.cards, { side: 'terms', level: 3 });
  const pct = (n: number) => (words ? Math.min(100, Math.round((n / words) * 100)) : 0);
  return { words, learnPct: pct(learn), blurtPct: pct(blurt), coverPct: cs.words ? Math.round((cs.covered / cs.words) * 100) : 0, unreached };
}

/** "Make cards from these": a definition-only card for each unreached paragraph; a cloze card for each counted list. */
export function cardsForUnreached(pack: ReviewPack, items: Unreached[] = coverageReport(pack).unreached): Card[] {
  const out: Card[] = [];
  const have = new Set(pack.cards.map((c) => c.id));
  for (const u of items) {
    let c: Card;
    if (u.kind === 'list' && u.items?.length) {
      const prompt = `${u.heading || 'Mga item'}: ${u.items.join('; ')}`;
      const hl = u.items.filter((x) => wordCount(x) >= 1 && wordCount(x) <= 4).slice(0, 5);
      c = { id: cardId('D', '', prompt), lesson: u.lessonId, kind: 'D', term: '', prompt, ...(hl.length ? { highlights: hl } : {}) };
    } else {
      const picks = autoPicks({ term: '', prompt: u.text }, []).slice(0, 3);
      c = { id: cardId('D', '', u.text), lesson: u.lessonId, kind: 'D', term: '', prompt: u.text, ...(picks.length ? { highlights: picks } : {}) };
    }
    if (c.highlights?.length && !have.has(c.id)) {
      have.add(c.id);
      out.push(c);
    }
  }
  return out;
}
