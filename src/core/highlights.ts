// Green key-word highlights (Gizmo-style) and progressive blanking.
import type { Card } from '../types';
import { stripMarkup } from './markup';
import { normalize } from './normalize';
import { AUTO_HL_STOPWORDS } from './stopwords';

// a word, or one compound token: decimals (7.0), units (25°C, 50%), exponents (mc^2)
const WORD = /(?:\d+(?:\.\d+)+(?:°[CFK]?|%)?|\d+(?:°[CFK]|%)|[\p{L}\p{N}]+(?:\^[\p{L}\p{N}]+)+|[\p{L}\p{N}][\p{L}\p{N}'’-]*)/gu;

/** A green word without the sentence punctuation around it ("daughter cells." → "daughter cells"). */
export function cleanHighlight(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}(]+/u, '').replace(/[^\p{L}\p{N})%°]+$/u, '');
}

/** Up to 3 key words from the prompt: numbers/years, proper nouns, bold words, the longest content word. */
export function autoHighlights(card: Pick<Card, 'term' | 'prompt'>, boldWords: string[] = []): string[] {
  const prompt = stripMarkup(card.prompt);
  const words = [...prompt.matchAll(WORD)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
  const termN = new Set(normalize(stripMarkup(card.term)).split(' '));
  const pick: string[] = [];
  const add = (w: string): boolean => {
    const n = normalize(w);
    if (!n || AUTO_HL_STOPWORDS.has(n) || n.split(' ').every((x) => termN.has(x))) return false;
    if (pick.some((p) => normalize(p) === n)) return false;
    if (pick.length >= 3) return false;
    pick.push(w);
    return true;
  };
  for (const { w } of words) if (/\d/.test(w)) add(w);
  // (bold is formatting only: boldWords is kept for old callers and is not used to pick green words)
  void boldWords;
  // names stay whole: "Emilio Aguinaldo", "Calvin Cycle" (capitalized words in a row, not at a sentence start)
  for (let k = 0; k < words.length; k++) {
    const { w, i } = words[k];
    const sentenceStart = i === 0 || /[.!?:]\s*$/.test(prompt.slice(0, i));
    if (sentenceStart || !/^\p{Lu}/u.test(w) || w.length < 2) continue;
    let end = k;
    while (end + 1 < words.length && end - k < 3 && /^\p{Lu}/u.test(words[end + 1].w) && /^\s+$/.test(prompt.slice(words[end].i + words[end].w.length, words[end + 1].i))) end++;
    add(prompt.slice(i, words[end].i + words[end].w.length));
    k = end;
  }
  // then the longest content words, trying the next one when a word is the term or already picked
  const longest = words.filter(({ w }) => !AUTO_HL_STOPWORDS.has(normalize(w)) && !termN.has(normalize(w))).sort((a, b) => b.w.length - a.w.length);
  for (const { w } of longest) if (pick.length >= 3 || add(w)) break;
  return [stripMarkup(card.term), ...pick];
}

/** Auto-picked key words of a definition (never the term): numbers, proper nouns, bold words, the longest word. */
export function autoPicks(card: Pick<Card, 'term' | 'prompt'>, boldWords: string[] = []): string[] {
  const t = normalize(stripMarkup(card.term));
  return autoHighlights(card, boldWords).filter((h) => h && normalize(h) !== t);
}

/** The definition highlights (everything except the term). */
function defHighlights(card: Pick<Card, 'term'>, hl: string[]): string[] {
  const t = normalize(stripMarkup(card.term));
  return hl.filter((h) => normalize(h) !== t);
}

/** Bold phrases from reviewer markup, kept whole ("**Emilio Aguinaldo**" stays one phrase). */
export function boldWordsIn(markup: string): string[] {
  const out: string[] = [];
  for (const m of markup.matchAll(/\*\*(.+?)\*\*/g)) {
    const t = stripMarkup(m[1])
      .replace(/\s+/g, ' ')
      .replace(/^[\s,.;:–—-]+|[\s,.;:–—-]+$/g, '')
      .trim();
    if (t) out.push(t);
  }
  return out;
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
  const toks = wordSpans(text);
  const marks: [number, number][] = [];
  for (const h of hl) marks.push(...findSpans(text, h, toks));
  // same start: the longer phrase wins (as in the blanks), so "Calvin cycle" is not cut to "Calvin"
  marks.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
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

/** Tapping a green mark removes every green word inside it (neighbouring words are drawn as one mark). */
export function removeInside(hl: string[], markText: string): string[] {
  return hl.filter((h) => !containsPhrase(markText, h));
}

/** Toggle one word (or phrase) in the highlight list: add it, or remove it (the term too). */
export function toggleHighlight(hl: string[], word: string, _term?: string): string[] {
  const w = cleanHighlight(word);
  const n = normalize(w);
  if (!n) return hl;
  return hl.some((h) => normalize(h) === n) ? hl.filter((h) => normalize(h) !== n) : [...hl, w];
}

// ---------------------------------------------------------------------------
// v3: blanking every occurrence, numbered blanks, default highlights

interface Tok {
  n: string; // one normalized word
  start: number;
  end: number;
}

/** Words of `text` with their character spans (a token like "Lam-ang" yields two words on one span). */
function wordSpans(text: string): Tok[] {
  const out: Tok[] = [];
  for (const m of text.matchAll(WORD)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    for (const n of normalize(m[0]).split(' ').filter(Boolean)) out.push({ n, start, end });
  }
  return out;
}

/** Character spans where the word sequence `phrase` occurs (case/accent-insensitive, whole words). */
export function findSpans(text: string, phrase: string, toks: Tok[] = wordSpans(text)): [number, number][] {
  const target = normalize(phrase).split(' ').filter(Boolean);
  if (!target.length) return [];
  const out: [number, number][] = [];
  for (let i = 0; i + target.length <= toks.length; i++) {
    if (!target.every((t, k) => toks[i + k].n === t)) continue;
    const st = toks[i].start;
    let en = toks[i + target.length - 1].end;
    // "Katipunan (KKK)" → include the closing parenthesis too
    if (text.slice(st, en).includes('(') && text[en] === ')') en++;
    out.push([st, en]);
  }
  return out;
}

/** Every accepted spelling of an answer: as written, without (…), an acronym/year inside (…), either side of " / " or " o ", alts. */
export function answerVariants(answer: string, alts: string[] = []): string[] {
  const term = stripMarkup(answer).trim();
  const out = new Set<string>();
  const add = (s: string) => {
    const t = s.replace(/\s+/g, ' ').trim();
    if (t && normalize(t)) out.add(t);
  };
  add(term);
  const noParen = term.replace(/\([^)]*\)/g, ' ');
  add(noParen);
  for (const m of term.matchAll(/\(([^)]*)\)/g)) {
    const inside = m[1].trim();
    if (/^[A-Z]{2,6}$/.test(inside) || /^\d{4}$/.test(inside)) add(inside);
  }
  for (const base of [term, noParen]) for (const sep of [' / ', ' o ']) if (base.includes(sep)) base.split(sep).forEach(add);
  alts.forEach((a) => add(stripMarkup(a)));
  return [...out];
}

