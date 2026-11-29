// Answer-hiding audit: before a question is shown, no answer (or accepted spelling) may be visible.
import type { Question } from './questions';
import type { DefQuestion, Blank } from './defcards';
import { answerVariants, findSpans } from './highlights';
import { normalize } from './normalize';

export interface AnswerSpec {
  answer: string;
  alts?: string[];
}

/** Strings a learner can see before answering (the correct option / true-false candidate excluded). */
export function visibleStrings(q: Question | DefQuestion, extra: string[] = []): string[] {
  const out: string[] = [...extra];
  switch (q.type) {
    case 'mc':
      out.push(q.prompt, ...q.options.filter((o) => normalize(o) !== normalize(q.answer)));
      break;
    case 'type':
      out.push(q.prompt);
      break;
    case 'flip':
      out.push(q.front);
      break;
    case 'tf':
      out.push(q.prompt);
      break;
    case 'fill':
      out.push(q.prompt, q.hint);
      break;
    case 'match':
      out.push(...q.pairs.map((p) => p.prompt), ...q.pairs.map((p) => p.full));
      break;
    case 'order':
      break;
    case 'dmc':
      out.push(q.passage.text, q.passage.label ?? '', ...q.options.filter((o) => normalize(o) !== normalize(q.answer)));
      break;
    case 'dtype':
    case 'dflip':
    case 'dtf':
      out.push(q.passage.text, q.passage.label ?? '');
      break;
    case 'dmatch':
      out.push(...q.pairs.map((p) => p.prompt), ...q.pairs.map((p) => p.full));
      break;
  }
  // blank labels like "[2] ____" are drawn as badges, not text: drop them before checking
  return out.filter(Boolean).map((t) => t.replace(/\[\d+\] ____/g, '____'));
}

/** The answers a question hides. */
export function answersOf(q: Question | DefQuestion, termAlts: string[] = []): AnswerSpec[] {
  switch (q.type) {
    case 'mc':
    case 'type':
      return [{ answer: q.answer, alts: termAlts }];
    case 'tf':
      return [{ answer: q.answer, alts: termAlts }];
    case 'flip':
      return [{ answer: q.back, alts: termAlts }];
    case 'fill':
      return [{ answer: q.answer }];
    case 'match':
      return q.pairs.map((p) => ({ answer: p.term }));
    case 'order':
      return [];
    case 'dmc':
    case 'dtf':
      return q.passage.blanks.map(blankSpec);
    case 'dtype':
    case 'dflip':
      return q.passage.blanks.map(blankSpec);
    case 'dmatch':
      return q.pairs.map((p) => ({ answer: p.answer }));
  }
}
const blankSpec = (b: Blank): AnswerSpec => ({ answer: b.answer, alts: b.alts });

/** Visible strings that contain an answer. Empty = safe. */
export function leaks(visible: string[], answers: AnswerSpec[]): { text: string; answer: string }[] {
  const out: { text: string; answer: string }[] = [];
  for (const a of answers) {
    for (const v of answerVariants(a.answer, a.alts)) {
      for (const t of visible) if (findSpans(t, v).length) out.push({ text: t, answer: v });
    }
  }
  return out;
}
