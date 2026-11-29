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

export type LogMode = 'mc' | 'typed' | 'blurt' | 'recite';

export interface LogEntry {
  id: string;
  packId: string;
  cardId?: string;
  lessonId?: string;
  ts: number;
  mode: LogMode;
  correct: boolean;
  override?: boolean;
  answer?: string;
}

export interface PackRecord {
  id: string;
  title: string;
  subject: string;
  created: string;
  importedAt: number;
  updatedAt: number;
  examDate?: string;
  data: ReviewPack;
}

export type AnswerWith = 'term' | 'definition' | 'both';
export type ThemeName = 'toon' | 'toon-night' | 'arcana' | 'plain';

export interface Settings {
  theme: ThemeName | 'system';
  decorations: boolean;
  answerWith: AnswerWith;
  mcFirst: boolean;
  newPerDay: number;
  autoAdvanceMs: number;
  typeItOnce: boolean;
  focusMin: number;
  breakMin: number;
  lastBackup?: number;
  backupDismissed?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  decorations: true,
  answerWith: 'term',
  mcFirst: true,
  newPerDay: 25,
  autoAdvanceMs: 700,
  typeItOnce: false,
  focusMin: 25,
  breakMin: 5,
};
