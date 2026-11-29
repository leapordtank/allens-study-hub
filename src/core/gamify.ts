// Healthy gamification (Sailer & Homner 2020; Huang 2020): combo, levels, daily goal, quests,
// achievements and a "ghost race" against last week. It rewards mastery and progress, never punishes.
import { addDays, daysBetween } from './dates';
import type { Rewards } from './rewards';

// ---------- combo ----------
/** Consecutive right answers: ×1 → ×1.5 (3 in a row) → ×2 (6) → ×3 (10). A miss resets it. */
export function comboMult(streak: number): number {
  if (streak >= 10) return 3;
  if (streak >= 6) return 2;
  if (streak >= 3) return 1.5;
  return 1;
}
export function nextCombo(streak: number, correct: boolean): number {
  return correct ? streak + 1 : 0;
}

// ---------- levels ----------
/** Level n needs 100 × n XP to reach level n + 1 (level 1 at 0 XP, 2 at 100, 3 at 300, 4 at 600…). */
export function levelInfo(xp: number): { level: number; into: number; need: number; pct: number } {
  let level = 1;
  let base = 0;
  while (xp >= base + 100 * level) {
    base += 100 * level;
    level++;
  }
  const need = 100 * level;
  const into = xp - base;
  return { level, into, need, pct: Math.round((into / need) * 100) };
}

export function addXp(r: Rewards, xp: number, day: string, now = Date.now()): Rewards {
  if (xp <= 0) return r;
  return { ...r, xpTotal: r.xpTotal + xp, xpByDay: { ...r.xpByDay, [day]: (r.xpByDay[day] ?? 0) + xp }, updatedAt: now };
}

// ---------- daily goal ----------
export function goalProgress(r: Rewards, day: string, goal: number): { xp: number; pct: number; over: number } {
  const xp = r.xpByDay[day] ?? 0;
  const pct = goal > 0 ? Math.round((xp / goal) * 100) : 0;
  return { xp, pct: Math.min(100, pct), over: Math.max(0, pct - 100) };
}

// ---------- quests ----------
export type QuestKind = 'blurt' | 'typed' | 'focus' | 'perfect' | 'master' | 'recite';
export interface QuestDef {
  id: string;
  kind: QuestKind;
  label: string;
  target: number;
  coins: number;
  xp: number;
}
export const QUEST_POOL: QuestDef[] = [
  { id: 'blurt1', kind: 'blurt', label: 'Blurt one lesson', target: 1, coins: 3, xp: 30 },
  { id: 'typed20', kind: 'typed', label: '20 typed answers right', target: 20, coins: 4, xp: 40 },
  { id: 'focus1', kind: 'focus', label: 'One focus session', target: 1, coins: 3, xp: 30 },
  { id: 'perfect1', kind: 'perfect', label: 'Perfect round', target: 1, coins: 5, xp: 50 },
  { id: 'master5', kind: 'master', label: 'Master 5 cards', target: 5, coins: 4, xp: 40 },
  { id: 'recite1', kind: 'recite', label: 'Recite one definition list (5 definitions)', target: 5, coins: 3, xp: 30 },
  { id: 'typed40', kind: 'typed', label: '40 typed answers right', target: 40, coins: 6, xp: 60 },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 3 quests per day, rotating with the date, one per kind. */
export function questsFor(day: string): QuestDef[] {
  const order = [...QUEST_POOL].sort((a, b) => hash(day + a.id) - hash(day + b.id));
  const out: QuestDef[] = [];
  for (const q of order) if (!out.some((o) => o.kind === q.kind) && out.length < 3) out.push(q);
  return out;
}

/** Today's quests (reset at local midnight). */
export function ensureQuests(r: Rewards, day: string): Rewards {
  if (r.quests?.day === day) return r;
  return { ...r, quests: { day, list: questsFor(day).map((q) => ({ id: q.id, progress: 0, done: false })) } };
}

/** Count progress toward quests of a kind; finished quests pay out coins and XP once. */
export function questProgress(r0: Rewards, kind: QuestKind, n: number, day: string, now = Date.now()): { rewards: Rewards; finished: QuestDef[] } {
  let r = ensureQuests(r0, day);
  const finished: QuestDef[] = [];
  const list = r.quests.list.map((q) => {
    const def = QUEST_POOL.find((d) => d.id === q.id);
    if (!def || def.kind !== kind || q.done) return q;
    const progress = Math.min(def.target, q.progress + n);
    const done = progress >= def.target;
    if (done) finished.push(def);
    return { ...q, progress, done };
  });
  r = { ...r, quests: { day, list }, updatedAt: now };
  for (const f of finished) r = addXp({ ...r, coins: r.coins + f.coins }, f.xp, day, now);
  return { rewards: r, finished };
}

// ---------- achievements ----------
export interface AchievementDef {
  id: string;
  label: string;
  desc: string;
}
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-round', label: 'First round', desc: 'Finish your first Learn round.' },
  { id: 'streak-7', label: '7-day streak', desc: 'Study 7 days in a row.' },
  { id: 'streak-30', label: '30-day streak', desc: 'Study 30 days in a row.' },
  { id: 'correct-100', label: '100 right', desc: 'Answer 100 questions right.' },
  { id: 'correct-1000', label: '1,000 right', desc: 'Answer 1,000 questions right.' },
  { id: 'lesson-mastered', label: 'Lesson mastered', desc: 'Every card in a lesson reaches Mastered.' },
  { id: 'pack-mastered', label: 'Pack mastered', desc: 'Every card in a pack reaches Mastered.' },
  { id: 'perfect-round', label: 'Perfect round', desc: 'Finish a round with no misses.' },
  { id: 'comeback', label: 'Comeback', desc: 'Study again after a missed day, using a freeze or repair.' },
];

