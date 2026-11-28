import Dexie, { type Table } from 'dexie';
import type { CardState, LessonState, LogEntry, PackRecord } from '../types';

export interface SettingRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

export class StudyDb extends Dexie {
  packs!: Table<PackRecord, string>;
  cardStates!: Table<CardState, [string, string]>;
  logs!: Table<LogEntry, string>;
  lessonStates!: Table<LessonState, [string, string]>;
  settings!: Table<SettingRow, string>;

  constructor(name = 'allens-study-hub') {
    super(name);
    this.version(1).stores({
      packs: 'id, updatedAt',
      cardStates: '[packId+cardId], packId, due, box, lapses, seen, correct, wrong, lastReviewed, updatedAt',
      logs: 'id, packId, cardId, lessonId, ts, mode',
      lessonStates: '[packId+lessonId], packId, updatedAt',
      settings: 'key',
    });
  }
}

export const db = new StudyDb();
