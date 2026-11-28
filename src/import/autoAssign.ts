// Put imported flashcards into the lesson they most likely belong to.
import type { Lesson } from '../types';
import { lessonText } from '../core/blocks';
import { normalize } from '../core/normalize';
import { contentWords } from '../core/stopwords';
import { fuzzyEq } from '../core/fuzzy';
import type { RawCard } from './tsv';

function countOccurrences(hay: string, needle: string): number {
  if (!needle) return 0;
  const h = ` ${hay} `;
  const n = ` ${needle} `;
  let c = 0;
  for (let i = h.indexOf(n); i >= 0; i = h.indexOf(n, i + 1)) c++;
  return c;
}

export function autoAssign(cards: RawCard[], lessons: Lesson[]): string[] {
  const texts = lessons.map((l) => normalize(lessonText(l)));
  const words = texts.map((t) => [...new Set(t.split(' ').filter(Boolean))]);
  return cards.map((c) => {
    const term = normalize(c.term.replace(/\([^)]*\)/g, ' '));
    let best = -1;
    let bestN = 0;
    texts.forEach((t, i) => {
      const n = countOccurrences(t, term);
      if (n > bestN) (bestN = n), (best = i);
    });
    if (best >= 0) return lessons[best].id;
    // fall back to fuzzy keyword overlap with the prompt
    const kw = contentWords(c.prompt);
    let bestScore = 0;
    words.forEach((ws, i) => {
      const score = kw.filter((k) => ws.some((w) => fuzzyEq(w, k))).length;
      if (score > bestScore) (bestScore = score), (best = i);
    });
    return lessons[best >= 0 ? best : 0].id;
  });
}