export interface AchievementCtx {
  lessonMastered?: boolean;
  packMastered?: boolean;
  comeback?: boolean;
}

/** Newly earned achievements (and the record with them added). */
export function checkAchievements(r: Rewards, today: string, ctx: AchievementCtx = {}): { rewards: Rewards; earned: AchievementDef[] } {
  const has = (id: string) => !!r.achievements[id];
  const want: string[] = [];
  if (r.roundsDone >= 1) want.push('first-round');
  if (r.streak >= 7 || r.bestStreak >= 7) want.push('streak-7');
  if (r.streak >= 30 || r.bestStreak >= 30) want.push('streak-30');
  if (r.totalCorrect >= 100) want.push('correct-100');
  if (r.totalCorrect >= 1000) want.push('correct-1000');
  if (r.perfectRounds >= 1) want.push('perfect-round');
  if (ctx.lessonMastered) want.push('lesson-mastered');
  if (ctx.packMastered) want.push('pack-mastered');
  if (ctx.comeback) want.push('comeback');
  const earned = ACHIEVEMENTS.filter((a) => want.includes(a.id) && !has(a.id));
  if (!earned.length) return { rewards: r, earned };
  const achievements = { ...r.achievements };
  earned.forEach((a) => (achievements[a.id] = today));
  return { rewards: { ...r, achievements }, earned };
}

/** A comeback: studying today after a missed day that a freeze or repair covered. */
export function isComeback(r: Rewards, today: string): boolean {
  const y = addDays(today, -1);
  return r.frozenDays.includes(y) || (r.streakDays.includes(y) && !(r.dayCounts[y] >= 10));
}

// ---------- ghost race (league of one) ----------
function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

/** This week's XP so far vs last week's XP up to the same weekday. */
export function ghostRace(r: Rewards, today: string): { thisWeek: number; lastWeek: number; diff: number } {
  const start = weekStart(today);
  const days = daysBetween(start, today);
  let thisWeek = 0;
  let lastWeek = 0;
  for (let i = 0; i <= days; i++) {
    thisWeek += r.xpByDay[addDays(start, i)] ?? 0;
    lastWeek += r.xpByDay[addDays(start, i - 7)] ?? 0;
  }
  return { thisWeek, lastWeek, diff: thisWeek - lastWeek };
}

// ---------- bedtime ----------
/** After bedtime (and before 5 am), suggest finishing up. Sleep consolidates memory (Mazza 2016). */
export function pastBedtime(now: Date, bedtime: string): boolean {
  if (!/^\d{1,2}:\d{2}$/.test(bedtime)) return false;
  const [h, m] = bedtime.split(':').map(Number);
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= h * 60 + m || mins < 5 * 60;
}
