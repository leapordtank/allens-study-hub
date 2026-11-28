// All reads and writes go through here. Every mutation sets updatedAt = Date.now().
import { db } from './schema';
import type { CardState, LessonState, LogEntry, PackRecord, ReviewPack, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { localDate } from '../core/dates';
import { makeDueToday, newState } from '../core/scheduler';
import { uuid } from '../core/ids';

// ---- change notifications (screens re-read on change) ----
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function dbVersion(): number {
  return version;
}
export function changed(): void {
  version++;
  listeners.forEach((l) => l());
}

// ---- packs ----
export const allPacks = (): Promise<PackRecord[]> => db.packs.toArray();
export const getPack = (id: string): Promise<PackRecord | undefined> => db.packs.get(id);

export async function packExists(id: string): Promise<boolean> {
  return !!(await db.packs.get(id));
}

export async function freeCopyId(id: string): Promise<string> {
  for (let n = 2; ; n++) {
    const cand = `${id}-copy${n === 2 ? '' : n}`;
    if (!(await db.packs.get(cand))) return cand;
  }
}

/** Save a new pack, or update an existing one keeping progress for cards whose id is unchanged. */
export async function savePack(pack: ReviewPack, mode: 'new' | 'update' | 'copy' = 'new'): Promise<{ id: string; kept: number; added: number; removed: number }> {
  const now = Date.now();
  let p = pack;
  if (mode === 'copy') p = { ...pack, id: await freeCopyId(pack.id), title: `${pack.title} (copy)` };
  const existing = await db.packs.get(p.id);
  let kept = 0;
  let removed = 0;
  await db.transaction('rw', db.packs, db.cardStates, async () => {
    if (existing && mode === 'update') {
      const ids = new Set(p.cards.map((c) => c.id));
      const states = await db.cardStates.where('packId').equals(p.id).toArray();
      const gone = states.filter((s) => !ids.has(s.cardId));
      kept = states.length - gone.length;
      removed = gone.length;
      await db.cardStates.bulkDelete(gone.map((s) => [s.packId, s.cardId] as [string, string]));
    }
    const rec: PackRecord = {
      id: p.id,
      title: p.title,
      subject: p.subject,
      created: p.created,
      importedAt: existing?.importedAt ?? now,
      updatedAt: now,
      examDate: existing && mode === 'update' ? existing.examDate : undefined,
      data: p,
    };
    await db.packs.put(rec);
  });
  changed();
  return { id: p.id, kept, added: p.cards.length - kept, removed };
}

export async function updatePack(id: string, patch: Partial<Omit<PackRecord, 'id'>>): Promise<void> {
  const rec = await db.packs.get(id);
  if (!rec) return;
  const next: PackRecord = { ...rec, ...patch, updatedAt: Date.now() };
  if (patch.title) next.data = { ...next.data, title: patch.title };
  if ('examDate' in patch && !patch.examDate) delete next.examDate;
  await db.packs.put(next);
  changed();
}

export async function updateCard(packId: string, cardId: string, patch: { term?: string; prompt?: string; alts?: string[] }): Promise<void> {
  const rec = await db.packs.get(packId);
  if (!rec) return;
  const cards = rec.data.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)); // edits keep the card id
  await db.packs.put({ ...rec, data: { ...rec.data, cards }, updatedAt: Date.now() });
  changed();
}

export async function deletePack(id: string): Promise<void> {
  await db.transaction('rw', [db.packs, db.cardStates, db.logs, db.lessonStates], async () => {
    await db.packs.delete(id);
    await db.cardStates.where('packId').equals(id).delete();
    await db.logs.where('packId').equals(id).delete();
    await db.lessonStates.where('packId').equals(id).delete();
  });
  changed();
}

// ---- card states ----
export async function statesFor(packId: string): Promise<Map<string, CardState>> {
  const rows = await db.cardStates.where('packId').equals(packId).toArray();
  return new Map(rows.map((r) => [r.cardId, r]));
}
export const allStates = (): Promise<CardState[]> => db.cardStates.toArray();

export async function putStates(states: CardState[]): Promise<void> {
  const now = Date.now();
  await db.cardStates.bulkPut(states.map((s) => ({ ...s, updatedAt: now })));
  changed();
}

