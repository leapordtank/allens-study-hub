// Offline free-recall checking (R8). Grades are only suggestions; she can change any of them.
import type { Block, Card, Lesson, StudyMode, StudyStyle } from '../types';
import { defOnly, displayTitle } from './cardinfo';
import { resolveHighlights } from './highlights';
import { accepted } from './grade';
import { fuzzyEq, looseEq } from './fuzzy';
import { tokens } from './normalize';
import { contentWords } from './stopwords';
import { blocksText, linkCard } from './blocks';
import { stripMarkup } from './markup';

export type FactGrade = 'recalled' | 'partial' | 'missed';

export interface Fact {
  id: string;
  term: string;
  def: string;
  cardIds: string[];
  source: 'defs' | 'card' | 'table';
  /** definition-only cards: the green words are what gets checked (the term is just a title) */
  green?: string[];
}

export interface FactOpts {
  /** the pack's study style: 'defonly' checks green words instead of the term */
  style?: StudyStyle;
  /** green words of a card (his edits first); defaults to the pack's / auto-picked ones */
  hlOf?: (c: Card) => string[];
}

export function buildFacts(lesson: Lesson, allCards: Card[], opts: FactOpts = {}): Fact[] {
  const cards = allCards.filter((c) => c.lesson === lesson.id);
  const style = opts.style ?? 'termdef';
  const greenOf = (c: Card): string[] => {
    return opts.hlOf ? opts.hlOf(c) : resolveHighlights(c).hl;
  };
  const mk = (id: string, term: string, def: string, card: Card | undefined, source: Fact['source']): Fact =>
    card && defOnly(card, style === 'both' ? 'termdef' : style)
      ? { id, term: displayTitle(card), def: stripMarkup(card.prompt), cardIds: [card.id], source, green: greenOf(card) }
      : { id, term, def, cardIds: card ? [card.id] : [], source };
  const facts: Fact[] = [];
  const linked = new Set<string>();
  const off = (x: { exclude?: StudyMode[] } | undefined) => !!x?.exclude?.includes('blurt');
  // defs rows first (same order as the reviewer), then table rows; blocks / rows left out of Blurt are skipped
  const defs: { term: string; def: Block[] }[] = [];
  const rows: Block[][][] = [];
  const walk = (blocks: Block[], inherited: boolean) => {
    for (const b of blocks) {
      const skip = inherited || off(b);
      if (b.type === 'defs') for (const it of b.items ?? []) {
        const card = linkCard(it.term, blocksText(it.def), cards);
        if (skip || off(it)) {
          if (card) linked.add(card.id); // its card stays out too
          continue;
        }
        defs.push(it);
      }
      if (b.type === 'table' && !skip) rows.push(...(b.rows ?? []));
      if (b.type === 'side') walk(b.text ?? [], skip);
      if (b.type === 'row') (b.cols ?? []).forEach((c) => walk(c, skip));
    }
  };
  walk(lesson.blocks, false);
  const defOrder = [...defs];
  for (const d of defOrder) {
    const defText = blocksText(d.def);
    const card = linkCard(d.term, defText, cards);
    if (card) linked.add(card.id);
    facts.push(mk('d' + facts.length, stripMarkup(d.term), defText, card, 'defs'));
  }
  for (const row of rows) {
    if (!row.length) continue;
    const term = blocksText(row[0]);
    const def = row.slice(1).map(blocksText).join(' · ');
    if (!term.trim()) continue;
    const card = linkCard(term, def, cards);
    if (card) linked.add(card.id);
    facts.push(mk('t' + facts.length, term, def, card, 'table'));
  }
  for (const c of cards) {
    if (linked.has(c.id) || off(c)) continue;
    facts.push(mk('c' + facts.length, stripMarkup(c.term), stripMarkup(c.prompt), c, 'card'));
  }
  return facts;
}

export interface FactResult {
  fact: Fact;
  grade: FactGrade;
  termMatched: boolean;
  defPct: number;
  matched: string[]; // normalized fact words that were found in the blurt
}

function words(s: string): string[] {
  const cw = contentWords(s);
  return cw.length ? cw : tokens(s);
}

/** One fact against what he wrote: each line/sentence is checked on its own (words scattered across the page don't add up). */
function matchFact(windows: string[][], fact: Fact, cardsById?: Map<string, Card>, common: Set<string> = new Set()): FactResult {
  let best: FactResult | null = null;
  const rank = (r: FactResult) => ORDER[r.grade] * 10 + r.defPct;
  for (const w of windows.length ? windows : [[]]) {
    const r = matchWindow(w, fact, cardsById, common);
    if (!best || rank(r) > rank(best)) best = r;
  }
  return best!;
}

