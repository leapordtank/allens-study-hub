// XP, coins, hearts, streak and shop. All local, all pure (R19: never block practice).
import { addDays, daysBetween } from './dates';

export const MAX_HEARTS = 15;
export const HEART_REFILL_MS = 10 * 60 * 1000;
export const STREAK_MIN_QUESTIONS = 10;

export interface Rewards {
  xpTotal: number;
  coins: number;
  hearts: number;
  heartsUpdatedAt: number;
  superHearts: number;
  hints: number;
  streak: number;
  bestStreak: number;
  streakDays: string[]; // days that count (earned, frozen or repaired)
  frozenDays: string[];
  dayCounts: Record<string, number>; // questions answered per day
  freezes: number;
  repairs: number;
  speedRunBest: Record<string, number>;
  /** v3: XP earned per day (levels, goal ring, ghost race) */
  xpByDay: Record<string, number>;
  totalCorrect: number;
  roundsDone: number;
  perfectRounds: number;
  achievements: Record<string, string>; // id → date earned
  quests: { day: string; list: { id: string; progress: number; done: boolean }[] };
  updatedAt: number;
}

export function emptyRewards(now = 0): Rewards {
  return {
    xpTotal: 0,
    coins: 0,
    hearts: MAX_HEARTS,
    heartsUpdatedAt: now,
    superHearts: 0,
    hints: 0,
    streak: 0,
    bestStreak: 0,
    streakDays: [],
    frozenDays: [],
    dayCounts: {},
    freezes: 0,
    repairs: 0,
    speedRunBest: {},
    xpByDay: {},
    totalCorrect: 0,
    roundsDone: 0,
    perfectRounds: 0,
    achievements: {},
    quests: { day: '', list: [] },
    updatedAt: now,
  };
}

/** Fill in fields added after a record was saved (older versions). */
export function withDefaults(r: Partial<Rewards>): Rewards {
  return { ...emptyRewards(r.updatedAt ?? 0), ...r } as Rewards;
}

export type QType = 'mc' | 'type' | 'flip' | 'tf' | 'match' | 'order' | 'fill';

export interface XpInput {
  qtype: QType;
  correct: boolean;
  ms: number;
  lightning?: boolean;
  /** combo multiplier from consecutive right answers */
  combo?: number;
}

/** +10 per correct, + up to 10 speed bonus (linear 0–15 s), typing ×1.5, lightning ×2, flip 0. */
export function xpFor({ qtype, correct, ms, lightning, combo }: XpInput): { xp: number; multiplier: number } {
  if (!correct || qtype === 'flip') return { xp: 0, multiplier: 1 };
  const speed = Math.round(10 * Math.max(0, 1 - Math.max(0, ms) / 15000));
  let mult = 1;
  if (qtype === 'type' || qtype === 'fill') mult *= 1.5;
  if (combo && combo > 1) mult *= combo;
  // typing bonus × combo is capped at ×3 so one round can't blow past the daily goal; Lightning still doubles
  mult = Math.min(3, mult);
  if (lightning) mult *= 2;
  return { xp: Math.round((10 + speed) * mult), multiplier: mult };
}

/** Coins: 1 for each question answered correctly on the first try. */
export function coinsFor(firstTryCorrect: boolean): number {
  return firstTryCorrect ? 1 : 0;
}

/** Hearts refill +1 every 10 minutes up to 15. */
export function refillHearts(r: Rewards, now: number): Rewards {
  if (r.hearts >= MAX_HEARTS) return { ...r, heartsUpdatedAt: now };
  const n = Math.floor((now - r.heartsUpdatedAt) / HEART_REFILL_MS);
  if (n <= 0) return r;
  const hearts = Math.min(MAX_HEARTS, r.hearts + n);
  return { ...r, hearts, heartsUpdatedAt: hearts >= MAX_HEARTS ? now : r.heartsUpdatedAt + n * HEART_REFILL_MS, updatedAt: now };
}

