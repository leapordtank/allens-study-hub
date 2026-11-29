// Cover (Recite) planning: which words of the reviewer are hidden behind tap-to-reveal chips.
// Pure functions, shared by the Reviewer (rendering) and the toolbar counters / tests.
import type { Block, Card, CoverSide, Lesson } from '../types';
import { stripMarkup } from './markup';
import { autoPicks, answerVariants, boldWordsIn, findSpans } from './highlights';
import { headingCount, lessonDefs } from './blocks';

export type CoverLevel = 0 | 1 | 2 | 3; // 0 = no key-word chips (only explicit blanks), 1..3 as in the app

export interface Seg {
  text: string;
  hide: boolean;
}

export interface TextOpts {
  level: CoverLevel;
  /** extra phrases to hide (green words of the linked card) */
  extra?: string[];
  /** the term of a definition: blanked inside its own definition (every variant) */
  blankTerms?: string[];
}

const WORD = /[\p{L}\p{N}]+/gu;
export const wordCount = (s: string): number => (s.match(WORD) ?? []).length;

function sentences(plain: string): [number, number][] {
  const out: [number, number][] = [];
  const re = /[^.!?]+(?:[.!?]+(?=\s|$)|$)/g;
  for (const m of plain.matchAll(re)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const t = raw.trim();
    if (!wordCount(t)) continue;
    const st = (m.index ?? 0) + lead;
    out.push([st, st + t.length]);
  }
  return out;
}

function merge(spans: [number, number][]): [number, number][] {
  const s = [...spans].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  const out: [number, number][] = [];
  for (const sp of s) {
    const last = out[out.length - 1];
    if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
    else out.push([...sp]);
  }
  return out;
}

/** Split a text (with **bold** markup) into visible and hidden segments. */
export function segmentText(markup: string, o: TextOpts): Seg[] {
  const plain = stripMarkup(markup);
  if (!wordCount(plain)) return [{ text: plain, hide: false }];
  let spans: [number, number][] = [];
  const sents = sentences(plain);
  if (o.level === 3) spans = sents;
  else if (o.level >= 1) {
    const keys = [...boldWordsIn(markup), ...(o.extra ?? [])];
    for (const k of keys) spans.push(...findSpans(plain, k));
    if (o.level === 2) {
      // sentences with no bold or green word: hide up to 3 auto-picked key words
      for (const [a, b] of sents) {
        if (spans.some(([x, y]) => x >= a && y <= b)) continue;
        const sentence = plain.slice(a, b);
        for (const pick of autoPicks({ term: '', prompt: sentence }).slice(0, 3)) {
          const hit = findSpans(sentence, pick)[0];
          if (hit) spans.push([a + hit[0], a + hit[1]]);
        }
      }
    }
  }
  for (const t of o.blankTerms ?? []) for (const v of answerVariants(t)) spans.push(...findSpans(plain, v));
  const merged = merge(spans);
  const out: Seg[] = [];
  let at = 0;
  for (const [a, b] of merged) {
    if (a > at) out.push({ text: plain.slice(at, a), hide: false });
    out.push({ text: plain.slice(a, b), hide: true });
    at = b;
  }
  if (at < plain.length) out.push({ text: plain.slice(at), hide: false });
  return out;
}

/** The term plus the card's alts: every spelling that must be blanked inside the definition. */
export const termVariants = (term: string, alts: string[] = []): string[] => [...new Set([...answerVariants(term, alts)])].filter(Boolean);

/** How a definition's text is covered for each Cover side. null = shown as it is. */
export function defTextOpts(side: CoverSide, level: CoverLevel, term: string, card?: Card, greens: string[] = []): TextOpts | null {
  if (side === 'terms') return { level: level === 3 ? 3 : 0, blankTerms: term.trim() ? termVariants(term, card?.alts) : [] };
  if (side === 'keys') return { level, extra: greens };
  return level === 3 ? { level: 3 } : null; // 'defs' / 'both': the whole definition sits behind one chip; revealed text is plain
}

