// Backup files and phone ↔ laptop sync by merging (no server).
import { db, type FocusLog, type RewardsRow, type SettingRow, type TimerRow } from './schema';
import { changed } from './repo';
import type { CardEdit, CardState, Item, LessonState, LogEntry, PackRow } from '../types';
import { localDate } from '../core/dates';
import { mergeRewards } from '../core/rewards';

export interface BackupFileRow {
  id: string;
  itemId: string;
  name: string;
  mime: string;
  size: number;
  updatedAt: number;
  base64: string;
}

export interface BackupFile {
  format: 'reviewhub-backup';
  version: 2;
  exportedAt: string;
  progressOnly?: boolean;
  items: Item[];
  packs: PackRow[];
  files: BackupFileRow[];
  cardStates: CardState[];
  cardEdits: CardEdit[];
  logs: LogEntry[];
  lessonStates: LessonState[];
  rewards: RewardsRow[];
  timer: TimerRow[];
  focusLog: FocusLog[];
  settings: SettingRow[];
}

function readBlob(b: Blob): Promise<ArrayBuffer> {
  if (typeof b.arrayBuffer === 'function') return b.arrayBuffer();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as ArrayBuffer);
    r.onerror = () => rej(r.error);
    r.readAsArrayBuffer(b);
  });
}

async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await readBlob(b));
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: mime });
}

export async function buildBackup(progressOnly = false): Promise<BackupFile> {
  const files = progressOnly
    ? []
    : await Promise.all(
        (await db.files.toArray()).map(async (f) => ({ id: f.id, itemId: f.itemId, name: f.name, mime: f.mime, size: f.size, updatedAt: f.updatedAt, base64: await blobToBase64(f.blob) })),
      );
  return {
    format: 'reviewhub-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    ...(progressOnly ? { progressOnly: true } : {}),
    items: await db.items.toArray(),
    packs: progressOnly ? [] : await db.packs.toArray(),
    files,
    cardStates: await db.cardStates.toArray(),
    cardEdits: await db.cardEdits.toArray(),
    logs: await db.logs.toArray(),
    lessonStates: await db.lessonStates.toArray(),
    rewards: await db.rewards.toArray(),
    timer: await db.timer.toArray(),
    focusLog: await db.focusLog.toArray(),
    settings: (await db.settings.toArray()).filter((s) => s.key !== 'lastBackup' && s.key !== 'backupDismissed'),
  };
}

export function backupFileName(progressOnly: boolean): string {
  return `studyhub-${progressOnly ? 'progress' : 'backup'}-${localDate()}.json`;
}

export interface MergeSummary {
  itemsAdded: number;
  itemsUpdated: number;
  cardsUpdated: number;
  editsUpdated: number;
  lessonsUpdated: number;
  logsAdded: number;
  focusAdded: number;
  rewards: boolean;
}

export function summaryText(s: MergeSummary): string {
  const parts: string[] = [];
  if (s.itemsAdded) parts.push(`added ${s.itemsAdded} library item${s.itemsAdded === 1 ? '' : 's'}`);
  if (s.itemsUpdated) parts.push(`updated ${s.itemsUpdated} library item${s.itemsUpdated === 1 ? '' : 's'}`);
  if (s.cardsUpdated) parts.push(`updated progress on ${s.cardsUpdated} card${s.cardsUpdated === 1 ? '' : 's'}`);
  if (s.editsUpdated) parts.push(`${s.editsUpdated} card edit${s.editsUpdated === 1 ? '' : 's'}`);
  if (s.lessonsUpdated) parts.push(`${s.lessonsUpdated} lesson record${s.lessonsUpdated === 1 ? '' : 's'}`);
  if (s.logsAdded) parts.push(`${s.logsAdded} study log${s.logsAdded === 1 ? '' : 's'}`);
  if (s.focusAdded) parts.push(`${s.focusAdded} focus session${s.focusAdded === 1 ? '' : 's'}`);
  if (s.rewards) parts.push('XP, coins and streak');
  if (!parts.length) return 'Everything was already up to date.';
  const t = parts.join(', ');
  return t[0].toUpperCase() + t.slice(1) + '.';
}

/** Convert a backup from the first version of Study Hub. */
function upgradeV1(b: Record<string, unknown>): BackupFile {
  const packsIn = (b.packs as Record<string, unknown>[]) ?? [];
  const items: Item[] = packsIn.map((p) => ({
    id: String(p.id),
    kind: 'pack',
    name: String(p.title ?? 'Pack'),
    parentId: null,
    examDate: (p.examDate as string) || undefined,
    created: Number(p.importedAt ?? p.updatedAt ?? 0),
    updatedAt: Number(p.updatedAt ?? 0),
  }));
  const packs: PackRow[] = packsIn.filter((p) => p.data).map((p) => ({ id: String(p.id), data: p.data as PackRow['data'], updatedAt: Number(p.updatedAt ?? 0) }));
  const logs = ((b.logs as Record<string, unknown>[]) ?? []).map((l) => {
    const { mode, ...rest } = l;
    return { ...rest, app: mode === 'blurt' ? 'blurt' : mode === 'recite' ? 'recite' : 'learn', qtype: mode === 'mc' ? 'mc' : mode === 'typed' ? 'type' : undefined } as LogEntry;
  });
  return {
    format: 'reviewhub-backup',
    version: 2,
    exportedAt: String(b.exportedAt ?? ''),
    progressOnly: !!b.progressOnly || !packs.length,
    items: packs.length ? items : [],
    packs,
    files: [],
    cardStates: (b.cardStates as CardState[]) ?? [],
    cardEdits: [],
    logs,
    lessonStates: (b.lessonStates as LessonState[]) ?? [],
    rewards: [],
    timer: [],
    focusLog: [],
    settings: [],
  };
}