export type HeartCause = 'wrong' | 'flip' | 'reveal' | 'timeout' | 'match';

/** A wrong answer costs one heart: red first, then a Super Heart. Flip, Reveal and lightning time-outs are free. */
export function loseHeart(r: Rewards, cause: HeartCause, now: number): { rewards: Rewards; lost: 'red' | 'super' | null; out: boolean } {
  const base = refillHearts(r, now);
  if (cause === 'flip' || cause === 'reveal' || cause === 'timeout') return { rewards: base, lost: null, out: isOut(base) };
  let next = base;
  let lost: 'red' | 'super' | null = null;
  if (base.hearts > 0) {
    next = { ...base, hearts: base.hearts - 1, heartsUpdatedAt: base.hearts === MAX_HEARTS ? now : base.heartsUpdatedAt };
    lost = 'red';
  } else if (base.superHearts > 0) {
    next = { ...base, superHearts: base.superHearts - 1 };
    lost = 'super';
  }
  next = { ...next, updatedAt: now };
  return { rewards: next, lost, out: isOut(next) };
}

export function isOut(r: Rewards): boolean {
  return r.hearts <= 0 && r.superHearts <= 0;
}

/** One rule everywhere: hearts start at 15 and refill +1 every 10 minutes (max 15). When the break after running out ends you get back to at least 5. */
export function breakRefill(r: Rewards, now: number): Rewards {
  return { ...r, hearts: Math.max(r.hearts, 5), heartsUpdatedAt: now, updatedAt: now };
}

export function addXpCoins(r: Rewards, xp: number, coins: number, now: number): Rewards {
  return { ...r, xpTotal: r.xpTotal + xp, coins: r.coins + coins, updatedAt: now };
}

// ---------- streak ----------

/** Count one question toward today's streak (flip cards don't count). */
export function countQuestion(r: Rewards, today: string, n = 1, now = Date.now()): Rewards {
  const c = (r.dayCounts[today] ?? 0) + n;
  const dayCounts = { ...r.dayCounts, [today]: c };
  let streakDays = r.streakDays;
  if (c >= STREAK_MIN_QUESTIONS && !streakDays.includes(today)) streakDays = [...streakDays, today].sort();
  return withStreak({ ...r, dayCounts, streakDays, updatedAt: now }, today);
}