type Ans = string | { answer: string; alts?: string[] };

/** Replace spans of answers with labels. Longest variants win; overlapping matches are merged into one blank. */
function replaceAnswers(text: string, answers: Ans[], label: (i: number) => string): string {
  const toks = wordSpans(text);
  const marks: { s: number; e: number; i: number; len: number }[] = [];
  answers.forEach((a, i) => {
    const vars = typeof a === 'string' ? answerVariants(a) : answerVariants(a.answer, a.alts);
    for (const v of vars) for (const [s, e] of findSpans(text, v, toks)) marks.push({ s, e, i, len: e - s });
  });
  if (!marks.length) return text;
  marks.sort((a, b) => a.s - b.s || b.len - a.len);
  const kept: typeof marks = [];
  for (const m of marks) {
    const last = kept[kept.length - 1];
    if (last && m.s < last.e) {
      last.e = Math.max(last.e, m.e);
      last.i = Math.min(last.i, m.i);
      continue;
    }
    kept.push({ ...m });
  }
  let out = '';
  let pos = 0;
  for (const m of kept) {
    out += text.slice(pos, m.s) + label(m.i);
    pos = m.e;
  }
  return out + text.slice(pos);
}

/** Blank EVERY occurrence of each answer and all its accepted variants (case/accent-insensitive). */
export function blankAll(text: string, answers: Ans[], blank = '____'): string {
  return replaceAnswers(text, answers, () => blank);
}

/** Numbered blanks "[1] ____" for definition-style cards. */
export function blankNumbered(text: string, answers: Ans[]): string {
  return replaceAnswers(text, answers, (i) => `[${i + 1}] ____`);
}

/** True when `phrase` occurs as whole words in `text`. */
export function containsPhrase(text: string, phrase: string): boolean {
  return findSpans(text, phrase).length > 0;
}

/** Keep only highlights of 1–4 words that appear in the card's term or prompt; drop duplicates. */
export function filterHighlights(hl: unknown, card: Pick<Card, 'term' | 'prompt'>): string[] {
  if (!Array.isArray(hl)) return [];
  const term = stripMarkup(card.term);
  const prompt = stripMarkup(card.prompt);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const h of hl) {
    if (typeof h !== 'string') continue;
    const t = cleanHighlight(stripMarkup(h));
    const n = normalize(t);
    const words = n.split(' ').filter(Boolean).length;
    if (!n || words > 4 || seen.has(n)) continue;
    if (!containsPhrase(term, t) && !containsPhrase(prompt, t)) continue;
    seen.add(n);
    out.push(t);
  }
  return out;
}

/** Default green words: the pack's highlights; else the term when it appears in the prompt (cloze);
 *  else the bold phrases of the linked reviewer definition that appear in the prompt; else none. */
/**
 * The ONE place that decides a card's green words, used by every screen (Page, List, Cards, Table, Pack Studio,
 * Document/Cover, Learn, Blurt). Order: his saved edit, then the pack's own list ([] = he removed them all),
 * then the term when it is in the definition, then up to 3 auto-picked key words (auto = true).
 * Question cards never get automatic green words (their term is the answer).
 */
export function resolveHighlights(
  card: Pick<Card, 'term' | 'prompt' | 'highlights'> & { kind?: Card['kind'] },
  edit?: { highlights?: string[] },
): { hl: string[]; auto: boolean } {
  if (edit?.highlights !== undefined) return { hl: edit.highlights, auto: false };
  if (card.highlights !== undefined) return { hl: filterHighlights(card.highlights, card), auto: false };
  if (card.kind === 'Q') return { hl: [], auto: false };
  const d = defaultHighlights(card);
  if (d.length) return { hl: d, auto: false };
  return { hl: autoPicks(card, []).slice(0, 3), auto: true };
}

export function defaultHighlights(card: Pick<Card, 'term' | 'prompt' | 'highlights'>, linkedDefMarkup?: string): string[] {
  const own = filterHighlights(card.highlights, card);
  if (own.length) return own;
  const term = stripMarkup(card.term);
  if (term && containsPhrase(stripMarkup(card.prompt), term.replace(/\([^)]*\)/g, ' ').trim() || term)) return [term.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()];
  void linkedDefMarkup; // bold is formatting only: it never decides what is a green word
  return [];
}
