// Shared data types. The ReviewPack shape is the contract with make-reviewer (version 1).

export type Markup = string;

export type Block =
  | { type: 'h2'; text: string }
  | { type: 'p'; text: Markup }
  | { type: 'note'; text: Markup }
  | { type: 'list'; items: { text: Markup; level: number }[] }
  | { type: 'defs'; items: { term: string; def: Block[] }[] }
  | { type: 'table'; firstCol: boolean; head: Block[][]; rows: Block[][][] }
  | { type: 'image'; src: string; width: number }
  | { type: 'side'; text: Block[]; images: string[] }
  | { type: 'row'; cols: Block[][] };

export type BlockType = Block['type'];

export interface Lesson {
  id: string;
  title: string;
  keyTerms: string[];
  blocks: Block[];
}

export type CardKind = 'D' | 'Q';

export interface Card {
  id: string;
  lesson: string;
  kind: CardKind;
  term: string;
  prompt: string;
  alts?: string[];
}

export interface ReviewPack {
  format: 'reviewpack';
  version: 1;
  id: string;
  title: string;
  subject: string;
  created: string;
  lessons: Lesson[];
  cards: Card[];
  images: Record<string, string>;
}

export interface CardState {
  packId: string;
  cardId: string;
  box: number; // 0..6
  due: string; // YYYY-MM-DD
  lapses: number;
  seen: number;
  correct: number;
  wrong: number;
  lastReviewed?: string; // YYYY-MM-DD
  lastLapse?: string; // YYYY-MM-DD
  introduced?: string; // YYYY-MM-DD the card left box 0
  typedOnce?: boolean; // answered by typing at least once (needed to pass box 2 in multiple-choice-only mode)
  forgottenAt?: string; // the "Forgotten" tag: missed on its first try in a round
  updatedAt: number;
}

export interface LessonState {
  packId: string;
  lessonId: string;
  lastBlurt?: string;
  blurtHistory: { date: string; pct: number }[];
  blurtGaps?: string[]; // card ids made due by the latest blurt
  lastRecite?: string;
  reciteMissed: string[]; // keys of defs items marked Missed
  updatedAt: number;
}

export type LogApp = 'learn' | 'blurt' | 'recite' | 'speedrun';

export interface LogEntry {
  id: string;
  packId?: string;
  cardId?: string;
  lessonId?: string;
  ts: number;
  app: LogApp;
  qtype?: string;
  correct: boolean;
  override?: boolean;
  ms?: number;
  answer?: string;
}

export type ItemKind = 'folder' | 'pack' | 'document' | 'flashcards' | 'lesson' | 'card';

/** A Library entry. 'lesson' and 'card' items only exist in the Recycle Bin (deleted parts of a pack). */
export interface Item {
  id: string;
  kind: ItemKind;
  name: string;
  parentId: string | null;
  subject?: string;
  color?: string;
  examDate?: string;
  pinned?: boolean;
  deletedAt?: number;
  deletedFrom?: string | null;
  created: number;
  updatedAt: number;
  payload?: { packId: string; index?: number; lesson?: Lesson; cards?: Card[] };
}

export interface PackRow {
  id: string; // = item id
  data: ReviewPack;
  updatedAt: number;
}

export interface FileRow {
  id: string;
  itemId: string;
  name: string;
  mime: string;
  blob: Blob;
  size: number;
  updatedAt: number;
}

export interface CardEdit {
  packId: string;
  cardId: string;
  term?: string;
  prompt?: string;
  alts?: string[];
  highlights?: string[];
  updatedAt: number;
}

/** A pack joined with its Library item, with card edits applied (what screens use). */
export interface PackRecord {
  id: string;
  kind: ItemKind;
  title: string;
  subject: string;
  created: string;
  importedAt: number;
  updatedAt: number;
  examDate?: string;
  data: ReviewPack;
}

export type AnswerWith = 'term' | 'definition' | 'both';
export type AnswerStyle = 'mixed' | 'mc' | 'type' | 'flash';

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  iconSize: 'small' | 'large';
  readingSize: number;
  answerStyle: AnswerStyle;
  answerWith: AnswerWith;
  roundSize: number;
  hearts: boolean;
  lightning: boolean;
  hideOptions: boolean;
  autoAdvanceMs: number;
  newPerDay: number;
  sound: boolean;
  volume: number;
  autoBreaks: boolean;
  autoFocus: boolean;
  dailyGoal: number;
  vibrate: boolean;
  notify: boolean;
  notifyAsked?: boolean;
  lastBackup?: number;
  backupDismissed?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  iconSize: 'large',
  readingSize: 17,
  answerStyle: 'mixed',
  answerWith: 'term',
  roundSize: 10,
  hearts: true,
  lightning: true,
  hideOptions: false,
  autoAdvanceMs: 700,
  newPerDay: 25,
  sound: true,
  volume: 0.6,
  autoBreaks: true,
  autoFocus: false,
  dailyGoal: 100,
  vibrate: true,
  notify: false,
};