/** Consecutive counted days ending today (or yesterday, so it isn't "lost" before he studies). */
export function streakLength(days: string[], today: string): number {
  const set = new Set(days);
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function withStreak(r: Rewards, today: string): Rewards {
  const streak = streakLength(r.streakDays, today);
  return { ...r, streak, bestStreak: Math.max(r.bestStreak, streak) };
}

/** On opening the app: a Streak Freeze auto-covers one missed day (yesterday) when owned. */
export function applyFreeze(r: Rewards, today: string, now = Date.now()): Rewards {
  const y = addDays(today, -1);
  const yy = addDays(today, -2);
  const set = new Set(r.streakDays);
  if (r.freezes > 0 && !set.has(y) && set.has(yy)) {
    return withStreak({ ...r, freezes: r.freezes - 1, streakDays: [...r.streakDays, y].sort(), frozenDays: [...r.frozenDays, y], updatedAt: now }, today);
  }
  return withStreak(r, today);
}

/** Repair a missed day within the last 7 days, using a bought Streak Repair. */
export function repairDay(r: Rewards, day: string, today: string, now = Date.now()): { rewards: Rewards; ok: boolean; reason?: string } {
  const age = daysBetween(day, today);
  if (age < 1 || age > 7) return { rewards: r, ok: false, reason: 'Only the last 7 days can be repaired.' };
  if (r.streakDays.includes(day)) return { rewards: r, ok: false, reason: 'That day already counts.' };
  if (r.repairs <= 0) return { rewards: r, ok: false, reason: 'You need a Streak Repair from the Shop.' };
  return { rewards: withStreak({ ...r, repairs: r.repairs - 1, streakDays: [...r.streakDays, day].sort(), updatedAt: now }, today), ok: true };
}

// ---------- shop ----------

export type ShopItem = 'hints' | 'superHearts' | 'freeze' | 'repair';
export const SHOP: Record<ShopItem, { label: string; price: number; desc: string }> = {
  hints: { label: 'Hint ×3', price: 5, desc: 'Shows the first letters, or removes a wrong option.' },
  superHearts: { label: 'Super Heart ×3', price: 15, desc: 'Blue hearts used after your red hearts run out.' },
  freeze: { label: 'Streak Freeze', price: 20, desc: 'Covers one missed day automatically.' },
  repair: { label: 'Streak Repair', price: 30, desc: 'Restore a missed day from the last 7 days.' },
};

export function buy(r: Rewards, item: ShopItem, now = Date.now()): { rewards: Rewards; ok: boolean } {
  const p = SHOP[item].price;
  if (r.coins < p) return { rewards: r, ok: false };
  const n: Rewards = { ...r, coins: r.coins - p, updatedAt: now };
  if (item === 'hints') n.hints += 3;
  if (item === 'superHearts') n.superHearts += 3;
  if (item === 'freeze') n.freezes += 1;
  if (item === 'repair') n.repairs += 1;
  return { rewards: n, ok: true };
}

/** Hint cost: 1 coin; free when he has 0 coins and it's the first hint this round. Owned hints are used first. */
export function useHint(r: Rewards, firstThisRound: boolean, now = Date.now()): { rewards: Rewards; ok: boolean } {
  if (r.hints > 0) return { rewards: { ...r, hints: r.hints - 1, updatedAt: now }, ok: true };
  if (r.coins >= 1) return { rewards: { ...r, coins: r.coins - 1, updatedAt: now }, ok: true };
  if (firstThisRound) return { rewards: r, ok: true };
  return { rewards: r, ok: false };
}

/** Merge two reward records (backup sync): max of totals, union of days, newer for the rest. */
export function mergeRewards(a0: Rewards, b0: Rewards): Rewards {
  const a = withDefaults(a0);
  const b = withDefaults(b0);
  const newer = (b.updatedAt ?? 0) > (a.updatedAt ?? 0) ? b : a;
  const dayCounts: Record<string, number> = { ...a.dayCounts };
  for (const [k, v] of Object.entries(b.dayCounts ?? {})) dayCounts[k] = Math.max(dayCounts[k] ?? 0, v);
  const xpByDay: Record<string, number> = { ...(a.xpByDay ?? {}) };
  for (const [k, v] of Object.entries(b.xpByDay ?? {})) xpByDay[k] = Math.max(xpByDay[k] ?? 0, v);
  const achievements = { ...(b.achievements ?? {}), ...(a.achievements ?? {}) };
  const best: Record<string, number> = { ...a.speedRunBest };
  for (const [k, v] of Object.entries(b.speedRunBest ?? {})) best[k] = Math.max(best[k] ?? 0, v);
  return {
    ...newer,
    xpTotal: Math.max(a.xpTotal, b.xpTotal),
    coins: Math.max(a.coins, b.coins),
    bestStreak: Math.max(a.bestStreak, b.bestStreak),
    streakDays: [...new Set([...(a.streakDays ?? []), ...(b.streakDays ?? [])])].sort(),
    frozenDays: [...new Set([...(a.frozenDays ?? []), ...(b.frozenDays ?? [])])].sort(),
    dayCounts,
    speedRunBest: best,
    xpByDay,
    achievements,
    totalCorrect: Math.max(a.totalCorrect ?? 0, b.totalCorrect ?? 0),
    roundsDone: Math.max(a.roundsDone ?? 0, b.roundsDone ?? 0),
    perfectRounds: Math.max(a.perfectRounds ?? 0, b.perfectRounds ?? 0),
    updatedAt: Math.max(a.updatedAt ?? 0, b.updatedAt ?? 0),
  };
}
