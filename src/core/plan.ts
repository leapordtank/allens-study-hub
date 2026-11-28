// The daily plan shown on Today (7.4). Pure: data in, plan out.
import type { CardState, LessonState, LogEntry, PackRecord } from '../types';
import { addDays, daysBetween } from './dates';
import { isDue, mastery } from './scheduler';

export type PlanKind = 'blurt' | 'learn' | 'read' | 'new' | 'recite';

export interface PlanItem {
  key: string;
  kind: PlanKind;
  packId: string;
  lessonId: string;
  lessonTitle: string;
  count: number;
  minutes: number;
  label: string;
  done: boolean;
  fromBlurt?: boolean;
}

export interface PackPlan {
  packId: string;
  title: string;
  examDate?: string;
  examIn?: number;
  mastery: { new: number; learning: number; mastered: number };
  items: PlanItem[];
  examTomorrow: boolean;
  examToday: boolean;
}

export interface Plan {
  packs: PackPlan[];
  allDone: boolean;
  nextReview?: string;
}

export interface PlanPackInput {
  pack: PackRecord;
  states: Map<string, CardState>;
  lessonStates: Map<string, LessonState>;
}

export interface PlanInput {
  packs: PlanPackInput[];
  today: string;
  newPerDay: number;
  mcFirst: boolean;
  logsToday: LogEntry[];
}

const TYPED_S = 20;
const MC_S = 8;

function mins(sec: number): number {
  return Math.max(1, Math.round(sec / 60));
}

export function buildPlan(inp: PlanInput): Plan {
  const { today } = inp;
  let introducedToday = 0;
  for (const p of inp.packs) for (const s of p.states.values()) if (s.introduced === today) introducedToday++;
  let newLeft = Math.max(0, inp.newPerDay - introducedToday);
  const typedToday = new Set(inp.logsToday.filter((l) => l.mode === 'typed' || l.mode === 'mc').map((l) => `${l.packId}|${l.lessonId}`));
  const newCost = (inp.mcFirst ? MC_S : 0) + 2 * TYPED_S;

  const sorted = [...inp.packs].sort((a, b) => {
    const ea = a.pack.examDate && a.pack.examDate >= today ? a.pack.examDate : '9999';
    const eb = b.pack.examDate && b.pack.examDate >= today ? b.pack.examDate : '9999';
    return ea.localeCompare(eb) || b.pack.updatedAt - a.pack.updatedAt;
  });

  let nextReview: string | undefined;
  const packs: PackPlan[] = [];
  for (const { pack, states, lessonStates } of sorted) {
    const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
    const examIn = exam ? daysBetween(today, exam) : undefined;
    const eve = examIn === 1;
    const m = { new: 0, learning: 0, mastered: 0 };
    const blurts: PlanItem[] = [];
    const learns: PlanItem[] = [];
    const firsts: PlanItem[] = [];
    const recites: PlanItem[] = [];
    for (const lesson of pack.data.lessons) {
      const cards = pack.data.cards.filter((c) => c.lesson === lesson.id);
      const ls = lessonStates.get(lesson.id);
      let due = 0;
      let dueNew = 0;
      let newCards = 0;
      let introducedHere = 0;
      let studied = false;
      for (const c of cards) {
        const s = states.get(c.id);
        const box = s?.box ?? 0;
        m[mastery(box)]++;
        if (box > 0) studied = true;
        if (s?.introduced === today) introducedHere++;
        if (s && isDue(s, today, exam)) {
          due++;
          if (box === 0) dueNew++;
        } else if (!s && eve) {
          due++;
          dueNew++;
        } else if (box === 0) newCards++;
        if (s && s.box > 0 && s.due > today && (!nextReview || s.due < nextReview)) nextReview = s.due;
      }
      const base = { packId: pack.id, lessonId: lesson.id, lessonTitle: lesson.title };
      const learnedToday = typedToday.has(`${pack.id}|${lesson.id}`);
      const blurtedToday = ls?.lastBlurt === today;
      if (due > 0 || blurtedToday) {
        blurts.push({ ...base, key: `b|${pack.id}|${lesson.id}`, kind: 'blurt', count: 0, minutes: 5, label: 'Blurt', done: blurtedToday });
      }
      const gaps = blurtedToday ? (ls?.blurtGaps ?? []).length : 0;
      if (due > 0) {
        const sec = (due - dueNew) * TYPED_S + dueNew * newCost;
        learns.push({
          ...base,
          key: `l|${pack.id}|${lesson.id}`,
          kind: 'learn',
          count: due,
          minutes: mins(sec),
          label: gaps > 0 ? `Learn: ${due} cards from your blurt gaps` : `Learn: ${due} due card${due === 1 ? '' : 's'}`,
          done: false,
          fromBlurt: gaps > 0,
        });
      } else if (learnedToday && studied) {
        learns.push({ ...base, key: `l|${pack.id}|${lesson.id}`, kind: 'learn', count: 0, minutes: 0, label: 'Learn: due cards', done: true });
      }
      if (!studied && cards.length && !eve) {
        firsts.push({ ...base, key: `r|${pack.id}|${lesson.id}`, kind: 'read', count: 0, minutes: 5, label: 'First pass: read & recite', done: ls?.lastRecite === today });
      }
      if (!eve) {
        const n = Math.min(newCards, newLeft);
        newLeft -= n;
        if (n > 0)
          firsts.push({ ...base, key: `n|${pack.id}|${lesson.id}`, kind: 'new', count: n, minutes: mins(n * newCost), label: `Learn ${n} new card${n === 1 ? '' : 's'}`, done: false });
        else if (introducedHere > 0)
          firsts.push({ ...base, key: `n|${pack.id}|${lesson.id}`, kind: 'new', count: 0, minutes: 0, label: 'Learn new cards', done: true });
      }
      if (ls && ls.reciteMissed.length) {
        recites.push({
          ...base,
          key: `c|${pack.id}|${lesson.id}`,
          kind: 'recite',
          count: ls.reciteMissed.length,
          minutes: 3,
          label: `Recite: ${ls.reciteMissed.length} missed definition${ls.reciteMissed.length === 1 ? '' : 's'}`,
          done: ls.lastRecite === today,
        });
      }
    }
    const items = [...blurts, ...learns, ...firsts, ...recites];
    const hasActivity = items.length > 0 || exam !== undefined || states.size > 0;
    if (!hasActivity) continue;
    packs.push({ packId: pack.id, title: pack.title, examDate: exam, examIn, mastery: m, items, examTomorrow: eve, examToday: examIn === 0 });
  }
  const allDone = packs.every((p) => p.items.every((i) => i.done));
  return { packs, allDone, nextReview };
}

/** Consecutive study days ending today (or yesterday, so the streak isn't "lost" before she studies). */
export function streak(studyDates: Iterable<string>, today: string): number {
  const set = new Set(studyDates);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