const newer = (a?: { updatedAt?: number }, b?: { updatedAt?: number }) => (a?.updatedAt ?? 0) > (b?.updatedAt ?? 0);

/** Merge: newer updatedAt wins (items, packs, files, states, edits); logs union; rewards combined; local settings win. */
export async function mergeBackup(raw: BackupFile | Record<string, unknown>): Promise<MergeSummary> {
  if ((raw as { format?: unknown })?.format !== 'reviewhub-backup') throw new Error("This isn't a Study Hub backup file.");
  const b: BackupFile = Number((raw as { version?: unknown }).version) === 1 ? upgradeV1(raw as Record<string, unknown>) : (raw as BackupFile);
  const s: MergeSummary = { itemsAdded: 0, itemsUpdated: 0, cardsUpdated: 0, editsUpdated: 0, lessonsUpdated: 0, logsAdded: 0, focusAdded: 0, rewards: false };
  await db.transaction('rw', db.tables, async () => {
    for (const it of b.items ?? []) {
      const local = await db.items.get(it.id);
      if (!local) {
        // progress-only files carry items without pack data: only add folders, or packs whose data we have
        const hasData = it.kind === 'folder' || it.kind === 'lesson' || it.kind === 'card' || (b.packs ?? []).some((p) => p.id === it.id) || !!(await db.packs.get(it.id));
        if (!hasData) continue;
        await db.items.put(it);
        s.itemsAdded++;
      } else if (newer(it, local)) {
        await db.items.put(it);
        s.itemsUpdated++;
      }
    }
    for (const p of b.packs ?? []) {
      const local = await db.packs.get(p.id);
      if (!local || newer(p, local)) await db.packs.put(p);
    }
    for (const f of b.files ?? []) {
      const local = await db.files.get(f.id);
      if (!local || newer(f, local)) await db.files.put({ id: f.id, itemId: f.itemId, name: f.name, mime: f.mime, size: f.size, updatedAt: f.updatedAt, blob: base64ToBlob(f.base64, f.mime) });
    }
    const packIds = new Set((await db.packs.toCollection().primaryKeys()) as string[]);
    for (const cs of b.cardStates ?? []) {
      if (!packIds.has(cs.packId)) continue;
      const local = await db.cardStates.get([cs.packId, cs.cardId]);
      if (!local || newer(cs, local)) {
        await db.cardStates.put(cs);
        s.cardsUpdated++;
      }
    }
    for (const e of b.cardEdits ?? []) {
      const local = await db.cardEdits.get([e.packId, e.cardId]);
      if (!local || newer(e, local)) {
        await db.cardEdits.put(e);
        s.editsUpdated++;
      }
    }
    for (const ls of b.lessonStates ?? []) {
      const local = await db.lessonStates.get([ls.packId, ls.lessonId]);
      if (!local || newer(ls, local)) {
        await db.lessonStates.put(ls);
        s.lessonsUpdated++;
      }
    }
    const logIds = new Set((await db.logs.toCollection().primaryKeys()) as string[]);
    const newLogs = (b.logs ?? []).filter((l) => l.id && !logIds.has(l.id));
    await db.logs.bulkPut(newLogs);
    s.logsAdded = newLogs.length;
    const focusIds = new Set((await db.focusLog.toCollection().primaryKeys()) as string[]);
    const newFocus = (b.focusLog ?? []).filter((f) => !focusIds.has(f.id));
    await db.focusLog.bulkPut(newFocus);
    s.focusAdded = newFocus.length;
    for (const r of b.rewards ?? []) {
      const local = await db.rewards.get('me');
      await db.rewards.put(local ? { ...mergeRewards(local, r), key: 'me' } : r);
      s.rewards = true;
    }
    for (const t of b.timer ?? []) {
      const local = await db.timer.get('state');
      if (!local || newer(t, local)) await db.timer.put(t);
    }
    for (const st of b.settings ?? []) if (!(await db.settings.get(st.key))) await db.settings.put(st);
  });
  changed();
  return s;
}

/** Share with the Web Share API where possible (phone), otherwise download. */
export async function shareOrDownload(name: string, json: string): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([json], { type: 'application/json' });
  try {
    const file = new File([blob], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      await nav.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return 'shared';
  }
  downloadBlob(name, blob);
  return 'downloaded';
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
