// Green key-word highlights (Gizmo-style) and progressive blanking.
import type { Card } from '../types';
import { stripMarkup } from './markup';
import { normalize } from './normalize';
import { STOPWORDS } from './stopwords';

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

/** Up to 3 key words from the prompt: numbers/years, proper nouns, bold words, the longest content word. */
export function autoHighlights(card: Pick<Card, 'term' | 'prompt'>, boldWords: string[] = []): string[] {
  const prompt = stripMarkup(card.prompt);
  const words = [...prompt.matchAll(WORD)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
  const termN = new Set(normalize(stripMarkup(card.term)).split(' '));
  const pick: string[] = [];
  const add = (w: string) => {
    const n = normalize(w);
    if (!n || STOPWORDS.has(n) || termN.has(n)) return;
    if (pick.some((p) => normalize(p) === n)) return;
    if (pick.length < 3) pick.push(w);
  };
  for (const { w } of words) if (/\d/.test(w)) add(w);
  const boldN = new Set(boldWords.map((b) => normalize(b)));
  for (const { w } of words) if (boldN.has(normalize(w))) add(w);
  words.forEach(({ w, i }) => {
    const sentenceStart = i === 0 || /[.!?:]\s*$/.test(prompt.slice(0, i));
    if (!sentenceStart && /^\p{Lu}/u.test(w) && w.length > 1) add(w);
  });
  const longest = [...words].filter(({ w }) => !STOPWORDS.has(normalize(w))).sort((a, b) => b.w.length - a.w.length)[0];
  if (longest) add(longest.w);
  return [stripMarkup(card.term), ...pick];
}

/** The definition highlights (everything except the term). */
export function defHighlights(card: Pick<Card, 'term'>, hl: string[]): string[] {
  const t = normalize(stripMarkup(card.term));
  return hl.filter((h) => normalize(h) !== t);
}

/** Bold words from the reviewer definition linked to this card. */
export function boldWordsIn(markup: string): string[] {
  const out: string[] = [];
  for (const m of markup.matchAll(/\*\*(.+?)\*\*/g)) out.push(...stripMarkup(m[1]).split(/\s+/));
  return out.filter(Boolean);
}

/** Progressive testing: once a card is at box ≥ 2, sometimes blank a definition word instead of the term. */
export function chooseBlank(box: number, hl: string[], term: string, rng: () => number = Math.random): { kind: 'term' } | { kind: 'def'; word: string } {
  const defs = defHighlights({ term }, hl).filter((h) => h.split(/\s+/).length <= 3);
  if (box >= 2 && defs.length && rng() < 0.35) return { kind: 'def', word: defs[Math.floor(rng() * defs.length)] };
  return { kind: 'term' };
}

/** Replace the first case/accent-insensitive occurrence of `word` in `text` with a blank. */
export function blankOut(text: string, word: string, blank = '____'): string {
  const target = normalize(word);
  if (!target) return text;
  const parts = target.split(' ');
  const toks = [...text.matchAll(WORD)];
  for (let i = 0; i + parts.length <= toks.length; i++) {
    if (parts.every((p, k) => normalize(toks[i + k][0]) === p)) {
      const start = toks[i].index ?? 0;
      const last = toks[i + parts.length - 1];
      const end = (last.index ?? 0) + last[0].length;
      return text.slice(0, start) + blank + text.slice(end);
    }
  }
  return text;
}

/** Split text into segments with highlight flags (for green highlighting). */
export function highlightSegments(text: string, hl: string[]): { text: string; hl: boolean }[] {
  const targets = hl.map((h) => normalize(h).split(' ')).filter((t) => t[0]);
  const toks = [...text.matchAll(WORD)];
  const marks: [number, number][] = [];
  for (const t of targets) {
    for (let i = 0; i + t.length <= toks.length; i++) {
      if (t.every((p, k) => normalize(toks[i + k][0]) === p)) {
        const last = toks[i + t.length - 1];
        marks.push([toks[i].index ?? 0, (last.index ?? 0) + last[0].length]);
      }
    }
  }
  marks.sort((a, b) => a[0] - b[0]);
  const out: { text: string; hl: boolean }[] = [];
  let pos = 0;
  for (const [s, e] of marks) {
    if (s < pos) continue;
    if (s > pos) out.push({ text: text.slice(pos, s), hl: false });
    out.push({ text: text.slice(s, e), hl: true });
    pos = e;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hl: false });
  return out;
}

/** Toggle one word (or phrase) in the highlight list. The term itself always stays. */
export function toggleHighlight(hl: string[], word: string, term: string): string[] {
  const n = normalize(word);
  if (!n || n === normalize(stripMarkup(term))) return hl;
  return hl.some((h) => normalize(h) === n) ? hl.filter((h) => normalize(h) !== n) : [...hl, word];
}