export interface CoverStats {
  words: number; // body words (headings, captions and key-term lines are not counted)
  covered: number;
  chips: number;
}

export interface CoverSettings {
  side: CoverSide;
  level: 1 | 2 | 3;
}

const TEXT_BLOCKS = new Set(['p', 'note']);

/** Counts covered / total body words with exactly the rules the Reviewer uses. */
export function coverStats(lessons: Lesson[], cards: Card[], cs: CoverSettings, greensOf: (c: Card) => string[] = (c) => c.highlights ?? []): CoverStats {
  const st: CoverStats = { words: 0, covered: 0, chips: 0 };
  const addText = (markup: string, o: TextOpts | null) => {
    const plain = stripMarkup(markup);
    const total = wordCount(plain);
    st.words += total;
    if (!o) return;
    for (const s of segmentText(markup, o))
      if (s.hide) {
        st.covered += wordCount(s.text);
        st.chips++;
      }
  };
  const walk = (blocks: Block[], lesson: Lesson) => {
    blocks.forEach((b, i) => {
      if (b.exclude?.includes('recite')) {
        walkCount(b);
        return;
      }
      const counted = b.type === 'list' && ((blocks[i - 1]?.type === 'h2' && headingCount((blocks[i - 1] as { text: string }).text)) || b.count);
      if (TEXT_BLOCKS.has(b.type)) addText((b as { text: string }).text, { level: cs.level });
      else if (b.type === 'list') {
        if (counted) {
          const w = b.items.reduce((n, it) => n + wordCount(stripMarkup(it.text)), 0);
          st.words += w;
          st.covered += w;
          st.chips += b.items.length;
        } else for (const it of b.items) addText(it.text, { level: cs.level });
      } else if (b.type === 'defs') {
        const refs = lessonDefs({ ...lesson, blocks: [b] }, cards);
        b.items.forEach((it, n) => {
          const card = refs[n]?.cardId ? cards.find((c) => c.id === refs[n].cardId) : undefined;
          const termW = wordCount(stripMarkup(it.term));
          const defMarkup = it.def.map((x) => ('text' in x && typeof x.text === 'string' ? x.text : '')).join(' ');
          if (it.exclude?.includes('recite')) {
            st.words += termW + wordCount(stripMarkup(defMarkup));
            return;
          }
          st.words += termW;
          if (cs.side === 'terms' || cs.side === 'both') {
            st.covered += termW;
            st.chips++;
          }
          if (cs.side === 'defs' || cs.side === 'both') {
            const w = wordCount(stripMarkup(defMarkup));
            st.words += w;
            st.covered += w;
            st.chips++;
          } else addText(defMarkup, defTextOpts(cs.side, cs.level, it.term, card, card ? greensOf(card) : []));
        });
      } else if (b.type === 'table') {
        const cover = new Set(b.cover ?? (b.firstCol && cs.side === 'terms' ? [0] : []));
        const cell = (blocks2: Block[], hideAll: boolean) => {
          const t = blocks2.map((x) => ('text' in x && typeof x.text === 'string' ? x.text : '')).join(' ');
          if (hideAll) {
            const w = wordCount(stripMarkup(t));
            st.words += w;
            st.covered += w;
            if (w) st.chips++;
          } else addText(t, { level: cs.level });
        };
        b.rows.forEach((r) => r.forEach((c, ci) => cell(c, cover.has(ci))));
        b.head.forEach((c) => {
          const t = c.map((x) => ('text' in x && typeof x.text === 'string' ? x.text : '')).join(' ');
          st.words += wordCount(stripMarkup(t)); // header cells stay visible
        });
      } else if (b.type === 'side') walk(b.text ?? [], lesson);
      else if (b.type === 'row') (b.cols ?? []).forEach((c) => walk(c, lesson));
    });
  };
  const walkCount = (b: Block) => {
    const t = JSON.stringify(b);
    for (const m of t.matchAll(/"(?:text|term)":"((?:[^"\\]|\\.)*)"/g)) st.words += wordCount(stripMarkup(m[1]));
  };
  for (const l of lessons) walk(l.blocks, l);
  return st;
}
