// All reads and writes go through here. Every mutation sets updatedAt.
import { db, type FocusLog, type WinState } from './schema';
import type { Card, CardEdit, CardState, FileRow, Item, ItemKind, LessonState, LogEntry, PackRecord, PackRow, ReviewPack, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { localDate } from '../core/dates';
import { makeDueToday, newState } from '../core/scheduler';
import { uuid } from '../core/ids';
import { applyFreeze, countQuestion, emptyRewards, refillHearts, withDefaults, type Rewards } from '../core/rewards';
import { ensureQuests } from '../core/gamify';
import { initialTimer, type TimerState } from '../core/timer';

// ---- change notifications ----
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export const dbVersion = (): number => version;
export function changed(): void {
  version++;
  listeners.forEach((l) => l());
}

const PACK_KINDS: ItemKind[] = ['pack', 'document', 'flashcards'];
export const BIN_DAYS = 30;

// ---- items / library ----
export const getItem = (id: string): Promise<Item | undefined> => db.items.get(id);
export const allItemsRaw = (): Promise<Item[]> => db.items.toArray();

/** Items that are not in the bin (and whose folders aren't either). */
export async function liveItems(): Promise<Item[]> {
  const all = await db.items.toArray();
  const byId = new Map(all.map((i) => [i.id, i]));
  const dead = (i: Item): boolean => {
    for (let cur: Item | undefined = i, n = 0; cur && n < 50; cur = cur.parentId ? byId.get(cur.parentId) : undefined, n++) {
      if (cur.deletedAt) return true;
    }
    return false;
  };
  return all.filter((i) => i.kind !== 'lesson' && i.kind !== 'card' && !dead(i));
}

export async function binItems(): Promise<Item[]> {
  return (await db.items.toArray()).filter((i) => i.deletedAt).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

export async function createFolder(name: string, parentId: string | null = null): Promise<string> {
  const now = Date.now();
  const id = 'f-' + uuid();
  await db.items.put({ id, kind: 'folder', name: name.trim() || 'New Folder', parentId, created: now, updatedAt: now });
  changed();
  return id;
}

export async function updateItem(id: string, patch: Partial<Omit<Item, 'id'>>): Promise<void> {
  const it = await db.items.get(id);
  if (!it) return;
  const next: Item = { ...it, ...patch, updatedAt: Date.now() };
  if ('examDate' in patch && !patch.examDate) delete next.examDate;
  await db.items.put(next);
  changed();
}

export const renameItem = (id: string, name: string): Promise<void> => updateItem(id, { name: name.trim() || 'Untitled' });

async function descendants(id: string, skipDeleted = false): Promise<Item[]> {
  const all = await db.items.toArray();
  const out: Item[] = [];
  const walk = (pid: string) => {
    for (const c of all) {
      if (c.parentId !== pid || (skipDeleted && c.deletedAt)) continue;
      out.push(c);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

export async function moveItem(id: string, parentId: string | null): Promise<boolean> {
  if (id === parentId) return false;
  if (parentId && (await descendants(id)).some((d) => d.id === parentId)) return false; // no folder into itself
  await updateItem(id, { parentId });
  return true;
}

/** Delete = move to the Recycle Bin (progress kept until the bin is emptied). */
export async function deleteItem(id: string): Promise<void> {
  const it = await db.items.get(id);
  if (!it) return;
  await db.items.put({ ...it, deletedAt: Date.now(), deletedFrom: it.parentId, pinned: false, updatedAt: Date.now() });
  changed();
}

export async function restoreItem(id: string): Promise<void> {
  const it = await db.items.get(id);
  if (!it || !it.deletedAt) return;
  if ((it.kind === 'lesson' || it.kind === 'card') && it.payload) {
    const row = await db.packs.get(it.payload.packId);
    if (row) {
      const data = { ...row.data };
      if (it.kind === 'lesson' && it.payload.lesson) {
        const lessons = [...data.lessons];
        lessons.splice(Math.min(it.payload.index ?? lessons.length, lessons.length), 0, it.payload.lesson);
        data.lessons = lessons;
      }
      const have = new Set(data.cards.map((c) => c.id));
      data.cards = [...data.cards, ...(it.payload.cards ?? []).filter((c) => !have.has(c.id))];
      await db.packs.put({ ...row, data, updatedAt: Date.now() });
    }
    await db.items.delete(id);
    changed();
    return;
  }
  let parentId = it.deletedFrom ?? it.parentId ?? null;
  if (parentId) {
    const p = await db.items.get(parentId);
    if (!p || p.deletedAt) parentId = null;
  }
  const next: Item = { ...it, parentId, updatedAt: Date.now() };
  delete next.deletedAt;
  delete next.deletedFrom;
  await db.items.put(next);
  changed();
}

/** Permanent delete: the item, everything inside it, and all their data and progress. */
export async function purgeItem(id: string): Promise<void> {
  const it = await db.items.get(id);
  if (!it) return;
  // items inside that were deleted on their own stay in the bin
  const all = [it, ...(await descendants(id, true))];
  await db.transaction('rw', [db.items, db.packs, db.files, db.cardStates, db.cardEdits, db.logs, db.lessonStates], async () => {
    for (const x of all) {
      await db.items.delete(x.id);
      if (PACK_KINDS.includes(x.kind)) {
        await db.packs.delete(x.id);
        await db.files.where('itemId').equals(x.id).delete();
        await db.cardStates.where('packId').equals(x.id).delete();
        await db.cardEdits.where('packId').equals(x.id).delete();
        await db.logs.where('packId').equals(x.id).delete();
        await db.lessonStates.where('packId').equals(x.id).delete();
      }
      if ((x.kind === 'lesson' || x.kind === 'card') && x.payload) {
        const ids = (x.payload.cards ?? []).map((c) => [x.payload!.packId, c.id] as [string, string]);
        await db.cardStates.bulkDelete(ids);
        await db.cardEdits.bulkDelete(ids);
      }
    }
  });
  changed();
}

export async function emptyBin(): Promise<number> {
  const bin = await binItems();
  for (const i of bin) await purgeItem(i.id);
  return bin.length;
}

/** Items in the bin for more than 30 days are removed for good. */
export async function autoPurge(now = Date.now()): Promise<number> {
  const old = (await binItems()).filter((i) => now - (i.deletedAt ?? now) > BIN_DAYS * 86400000);
  for (const i of old) await purgeItem(i.id);
  return old.length;
}

// ---- packs ----
async function freeId(id: string): Promise<string> {
  if (!(await db.items.get(id))) return id;
  for (let n = 2; ; n++) {
    const cand = `${id}-${n}`;
    if (!(await db.items.get(cand))) return cand;
  }
}

export interface SaveOpts {
  parentId?: string | null;
  kind?: ItemKind;
  file?: { name: string; mime: string; blob: Blob };
}

/** Save a new pack, or update an existing one keeping progress for cards whose id is unchanged. */
export async function savePack(
  pack: ReviewPack,
  mode: 'new' | 'update' | 'copy' = 'new',
  opts: SaveOpts = {},
): Promise<{ id: string; kept: number; added: number; removed: number }> {
  const now = Date.now();
  let p = pack;
  if (mode === 'copy' || (mode === 'new' && (await db.items.get(pack.id)))) {
    p = { ...pack, id: await freeId(pack.id), title: mode === 'copy' ? `${pack.title} (copy)` : pack.title };
  }
  const existing = await db.items.get(p.id);
  let kept = 0;
  let removed = 0;
  await db.transaction('rw', [db.items, db.packs, db.files, db.cardStates, db.cardEdits], async () => {
    if (existing && mode === 'update') {
      const ids = new Set(p.cards.map((c) => c.id));
      const states = await db.cardStates.where('packId').equals(p.id).toArray();
      const gone = states.filter((s) => !ids.has(s.cardId));
      kept = states.length - gone.length;
      removed = gone.length;
      await db.cardStates.bulkDelete(gone.map((s) => [s.packId, s.cardId] as [string, string]));
      const edits = await db.cardEdits.where('packId').equals(p.id).toArray();
      await db.cardEdits.bulkDelete(edits.filter((e) => !ids.has(e.cardId)).map((e) => [e.packId, e.cardId] as [string, string]));
    }
    const item: Item = existing && mode === 'update'
      ? { ...existing, updatedAt: now }
      : { id: p.id, kind: opts.kind ?? 'pack', name: p.title, parentId: opts.parentId ?? null, subject: p.subject || undefined, created: now, updatedAt: now };
    await db.items.put(item);
    await db.packs.put({ id: p.id, data: p, updatedAt: now });
    if (opts.file) {
      await db.files.where('itemId').equals(p.id).delete();
      await db.files.put({ id: 'file-' + p.id, itemId: p.id, name: opts.file.name, mime: opts.file.mime, blob: opts.file.blob, size: opts.file.blob.size, updatedAt: now });
    }
  });
  changed();
  return { id: p.id, kept, added: p.cards.length - kept, removed };
}

export const getPackRow = (id: string): Promise<PackRow | undefined> => db.packs.get(id);

export async function putPackData(id: string, data: ReviewPack): Promise<void> {
  await db.packs.put({ id, data, updatedAt: Date.now() });
  const it = await db.items.get(id);
  if (it) await db.items.put({ ...it, updatedAt: Date.now() });
  changed();
}

/** Card edits are layered over the imported pack data. */
function applyEdits(data: ReviewPack, edits: CardEdit[]): ReviewPack {
  if (!edits.length) return data;
  const by = new Map(edits.map((e) => [e.cardId, e]));
  return {
    ...data,
    cards: data.cards.map((c) => {
      const e = by.get(c.id);
      if (!e) return c;
      return { ...c, ...(e.term !== undefined ? { term: e.term } : {}), ...(e.prompt !== undefined ? { prompt: e.prompt } : {}), ...(e.alts !== undefined ? { alts: e.alts } : {}), ...(e.highlights !== undefined ? { highlights: e.highlights } : {}) };
    }),
  };
}

function joined(item: Item, row: PackRow, edits: CardEdit[]): PackRecord {
  return {
    id: item.id,
    kind: item.kind,
    title: item.name,
    subject: item.subject ?? row.data.subject ?? '',
    created: row.data.created,
    importedAt: item.created,
    updatedAt: Math.max(item.updatedAt, row.updatedAt),
    examDate: item.examDate,
    data: applyEdits({ ...row.data, title: item.name }, edits),
  };
}

export async function getPack(id: string): Promise<PackRecord | undefined> {
  const [item, row] = await Promise.all([db.items.get(id), db.packs.get(id)]);
  if (!item || !row) return undefined;
  return joined(item, row, await db.cardEdits.where('packId').equals(id).toArray());
}

/** All live packs (packs, documents and flashcard sets). */
export async function allPacks(): Promise<PackRecord[]> {
  const items = (await liveItems()).filter((i) => PACK_KINDS.includes(i.kind));
  const out: PackRecord[] = [];
  for (const it of items) {
    const row = await db.packs.get(it.id);
    if (row) out.push(joined(it, row, await db.cardEdits.where('packId').equals(it.id).toArray()));
  }
  return out;
}

/** The id of the pack this one should update: same id, or the same name (a re-imported Word file). */
export async function findPackMatch(p: { id: string; title: string }): Promise<string | undefined> {
  if (await packExists(p.id)) return p.id;
  const name = p.title.trim().toLowerCase();
  const hit = (await liveItems()).find((i) => PACK_KINDS.includes(i.kind) && i.name.trim().toLowerCase() === name);
  return hit?.id;
}

async function packExists(id: string): Promise<boolean> {
  const it = await db.items.get(id);
  return !!it && !it.deletedAt;
}

export const getFile = async (itemId: string): Promise<FileRow | undefined> => (await db.files.where('itemId').equals(itemId).toArray())[0];

// ---- card edits / cards ----
export const editsFor = (packId: string): Promise<CardEdit[]> => db.cardEdits.where('packId').equals(packId).toArray();

export async function editCard(packId: string, cardId: string, patch: Omit<Partial<CardEdit>, 'packId' | 'cardId'>): Promise<void> {
  const cur = (await db.cardEdits.get([packId, cardId])) ?? { packId, cardId, updatedAt: 0 };
  await db.cardEdits.put({ ...cur, ...patch, packId, cardId, updatedAt: Date.now() });
  changed();
}

/**
 * Toggle one green word on a card. Reads the latest saved list inside one transaction, so quick taps
 * never overwrite each other (a stale list on screen cannot bring a removed word back).
 * `fallback` is what the card shows when no list has been saved yet.
 */
export async function toggleGreen(packId: string, cardId: string, phrase: string, fallback: string[]): Promise<string[]> {
  let next: string[] = [];
  await db.transaction('rw', db.cardEdits, async () => {
    const cur = await db.cardEdits.get([packId, cardId]);
    next = toggleHighlight(cur?.highlights ?? fallback, phrase);
    await db.cardEdits.put({ ...(cur ?? { packId, cardId }), packId, cardId, highlights: next, updatedAt: Date.now() });
  });
  changed();
  return next;
}

/** Tap a green mark: remove every green word inside it (race-safe, like toggleGreen). */
export async function unGreen(packId: string, cardId: string, markText: string, fallback: string[]): Promise<void> {
  await db.transaction('rw', db.cardEdits, async () => {
    const cur = await db.cardEdits.get([packId, cardId]);
    const list = cur?.highlights ?? fallback;
    let next = removeInside(list, markText);
    if (next.length === list.length) next = toggleHighlight(list, markText); // nothing matched: behave like a plain toggle
    await db.cardEdits.put({ ...(cur ?? { packId, cardId }), packId, cardId, highlights: next, updatedAt: Date.now() });
  });
  changed();
}

export async function addCard(packId: string, card: Card): Promise<void> {
  const row = await db.packs.get(packId);
  if (!row || row.data.cards.some((c) => c.id === card.id)) return;
  await putPackData(packId, { ...row.data, cards: [...row.data.cards, card] });
}

/** Put cards in the Recycle Bin (restorable) without touching the pack: Quick Add removes them from the pack itself. */
export async function binCards(packId: string, cards: Card[]): Promise<void> {
  const it = await db.items.get(packId);
  const now = Date.now();
  await db.items.bulkPut(cards.map((card) => ({ id: 'c-' + uuid(), kind: 'card' as const, name: card.term || card.prompt.slice(0, 40), parentId: null, deletedAt: now, deletedFrom: packId, created: now, updatedAt: now, payload: { packId, cards: [card] }, subject: it?.name })));
  changed();
}

/** Delete a card to the Recycle Bin (restorable). */
export async function deleteCard(packId: string, cardId: string): Promise<void> {
  const row = await db.packs.get(packId);
  const card = row?.data.cards.find((c) => c.id === cardId);
  if (!row || !card) return;
  const it = await db.items.get(packId);
  const now = Date.now();
  await db.items.put({ id: 'c-' + uuid(), kind: 'card', name: card.term, parentId: null, deletedAt: now, deletedFrom: packId, created: now, updatedAt: now, payload: { packId, cards: [card] }, subject: it?.name });
  await putPackData(packId, { ...row.data, cards: row.data.cards.filter((c) => c.id !== cardId) });
}

// ---- lessons ----
export async function renameLesson(packId: string, lessonId: string, title: string): Promise<void> {
  const row = await db.packs.get(packId);
  if (!row) return;
  await putPackData(packId, { ...row.data, lessons: row.data.lessons.map((l) => (l.id === lessonId ? { ...l, title: title.trim() || l.title } : l)) });
}

export async function moveLesson(packId: string, lessonId: string, dir: -1 | 1): Promise<void> {
  const row = await db.packs.get(packId);
  if (!row) return;
  const ls = [...row.data.lessons];
  const i = ls.findIndex((l) => l.id === lessonId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ls.length) return;
  [ls[i], ls[j]] = [ls[j], ls[i]];
  await putPackData(packId, { ...row.data, lessons: ls });
}

/** Delete a lesson: it and its cards go to the Recycle Bin together. */
export async function deleteLesson(packId: string, lessonId: string): Promise<void> {
  const row = await db.packs.get(packId);
  if (!row) return;
  const index = row.data.lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) return;
  const lesson = row.data.lessons[index];
  const cards = row.data.cards.filter((c) => c.lesson === lessonId);
  const it = await db.items.get(packId);
  const now = Date.now();
  await db.items.put({
    id: 'l-' + uuid(),
    kind: 'lesson',
    name: lesson.title,
    parentId: null,
    deletedAt: now,
    deletedFrom: packId,
    created: now,
    updatedAt: now,
    subject: it?.name,
    payload: { packId, index, lesson, cards },
  });
  await putPackData(packId, { ...row.data, lessons: row.data.lessons.filter((l) => l.id !== lessonId), cards: row.data.cards.filter((c) => c.lesson !== lessonId) });
}

/** Merge a pack / flashcard set into another pack. `assign` maps source card id → target lesson id (flashcards). */
export async function mergeInto(sourceId: string, targetId: string, assign?: Record<string, string>): Promise<number> {
  const [src, dst] = await Promise.all([getPack(sourceId), db.packs.get(targetId)]);
  if (!src || !dst || sourceId === targetId) return 0;
  const data = { ...dst.data };
  const have = new Set(data.cards.map((c) => c.id));
  let added = 0;
  if (assign) {
    for (const c of src.data.cards) {
      if (have.has(c.id)) continue;
      data.cards = [...data.cards, { ...c, lesson: assign[c.id] ?? data.lessons[0].id }];
      added++;
    }
  } else {
    const used = new Set(data.lessons.map((l) => l.id));
    const map = new Map<string, string>();
    const lessons = src.data.lessons.map((l) => {
      let id = l.id;
      for (let n = 2; used.has(id); n++) id = `${l.id}-${n}`;
      used.add(id);
      map.set(l.id, id);
      return { ...l, id };
    });
    data.lessons = [...data.lessons, ...lessons];
    data.images = { ...src.data.images, ...data.images };
    for (const c of src.data.cards) {
      if (have.has(c.id)) continue;
      data.cards = [...data.cards, { ...c, lesson: map.get(c.lesson) ?? lessons[0]?.id ?? data.lessons[0].id }];
      added++;
    }
  }
  await putPackData(targetId, data);
  // move progress along with the cards
  const states = await db.cardStates.where('packId').equals(sourceId).toArray();
  await db.cardStates.bulkPut(states.filter((s) => !have.has(s.cardId)).map((s) => ({ ...s, packId: targetId, updatedAt: Date.now() })));
  await deleteItem(sourceId);
  return added;
}

export async function resetProgress(packId: string, lessonId?: string): Promise<void> {
  if (!lessonId) {
    await db.cardStates.where('packId').equals(packId).delete();
    await db.lessonStates.where('packId').equals(packId).delete();
  } else {
    const row = await db.packs.get(packId);
    const ids = (row?.data.cards ?? []).filter((c) => c.lesson === lessonId).map((c) => [packId, c.id] as [string, string]);
    await db.cardStates.bulkDelete(ids);
    await db.lessonStates.delete([packId, lessonId]);
  }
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

async function makeCardsDueToday(packId: string, cardIds: string[]): Promise<void> {
  const today = localDate();
  const map = await statesFor(packId);
  await putStates(cardIds.map((id) => makeDueToday(map.get(id) ?? newState(packId, id, today), today)));
}

// ---- logs ----
export async function addLogs(entries: Omit<LogEntry, 'id'>[]): Promise<void> {
  if (!entries.length) return;
  await db.logs.bulkPut(entries.map((e) => ({ ...e, id: uuid() })));
  changed();
}
export const logsSince = (ts: number): Promise<LogEntry[]> => db.logs.where('ts').aboveOrEqual(ts).toArray();

// ---- lesson states ----
function emptyLessonState(packId: string, lessonId: string): LessonState {
  return { packId, lessonId, blurtHistory: [], reciteMissed: [], updatedAt: 0 };
}
export async function lessonStatesFor(packId: string): Promise<Map<string, LessonState>> {
  const rows = await db.lessonStates.where('packId').equals(packId).toArray();
  return new Map(rows.map((r) => [r.lessonId, r]));
}
async function getLessonState(packId: string, lessonId: string): Promise<LessonState> {
  return (await db.lessonStates.get([packId, lessonId])) ?? emptyLessonState(packId, lessonId);
}
async function putLessonState(ls: LessonState): Promise<void> {
  await db.lessonStates.put({ ...ls, updatedAt: Date.now() });
  changed();
}

export async function saveBlurt(packId: string, lessonId: string, pct: number, gapCardIds: string[], factsChecked: number): Promise<void> {
  const today = localDate();
  const ls = await getLessonState(packId, lessonId);
  const hist = ls.blurtHistory.filter((h) => h.date !== today);
  hist.push({ date: today, pct });
  await putLessonState({ ...ls, lastBlurt: today, blurtHistory: hist.slice(-30), blurtGaps: gapCardIds });
  if (gapCardIds.length) await makeCardsDueToday(packId, gapCardIds);
  await addLogs([{ packId, lessonId, ts: Date.now(), app: 'blurt', correct: pct >= 50, answer: String(pct) }]);
  await countStreak(factsChecked);
  await questEvent('blurt', 1);
}

export async function markRecite(packId: string, lessonId: string, defKey: string, got: boolean, cardId?: string): Promise<void> {
  const ls = await getLessonState(packId, lessonId);
  const set = new Set(ls.reciteMissed);
  if (got) set.delete(defKey);
  else set.add(defKey);
  await putLessonState({ ...ls, lastRecite: localDate(), reciteMissed: [...set] });
  if (!got && cardId) await makeCardsDueToday(packId, [cardId]);
  await addLogs([{ packId, lessonId, cardId, ts: Date.now(), app: 'recite', correct: got }]);
  await questEvent('recite', 1);
}

export async function touchRecite(packId: string, lessonId: string): Promise<void> {
  const ls = await getLessonState(packId, lessonId);
  if (ls.lastRecite === localDate()) return;
  await putLessonState({ ...ls, lastRecite: localDate() });
}

// ---- rewards ----
export async function getRewards(now = Date.now()): Promise<Rewards> {
  const row = await db.rewards.get('me');
  const base: Rewards = row ? withDefaults((({ key: _k, ...r }) => r)(row)) : emptyRewards(now);
  const today = localDate(new Date(now));
  return ensureQuests(applyFreeze(refillHearts(base, now), today, now), today);
}
export async function putRewards(r: Rewards): Promise<void> {
  await db.rewards.put({ ...r, key: 'me', updatedAt: Date.now() });
  changed();
}
export async function countStreak(n: number): Promise<void> {
  if (n <= 0) return;
  await putRewards(countQuestion(await getRewards(), localDate(), n));
}

// ---- timer ----
export async function getTimer(): Promise<TimerState> {
  return (await db.timer.get('state'))?.state ?? initialTimer();
}
export async function putTimer(state: TimerState): Promise<void> {
  await db.timer.put({ key: 'state', state, updatedAt: Date.now() });
  changed();
}
export async function addFocus(minutes: number, workingOn?: string): Promise<void> {
  if (minutes <= 0) return;
  const packId = workingOn?.split('|')[0] || undefined;
  const subject = packId ? (await db.items.get(packId))?.name : undefined;
  await db.focusLog.put({ id: uuid(), date: localDate(), minutes: Math.round(minutes * 10) / 10, packId, subject, ts: Date.now() });
  changed();
}
export const focusSince = (date: string): Promise<FocusLog[]> => db.focusLog.where('date').aboveOrEqual(date).toArray();

// ---- windows / desktop ----
export async function getSession(): Promise<WinState[]> {
  return (await db.windows.get('session'))?.windows ?? [];
}
export async function putSession(windows: WinState[]): Promise<void> {
  await db.windows.put({ key: 'session', windows, updatedAt: Date.now() });
}
export async function getIconPositions(): Promise<Record<string, { x: number; y: number }>> {
  return (await db.windows.get('icons'))?.icons ?? {};
}
export async function putIconPositions(icons: Record<string, { x: number; y: number }>): Promise<void> {
  await db.windows.put({ key: 'icons', icons, updatedAt: Date.now() });
}
export async function getWinSizes(): Promise<Record<string, { w: number; h: number; x: number; y: number }>> {
  return (await db.windows.get('sizes'))?.sizes ?? {};
}
export async function putWinSize(app: string, r: { w: number; h: number; x: number; y: number }): Promise<void> {
  const sizes = await getWinSizes();
  await db.windows.put({ key: 'sizes', sizes: { ...sizes, [app]: r }, updatedAt: Date.now() });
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
  if (key === 'theme') {
    try {
      localStorage.setItem('sh-theme', JSON.stringify(value));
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
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  changed();
}

export type { FocusLog, WinState };

// ---- v3: quests, achievements, card id carry-over ----
import { removeInside, toggleHighlight } from '../core/highlights';
import { checkAchievements, isComeback, levelInfo, questProgress, type AchievementDef, type QuestDef, type QuestKind } from '../core/gamify';

type GameListener = (e: { quests: QuestDef[]; achievements: AchievementDef[]; levelUp?: number }) => void;
const gameListeners = new Set<GameListener>();
/** UI subscribes to show "Quest done" / achievement / level-up messages. */
export function onGameEvent(l: GameListener): () => void {
  gameListeners.add(l);
  return () => gameListeners.delete(l);
}
function emitGame(e: { quests: QuestDef[]; achievements: AchievementDef[]; levelUp?: number }): void {
  if (e.quests.length || e.achievements.length || e.levelUp) gameListeners.forEach((l) => l(e));
}

/** Count progress toward today's quests (and pay out finished ones). */
export async function questEvent(kind: QuestKind, n = 1): Promise<void> {
  if (n <= 0) return;
  const before = await getRewards();
  const { rewards, finished } = questProgress(before, kind, n, localDate());
  await putRewards(rewards);
  const lv0 = levelInfo(before.xpTotal).level;
  const lv1 = levelInfo(rewards.xpTotal).level;
  emitGame({ quests: finished, achievements: [], levelUp: lv1 > lv0 ? lv1 : undefined });
}

/** After a Learn round: round counters, quests (typed / perfect / mastered), achievements, level-up. */
export async function recordRound(opts: {
  packId: string;
  typedRight: number;
  perfect: boolean;
  newlyMastered: number;
  xpBefore: number;
}): Promise<void> {
  const today = localDate();
  let r = await getRewards();
  r = { ...r, roundsDone: r.roundsDone + 1, perfectRounds: r.perfectRounds + (opts.perfect ? 1 : 0) };
  const quests: QuestDef[] = [];
  for (const [kind, n] of [
    ['typed', opts.typedRight],
    ['perfect', opts.perfect ? 1 : 0],
    ['master', opts.newlyMastered],
  ] as [QuestKind, number][]) {
    if (n <= 0) continue;
    const q = questProgress(r, kind, n, today);
    r = q.rewards;
    quests.push(...q.finished);
  }
  // mastery achievements
  const row = await db.packs.get(opts.packId);
  const states = await statesFor(opts.packId);
  let lessonMastered = false;
  let packMastered = false;
  if (row && row.data.cards.length) {
    const mastered = (id: string) => (states.get(id)?.box ?? 0) >= 3;
    packMastered = row.data.cards.every((c) => mastered(c.id));
    lessonMastered = row.data.lessons.some((l) => {
      const cs = row.data.cards.filter((c) => c.lesson === l.id);
      return cs.length > 0 && cs.every((c) => mastered(c.id));
    });
  }
  const a = checkAchievements(r, today, { lessonMastered, packMastered, comeback: isComeback(r, today) });
  r = a.rewards;
  await putRewards(r);
  const lv0 = levelInfo(opts.xpBefore).level;
  const lv1 = levelInfo(r.xpTotal).level;
  emitGame({ quests, achievements: a.earned, levelUp: lv1 > lv0 ? lv1 : undefined });
}

/** A card's text changed in Pack Studio, so its id changed: carry its progress, edits and logs over. */
export async function carryCardId(packId: string, oldId: string, newId: string): Promise<void> {
  if (oldId === newId) return;
  await db.transaction('rw', [db.cardStates, db.cardEdits, db.logs], async () => {
    const st = await db.cardStates.get([packId, oldId]);
    if (st && !(await db.cardStates.get([packId, newId]))) {
      await db.cardStates.put({ ...st, cardId: newId, updatedAt: Date.now() });
      await db.cardStates.delete([packId, oldId]);
    }
    const ed = await db.cardEdits.get([packId, oldId]);
    const prev = [...new Set([...(ed?.prevIds ?? []), oldId])];
    await db.cardEdits.put({ ...(ed ?? {}), packId, cardId: newId, prevIds: prev, updatedAt: Date.now() });
    if (ed) await db.cardEdits.delete([packId, oldId]);
    await db.logs.where('cardId').equals(oldId).modify({ cardId: newId });
  });
  changed();
}