function matchWindow(blurtToks: string[], fact: Fact, cardsById?: Map<string, Card>, common: Set<string> = new Set()): FactResult {
  const has = (w: string) => blurtToks.some((b) => looseEq(b, w));
  // a term must be the term (typos ok), not just a word with the same ending ("ribosome" is not "lysosome")
  const hasT = (w: string) => blurtToks.some((b) => fuzzyEq(b, w));
  if (fact.green?.length) {
    // definition only: each green word must be recalled (every one of its content words)
    const found = fact.green.filter((g) => {
      const gw = words(g);
      return gw.length > 0 && gw.every(has);
    });
    const pct = found.length / fact.green.length;
    const matched = fact.green.flatMap((g) => (found.includes(g) ? words(g) : []));
    return { fact, grade: pct >= 0.99 ? 'recalled' : found.length ? 'partial' : 'missed', termMatched: pct >= 0.99, defPct: pct, matched };
  }
  const variants = new Set<string>([fact.term, fact.term.replace(/\([^)]*\)/g, ' ')]);
  for (const id of fact.cardIds) {
    const c = cardsById?.get(id);
    if (c) accepted(c).forEach((v) => variants.add(v));
  }
  const matched = new Set<string>();
  let termMatched = false;
  for (const v of variants) {
    const tw = words(v);
    if (tw.length && tw.every(hasT)) {
      termMatched = true;
      tw.forEach((w) => matched.add(w));
    }
  }
  // the parenthetical part of a term (a year, an acronym) is optional for weighting
  const bare = fact.term.replace(/\([^)]*\)/g, ' ').trim();
  const termWords = words(bare || fact.term);
  const termHits = termWords.filter(hasT);
  termHits.forEach((w) => matched.add(w));
  // words that appear in most facts of the lesson ("cell", "process") prove nothing on their own
  const defWords = [...new Set(contentWords(fact.def))].filter((w) => !common.has(w) || termWords.includes(w));
  const defHits = defWords.filter(has);
  defHits.forEach((w) => matched.add(w));
  const defPct = defWords.length ? defHits.length / defWords.length : termMatched ? 1 : 0;
  // term words weigh 2×
  const weighted = (2 * termHits.length + defHits.length) / Math.max(1, 2 * termWords.length + defWords.length);
  let grade: FactGrade = 'missed';
  if (termMatched && defPct >= 0.5) grade = 'recalled';
  else if (termMatched || weighted >= 0.25) grade = 'partial';
  return { fact, grade, termMatched, defPct, matched: [...matched] };
}

export function checkBlurt(text: string, facts: Fact[], cards: Card[]): FactResult[] {
  const windows = text.split(/[\n.!?;]+/).map(tokens).filter((w) => w.length);
  const byId = new Map(cards.map((c) => [c.id, c]));
  // a word used by more than half of the facts (3 or more) is too common to count as recall
  const df = new Map<string, number>();
  for (const f of facts) for (const w of new Set(contentWords(`${f.term} ${f.def}`))) df.set(w, (df.get(w) ?? 0) + 1);
  const common = new Set([...df].filter(([, n]) => n >= 3 && n > facts.length / 2).map(([w]) => w));
  return facts.map((f) => matchFact(windows, f, byId, common));
}

const ORDER: Record<FactGrade, number> = { missed: 0, partial: 1, recalled: 2 };
export function sortResults(r: FactResult[]): FactResult[] {
  return [...r].sort((a, b) => ORDER[a.grade] - ORDER[b.grade]);
}

export function blurtScore(r: { grade: FactGrade }[]): { recalled: number; total: number; pct: number; partial: number } {
  const recalled = r.filter((x) => x.grade === 'recalled').length;
  const partial = r.filter((x) => x.grade === 'partial').length;
  const total = r.length;
  return { recalled, total, pct: total ? Math.round((recalled / total) * 100) : 0, partial };
}

export function nextGrade(g: FactGrade): FactGrade {
  return g === 'missed' ? 'partial' : g === 'partial' ? 'recalled' : 'missed';
}

/** The words shown on the blurt screen: key terms, or the lesson's card terms. */
export function blurtCues(lesson: Lesson, cards: Card[]): string[] {
  if (lesson.keyTerms.length) return lesson.keyTerms;
  return cards.filter((c) => c.lesson === lesson.id).map((c) => displayTitle(c));
}
