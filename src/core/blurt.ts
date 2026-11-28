// Offline free-recall checking (R8). Grades are only suggestions; she can change any of them.
import type { Card, Lesson } from '../types';
import { accepted } from './grade';
import { looseEq } from './fuzzy';
import { tokens } from './normalize';
import { contentWords } from './stopwords';
import { blocksText, lessonDefs, linkCard, walkBlocks } from './blocks';
import { stripMarkup } from './markup';

export type FactGrade = 'recalled' | 'partial' | 'missed';

export interface Fact {
  id: string;
  term: string;
  def: string;
  cardIds: string[];
  source: 'defs' | 'card' | 'table';
}

export function buildFacts(lesson: Lesson, allCards: Card[]): Fact[] {
  const cards = allCards.filter((c) => c.lesson === lesson.id);
  const facts: Fact[] = [];
  const linked = new Set<string>();
  for (const d of lessonDefs(lesson, cards)) {
    const ids = d.cardId ? [d.cardId] : [];
    ids.forEach((i) => linked.add(i));
    facts.push({ id: `d${facts.length}`, term: stripMarkup(d.term), def: d.defText, cardIds: ids, source: 'defs' });
  }
  walkBlocks(lesson.blocks, (b) => {
    if (b.type !== 'table') return;
    for (const row of b.rows ?? []) {
      if (!row.length) continue;
      const term = blocksText(row[0]);
      const def = row.slice(1).map(blocksText).join(' · ');
      if (!term.trim()) continue;
      const card = linkCard(term, def, cards);
      if (card) linked.add(card.id);
      facts.push({ id: `t${facts.length}`, term, def, cardIds: card ? [card.id] : [], source: 'table' });
    }
  });
  for (const c of cards) {
    if (linked.has(c.id)) continue;
    facts.push({ id: `c${facts.length}`, term: stripMarkup(c.term), def: stripMarkup(c.prompt), cardIds: [c.id], source: 'card' });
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

export function matchFact(blurtToks: string[], fact: Fact, cardsById?: Map<string, Card>): FactResult {
  const has = (w: string) => blurtToks.some((b) => looseEq(b, w));
  const variants = new Set<string>([fact.term, fact.term.replace(/\([^)]*\)/g, ' ')]);
  for (const id of fact.cardIds) {
    const c = cardsById?.get(id);
    if (c) accepted(c).forEach((v) => variants.add(v));
  }
  const matched = new Set<string>();
  let termMatched = false;
  for (const v of variants) {
    const tw = words(v);
    if (tw.length && tw.every(has)) {
      termMatched = true;
      tw.forEach((w) => matched.add(w));
    }
  }
  // the parenthetical part of a term (a year, an acronym) is optional for weighting
  const bare = fact.term.replace(/\([^)]*\)/g, ' ').trim();
  const termWords = words(bare || fact.term);
  const termHits = termWords.filter(has);
  termHits.forEach((w) => matched.add(w));
  const defWords = [...new Set(contentWords(fact.def))];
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
  const toks = tokens(text);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return facts.map((f) => matchFact(toks, f, byId));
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
  return cards.filter((c) => c.lesson === lesson.id).map((c) => stripMarkup(c.term));
}
