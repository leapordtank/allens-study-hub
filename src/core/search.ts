// Global, accent-insensitive search across packs.
import type { Block, PackRecord } from '../types';
import { blockText } from './blocks';
import { normalize } from './normalize';
import { stripMarkup } from './markup';

export interface SearchHit {
  packId: string;
  packTitle: string;
  lessonId: string;
  lessonTitle: string;
  kind: 'block' | 'card';
  blockIndex?: number;
  cardId?: string;
  snippet: string;
}

function snippet(text: string, q: string): string {
  const n = normalize(text);
  const idx = n.indexOf(q);
  if (idx < 0 || text.length <= 140) return text.slice(0, 140);
  // approximate: normalized and raw text have similar offsets for most content
  const start = Math.max(0, idx - 50);
  return (start > 0 ? '…' : '') + text.slice(start, start + 140) + (start + 140 < text.length ? '…' : '');
}

export function search(packs: PackRecord[], query: string, limit = 60): SearchHit[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const p of packs) {
    for (const l of p.data.lessons) {
      const base = { packId: p.id, packTitle: p.title, lessonId: l.id, lessonTitle: l.title };
      l.blocks.forEach((b: Block, i) => {
        const t = blockText(b);
        if (normalize(t).includes(q)) hits.push({ ...base, kind: 'block', blockIndex: i, snippet: snippet(t, q) });
      });
      for (const c of p.data.cards.filter((x) => x.lesson === l.id)) {
        const t = `${stripMarkup(c.term)} — ${stripMarkup(c.prompt)}`;
        if (normalize(t).includes(q)) hits.push({ ...base, kind: 'card', cardId: c.id, snippet: snippet(t, q) });
      }
      if (hits.length >= limit) return hits.slice(0, limit);
    }
  }
  return hits;
}
