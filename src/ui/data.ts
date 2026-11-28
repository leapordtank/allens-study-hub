// Screen-level data loaders (combine repo reads for a screen).
import * as repo from '../db/repo';
import type { PlanPackInput } from '../core/plan';
import { localDate } from '../core/dates';
import type { LogEntry } from '../types';

export async function loadPlanInputs(): Promise<{ packs: PlanPackInput[]; logsToday: LogEntry[]; studyDates: string[] }> {
  const packs = await repo.allPacks();
  const out: PlanPackInput[] = [];
  for (const pack of packs) {
    out.push({ pack, states: await repo.statesFor(pack.id), lessonStates: await repo.lessonStatesFor(pack.id) });
  }
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const since = new Date(start.getTime() - 400 * 86400000);
  const logs = await repo.logsSince(since.getTime());
  const logsToday = logs.filter((l) => l.ts >= start.getTime());
  const studyDates = [...new Set(logs.map((l) => localDate(new Date(l.ts))))];
  return { packs: out, logsToday, studyDates };
}

// Files dropped anywhere on the laptop are parked here until the Import screen picks them up.
let pending: File[] = [];
export function setPendingFiles(f: File[]): void {
  pending = f;
}
export function takePendingFiles(): File[] {
  const f = pending;
  pending = [];
  return f;
}

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
