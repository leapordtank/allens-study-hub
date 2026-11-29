import Dexie, { type Table, type Transaction } from 'dexie';
import type { CardEdit, CardState, FileRow, Item, LessonState, LogEntry, PackRow } from '../types';
import type { Rewards } from '../core/rewards';
import type { TimerState } from '../core/timer';

export interface SettingRow {
  key: string;
  value: unknown;
  updatedAt: number;
}
export interface RewardsRow extends Rewards {
  key: 'me';
}
export interface TimerRow {
  key: 'state';
  state: TimerState;
  updatedAt: number;
}
export interface FocusLog {
  id: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  packId?: string;
  subject?: string;
  ts: number;
}
export interface WinState {
  id: string;
  app: string;
  props: Record<string, unknown>;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
}
export interface WindowsRow {
  key: 'session' | 'icons' | 'sizes';
  windows?: WinState[];
  icons?: Record<string, { x: number; y: number }>;
  sizes?: Record<string, { w: number; h: number; x: number; y: number }>;
  updatedAt: number;
}

export const ROOT = null;

export class StudyDb extends Dexie {
  items!: Table<Item, string>;
  packs!: Table<PackRow, string>;
  files!: Table<FileRow, string>;
  cardStates!: Table<CardState, [string, string]>;
  cardEdits!: Table<CardEdit, [string, string]>;
  logs!: Table<LogEntry, string>;
  lessonStates!: Table<LessonState, [string, string]>;
  rewards!: Table<RewardsRow, string>;
  timer!: Table<TimerRow, string>;
  focusLog!: Table<FocusLog, string>;
  windows!: Table<WindowsRow, string>;
  settings!: Table<SettingRow, string>;

  constructor(name = 'allens-study-hub') {
    super(name);
    // v1 (first build): packs held title/subject/examDate + data
    this.version(1).stores({
      packs: 'id, updatedAt',
      cardStates: '[packId+cardId], packId, due, box, lapses, seen, correct, wrong, lastReviewed, updatedAt',
      logs: 'id, packId, cardId, lessonId, ts, mode',
      lessonStates: '[packId+lessonId], packId, updatedAt',
      settings: 'key',
    });
    // v2: Library items + folders, original files, card edits, rewards, timer, window session
    this.version(2)
      .stores({
        items: 'id, kind, parentId, deletedAt, updatedAt',
        packs: 'id, updatedAt',
        files: 'id, itemId',
        cardStates: '[packId+cardId], packId, due, box, lapses, seen, correct, wrong, lastReviewed, updatedAt',
        cardEdits: '[packId+cardId], packId, updatedAt',
        logs: 'id, packId, cardId, lessonId, ts, app',
        lessonStates: '[packId+lessonId], packId, updatedAt',
        rewards: 'key',
        timer: 'key',
        focusLog: 'id, date, packId',
        windows: 'key',
        settings: 'key',
      })
      .upgrade((tx) => migrateV1(tx));
    // v3: same tables; auto-advance after a right answer is now off by default (he presses Continue)
    this.version(3)
      .stores({})
      .upgrade((tx) => migrateV2(tx));
  }
}

/** v2 → v3: switch auto-advance off once (a note in Help explains it). Packs and progress are untouched. */
export async function migrateV2(tx: Transaction): Promise<void> {
  const settings = tx.table('settings');
  await settings.put({ key: 'autoAdvanceMs', value: 0, updatedAt: Date.now() });
  await settings.put({ key: 'autoAdvanceNoteSeen', value: false, updatedAt: Date.now() });
}

/** v1 → v2: every old pack becomes a Library item (at the root) + a pack row. Progress tables are kept. */
export async function migrateV1(tx: Transaction): Promise<void> {
  const packs = tx.table('packs');
  const items = tx.table('items');
  const old = (await packs.toArray()) as Record<string, unknown>[];
  for (const p of old) {
    if (!p.data) continue;
    const data = p.data as PackRow['data'];
    const now = Date.now();
    await items.put({
      id: String(p.id),
      kind: 'pack',
      name: String(p.title ?? data.title ?? 'Pack'),
      parentId: null,
      subject: (p.subject as string) || data.subject || undefined,
      examDate: (p.examDate as string) || undefined,
      created: Number(p.importedAt ?? now),
      updatedAt: Number(p.updatedAt ?? now),
    } satisfies Item);
    await packs.put({ id: String(p.id), data, updatedAt: Number(p.updatedAt ?? now) } satisfies PackRow);
  }
  // logs: mode → app + qtype
  await tx
    .table('logs')
    .toCollection()
    .modify((l: Record<string, unknown>) => {
      if (l.app) return;
      const mode = l.mode as string;
      l.app = mode === 'blurt' ? 'blurt' : mode === 'recite' ? 'recite' : 'learn';
      if (mode === 'mc') l.qtype = 'mc';
      if (mode === 'typed') l.qtype = 'type';
      delete l.mode;
    });
  // old theme settings no longer apply
  await tx.table('settings').where('key').anyOf(['theme', 'decorations', 'mcFirst', 'typeItOnce', 'focusMin', 'breakMin']).delete();
}

export const db = new StudyDb();