export async function makeCardsDueToday(packId: string, cardIds: string[]): Promise<void> {
  const today = localDate();
  const map = await statesFor(packId);
  const ups = cardIds.map((id) => makeDueToday(map.get(id) ?? newState(packId, id, today), today));
  await putStates(ups);
}

// ---- logs ----
export async function addLogs(entries: Omit<LogEntry, 'id'>[]): Promise<void> {
  if (!entries.length) return;
  await db.logs.bulkPut(entries.map((e) => ({ ...e, id: uuid() })));
  changed();
}
export const logsSince = (ts: number): Promise<LogEntry[]> => db.logs.where('ts').aboveOrEqual(ts).toArray();
export const allLogs = (): Promise<LogEntry[]> => db.logs.toArray();

// ---- lesson states ----
export function emptyLessonState(packId: string, lessonId: string): LessonState {
  return { packId, lessonId, blurtHistory: [], reciteMissed: [], updatedAt: 0 };
}
export async function lessonStatesFor(packId: string): Promise<Map<string, LessonState>> {
  const rows = await db.lessonStates.where('packId').equals(packId).toArray();
  return new Map(rows.map((r) => [r.lessonId, r]));
}
export async function getLessonState(packId: string, lessonId: string): Promise<LessonState> {
  return (await db.lessonStates.get([packId, lessonId])) ?? emptyLessonState(packId, lessonId);
}
export async function putLessonState(ls: LessonState): Promise<void> {
  await db.lessonStates.put({ ...ls, updatedAt: Date.now() });
  changed();
}

export async function saveBlurt(packId: string, lessonId: string, pct: number, gapCardIds: string[]): Promise<void> {
  const today = localDate();
  const ls = await getLessonState(packId, lessonId);
  const hist = ls.blurtHistory.filter((h) => h.date !== today);
  hist.push({ date: today, pct });
  await putLessonState({ ...ls, lastBlurt: today, blurtHistory: hist.slice(-30), blurtGaps: gapCardIds });
  if (gapCardIds.length) await makeCardsDueToday(packId, gapCardIds);
  await addLogs([{ packId, lessonId, ts: Date.now(), mode: 'blurt', correct: pct >= 50, answer: String(pct) }]);
}

export async function markRecite(packId: string, lessonId: string, defKey: string, got: boolean, cardId?: string): Promise<void> {
  const ls = await getLessonState(packId, lessonId);
  const set = new Set(ls.reciteMissed);
  if (got) set.delete(defKey);
  else set.add(defKey);
  await putLessonState({ ...ls, lastRecite: localDate(), reciteMissed: [...set] });
  if (!got && cardId) await makeCardsDueToday(packId, [cardId]);
  await addLogs([{ packId, lessonId, cardId, ts: Date.now(), mode: 'recite', correct: got }]);
}

export async function touchRecite(packId: string, lessonId: string): Promise<void> {
  const ls = await getLessonState(packId, lessonId);
  if (ls.lastRecite === localDate()) return;
  await putLessonState({ ...ls, lastRecite: localDate() });
}

// ---- settings ----
export async function getSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s as unknown as Settings;
}
export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await db.settings.put({ key, value, updatedAt: Date.now() });
  if (key === 'theme' || key === 'decorations') {
    try {
      localStorage.setItem(`sh-${key}`, JSON.stringify(value));
    } catch {
      /* private mode */
    }
  }
  changed();
}

// ---- storage ----
export async function requestPersist(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
export async function storageStatus(): Promise<{ persistent: boolean; usedMb: number }> {
  try {
    const persistent = (await navigator.storage?.persisted?.()) ?? false;
    const est = await navigator.storage?.estimate?.();
    return { persistent, usedMb: Math.round(((est?.usage ?? 0) / 1048576) * 10) / 10 };
  } catch {
    return { persistent: false, usedMb: 0 };
  }
}

export async function wipeAll(): Promise<void> {
  await db.transaction('rw', [db.packs, db.cardStates, db.logs, db.lessonStates, db.settings], async () => {
    await Promise.all([db.packs.clear(), db.cardStates.clear(), db.logs.clear(), db.lessonStates.clear(), db.settings.clear()]);
  });
  changed();
}
