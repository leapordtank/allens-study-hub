// Backup files and phone ↔ laptop sync by merging (no server).
import { db, type SettingRow } from './schema';
import { changed } from './repo';
import type { CardState, LessonState, LogEntry, PackRecord } from '../types';
import { localDate } from '../core/dates';

export interface BackupFile {
  format: 'reviewhub-backup';
  version: 1;
  exportedAt: string;
  progressOnly?: boolean;
  packs: (PackRecord | { id: string; title: string; updatedAt: number; examDate?: string })[];
  cardStates: CardState[];
  logs: LogEntry[];
  lessonStates: LessonState[];
  settings: SettingRow[];
}

export async function buildBackup(progressOnly = false): Promise<BackupFile> {
  const [packs, cardStates, logs, lessonStates, settings] = await Promise.all([
    db.packs.toArray(),
    db.cardStates.toArray(),
    db.logs.toArray(),
    db.lessonStates.toArray(),
    db.settings.toArray(),
  ]);
  return {
    format: 'reviewhub-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    ...(progressOnly ? { progressOnly: true } : {}),
    packs: progressOnly ? packs.map((p) => ({ id: p.id, title: p.title, updatedAt: p.updatedAt, ...(p.examDate ? { examDate: p.examDate } : {}) })) : packs,
    cardStates,
    logs,
    lessonStates,
    settings: settings.filter((s) => s.key !== 'lastBackup' && s.key !== 'backupDismissed'),
  };
}

export function backupFileName(progressOnly: boolean): string {
  return `studyhub-${progressOnly ? 'progress' : 'backup'}-${localDate()}.json`;
}

export interface MergeSummary {
  packsAdded: number;
  packsUpdated: number;
  cardsUpdated: number;
  lessonsUpdated: number;
  logsAdded: number;
  skippedNoPack: number;
}

export function summaryText(s: MergeSummary): string {
  const parts: string[] = [];
  if (s.cardsUpdated) parts.push(`Updated ${s.cardsUpdated} card${s.cardsUpdated === 1 ? '' : 's'}`);
  if (s.packsAdded) parts.push(`added ${s.packsAdded} pack${s.packsAdded === 1 ? '' : 's'}`);
  if (s.packsUpdated) parts.push(`updated ${s.packsUpdated} pack${s.packsUpdated === 1 ? '' : 's'}`);
  if (s.lessonsUpdated) parts.push(`${s.lessonsUpdated} lesson record${s.lessonsUpdated === 1 ? '' : 's'}`);
  if (s.logsAdded) parts.push(`${s.logsAdded} study log${s.logsAdded === 1 ? '' : 's'}`);
  let t = parts.length ? parts.join(', ') : 'Everything was already up to date';
  t = t[0].toUpperCase() + t.slice(1) + '.';
  if (s.skippedNoPack) t += ` ${s.skippedNoPack} progress item${s.skippedNoPack === 1 ? '' : 's'} belong to packs not on this device yet. Import those packs first, then this file again.`;
  return t;
}

const isFull = (p: BackupFile['packs'][number]): p is PackRecord => 'data' in p && !!(p as PackRecord).data;

/** Merge: packs newer-wins, states newer-wins, logs union, settings local-wins unless missing. */
export async function mergeBackup(b: BackupFile): Promise<MergeSummary> {
  if (b?.format !== 'reviewhub-backup') throw new Error("This isn't a Study Hub backup file.");
  const s: MergeSummary = { packsAdded: 0, packsUpdated: 0, cardsUpdated: 0, lessonsUpdated: 0, logsAdded: 0, skippedNoPack: 0 };
  await db.transaction('rw', [db.packs, db.cardStates, db.logs, db.lessonStates, db.settings], async () => {
    for (const p of b.packs ?? []) {
      const local = await db.packs.get(p.id);
      if (!isFull(p)) {
        // progress-only file: carry over a newer title / exam date for packs we have
        if (local && (p.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
          const next: PackRecord = { ...local, title: p.title, updatedAt: p.updatedAt, data: { ...local.data, title: p.title } };
          if (p.examDate) next.examDate = p.examDate;
          else delete next.examDate;
          await db.packs.put(next);
          s.packsUpdated++;
        }
        continue;
      }
      if (!local) {
        await db.packs.put(p);
        s.packsAdded++;
      } else if ((p.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
        await db.packs.put(p);
        s.packsUpdated++;
      }
    }
    const packIds = new Set((await db.packs.toCollection().primaryKeys()) as string[]);
    for (const cs of b.cardStates ?? []) {
      if (!packIds.has(cs.packId)) {
        s.skippedNoPack++;
        continue;
      }
      const local = await db.cardStates.get([cs.packId, cs.cardId]);
      if (!local || (cs.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
        await db.cardStates.put(cs);
        s.cardsUpdated++;
      }
    }
    for (const ls of b.lessonStates ?? []) {
      if (!packIds.has(ls.packId)) continue;
      const local = await db.lessonStates.get([ls.packId, ls.lessonId]);
      if (!local || (ls.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
        await db.lessonStates.put(ls);
        s.lessonsUpdated++;
      }
    }
    const logIds = new Set((await db.logs.toCollection().primaryKeys()) as string[]);
    const newLogs = (b.logs ?? []).filter((l) => l.id && !logIds.has(l.id));
    await db.logs.bulkPut(newLogs);
    s.logsAdded = newLogs.length;
    for (const st of b.settings ?? []) {
      if (!(await db.settings.get(st.key))) await db.settings.put(st);
    }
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
