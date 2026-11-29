// Small helpers for cards that may have no term (definition only).
import type { Card, ReviewPack, StudyStyle } from '../types';
import { stripMarkup } from './markup';

export const isTermless = (c: Pick<Card, 'term'>): boolean => !stripMarkup(c.term).trim();

/**
 * Title used only in lists (Card Editor, Today, Library, Blurt cues): the term, or the first words
 * of the definition. Never shown inside a question and never used as an answer.
 */
export function displayTitle(c: Pick<Card, 'term' | 'prompt'>, words = 5): string {
  const t = stripMarkup(c.term).trim();
  if (t) return t;
  const w = stripMarkup(c.prompt).replace(/\s+/g, ' ').trim().split(' ');
  return w.slice(0, words).join(' ') + (w.length > words ? '…' : '');
}

/** The effective style of a pack: its own setting, else the global default. */
export function packStyle(pack: Pick<ReviewPack, 'studyStyle'> | undefined | null, globalDefault: StudyStyle = 'termdef'): StudyStyle {
  return pack?.studyStyle ?? globalDefault;
}

/** A card is studied "definition only" when the pack says so or it has no term. */
export const defOnly = (c: Pick<Card, 'term'>, style: StudyStyle): boolean => style === 'defonly' || isTermless(c);

/** "Both": a card with a term alternates, term + definition one time and definition only the next (by how often it was asked). */
export const styleFor = (style: StudyStyle, timesAsked: number): StudyStyle => (style === 'both' ? (timesAsked % 2 === 0 ? 'termdef' : 'defonly') : style);
