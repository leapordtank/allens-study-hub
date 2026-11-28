// Idea units: split a definition into small checkable pieces (Rawson & Dunlosky; R10).
import { fuzzyEq } from './fuzzy';
import { tokens } from './normalize';
import { contentWords } from './stopwords';

const CONJ = [' at ', ' and ', ' o ', ' or ', ' ngunit ', ' pero ', ' but '];

/** Split on ; : , (outside parentheses) and on conjunctions, then merge tiny units into a neighbour. */
export function splitIdeaUnits(text: string): string[] {
  const raw: string[] = [];
  let depth = 0;
  let buf = '';
  const flush = () => {
    if (buf.trim()) raw.push(buf.trim());
    buf = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    if (depth === 0 && (c === ';' || c === ':' || c === ',')) {
      flush();
      continue;
    }
    if (depth === 0) {
      const rest = text.slice(i).toLowerCase();
      const conj = CONJ.find((w) => rest.startsWith(w));
      if (conj) {
        flush();
        i += conj.length - 2; // keep the trailing space as a separator
        continue;
      }
    }
    buf += c;
  }
  flush();
  const units = raw.map((u) => u.replace(/[.\s]+$/, '').trim()).filter((u) => tokens(u).length);
  // merge any unit with fewer than 2 content words into its neighbour
  const merged: string[] = [];
  for (const u of units) {
    if (contentWords(u).length < 2 && merged.length) merged[merged.length - 1] += ' ' + u;
    else merged.push(u);
  }
  if (merged.length > 1 && contentWords(merged[0]).length < 2) {
    merged[1] = merged[0] + ' ' + merged[1];
    merged.shift();
  }
  return merged.length ? merged : [text.trim()];
}

export interface UnitCheck {
  text: string;
  present: boolean;
  words: string[];
  matched: string[];
}

export interface IdeaUnitResult {
  correct: boolean;
  close: boolean;
  units: UnitCheck[];
  /** normalized answer tokens that matched something (for highlighting her answer) */
  answerHits: string[];
}

export function gradeIdeaUnits(answer: string, expected: string): IdeaUnitResult {
  const ans = tokens(answer);
  const hits = new Set<string>();
  const units = splitIdeaUnits(expected).map((text): UnitCheck => {
    let words = contentWords(text);
    if (!words.length) words = tokens(text);
    const matched: string[] = [];
    for (const w of words) {
      const hit = ans.find((a) => fuzzyEq(a, w));
      if (hit) {
        matched.push(w);
        hits.add(hit);
      }
    }
    const present = words.length > 0 && matched.length / words.length >= 0.6;
    return { text, present, words, matched };
  });
  const n = units.filter((u) => u.present).length;
  const correct = ans.length > 0 && n === units.length;
  return { correct, close: !correct && n / units.length >= 0.7, units, answerHits: [...hits] };
}
