// Shared data types. The ReviewPack shape is the contract with make-reviewer (version 1).

export type Markup = string;

/** Study modes a block / defs row / card can be left out of (Pack Studio toggles). */
export type StudyMode = 'learn' | 'blurt' | 'recite';

export interface DefItem {
  term: string;
  def: Block[];
  exclude?: StudyMode[];
}

export type Block = (
  | { type: 'h2'; text: string }
  | { type: 'p'; text: Markup }
  | { type: 'note'; text: Markup }
  | { type: 'list'; items: { text: Markup; level: number }[]; count?: boolean }
  | { type: 'defs'; items: DefItem[] }
  | { type: 'table'; firstCol: boolean; head: Block[][]; rows: Block[][][]; cover?: number[] }
  | { type: 'image'; src: string; width: number; caption?: string; alt?: string }
  | { type: 'side'; text: Block[]; images: string[] }
  | { type: 'row'; cols: Block[][] }
) & { exclude?: StudyMode[] };

export type BlockType = Block['type'];

export interface Lesson {
  id: string;
  title: string;
  keyTerms: string[];
  blocks: Block[];
}

export type CardKind = 'D' | 'Q';

export type StudyStyle = 'defonly' | 'termdef' | 'both';

export interface Card {
  id: string;
  lesson: string;
  kind: CardKind;
  term: string;
  prompt: string;
  alts?: string[];
  /** Gizmo-style green words (1–4 words each) found in the term or prompt. */
  highlights?: string[];
  exclude?: StudyMode[];
}

export interface ReviewPack {
  format: 'reviewpack';
  version: 1 | 2;
  /** how this pack is studied: 'defonly' = only the definition with green words hidden (no term) */
  studyStyle?: StudyStyle;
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
  stability?: number; // FSRS: days until the chance of remembering drops to 90%
  difficulty?: number; // FSRS: 1 (easy) .. 10 (hard)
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
  early?: boolean;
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
  /** starred in the Card Editor ("Study starred") */
  starred?: boolean;
  /** ids this card had before its text was edited in Pack Studio (progress carried over) */
  prevIds?: string[];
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
export type CardStyle = 'definition' | 'term';
export type CoverSide = 'terms' | 'defs' | 'keys' | 'both';
export interface CoverPref {
  side: CoverSide;
  level: 1 | 2 | 3;
}

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  iconSize: 'small' | 'large';
  readingSize: number;
  answerStyle: AnswerStyle;
  answerWith: AnswerWith;
  cardStyle: CardStyle;
  roundSize: number;
  hearts: boolean;
  lightning: boolean;
  hideOptions: boolean;
  autoAdvanceMs: number;
  newPerDay: number;
  /** how the next review date is picked: FSRS memory model (default) or the fixed boxes */
  scheduler: 'fsrs' | 'boxes';
  /** FSRS: wanted chance of remembering a card on its due date */
  retention: number;
  sound: boolean;
  volume: number;
  autoBreaks: boolean;
  autoFocus: boolean;
  dailyGoal: number;
  vibrate: boolean;
  notify: boolean;
  notifyAsked?: boolean;
  focus: Record<string, boolean>;
  bedtime: string; // HH:MM, empty = off
  goalXp: number;
  reminder: string; // HH:MM, empty = off
  boldHighlights: boolean;
  /** never leave a green word visible in a question (Gizmo sometimes does) */
  hideAllGreen: boolean;
  /** Learn: show the first letter of every hidden green word (off = hide them completely) */
  peekLetters: boolean;
  /** typing: one box for all missing words, in any order (each lands on the blank it fits) */
  typeOneBox: boolean;
  /** multiple choice: ask every missing word one after another, not just one */
  mcMulti: boolean;
  /** Document view: indent definition rows that follow a heading */
  indentDefs: boolean;
  /** Cover: type the hidden word to reveal it instead of tapping the chip */
  coverType: boolean;
  /** global default for packs without their own setting */
  studyStyle: StudyStyle;
  /** "Keep it simple": hides coins, shop, hearts, quests, ghost race, trophies, levels */
  simple: boolean;
  /** Cover side and level, remembered per pack id */
  cover: Record<string, CoverPref>;
  autoAdvanceNoteSeen?: boolean;
  lastBackup?: number;
  backupDismissed?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  iconSize: 'large',
  readingSize: 17,
  answerStyle: 'mixed',
  answerWith: 'term',
  cardStyle: 'definition',
  roundSize: 10,
  hearts: true,
  lightning: true,
  hideOptions: false,
  autoAdvanceMs: 0,
  newPerDay: 25,
  scheduler: 'fsrs',
  retention: 0.9,
  sound: true,
  volume: 0.6,
  autoBreaks: true,
  autoFocus: false,
  dailyGoal: 100,
  vibrate: true,
  notify: false,
  focus: {},
  bedtime: '23:00',
  goalXp: 150,
  reminder: '',
  boldHighlights: true,
  hideAllGreen: true,
  peekLetters: false,
  typeOneBox: true,
  mcMulti: true,
  indentDefs: false,
  coverType: false,
  studyStyle: 'termdef',
  simple: true,
  cover: {},
};
