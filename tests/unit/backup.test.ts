// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import Dexie from 'dexie';
import { db, StudyDb } from '../../src/db/schema';
import * as repo from '../../src/db/repo';
import { buildBackup, mergeBackup } from '../../src/db/backup';
import type { ReviewPack } from '../../src/types';
import { newState, scheduleAfterSession } from '../../src/core/scheduler';
import { emptyRewards } from '../../src/core/rewards';

const pack: ReviewPack = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8'));
const T = '2026-11-29';

async function snapshot() {
  const strip = (rows: object[]) => rows.map((r) => JSON.parse(JSON.stringify(r)));
  return {
    items: strip(await db.items.orderBy('id').toArray()),
    packs: strip(await db.packs.orderBy('id').toArray()),
    cardStates: strip(await db.cardStates.toArray()),
    cardEdits: strip(await db.cardEdits.toArray()),
    logs: strip(await db.logs.orderBy('id').toArray()),
    lessonStates: strip(await db.lessonStates.toArray()),
    rewards: strip(await db.rewards.toArray()),
    focusLog: strip(await db.focusLog.toArray()),
    settings: strip(await db.settings.toArray()),
    files: (await db.files.toArray()).map((f) => ({ ...f, blob: f.size })),
  };
}

describe('backup and merge', () => {
  beforeEach(async () => {
    await repo.wipeAll();
  });

  it('export → wipe → import gives an identical state', async () => {
    const folder = await repo.createFolder('Science');
    await repo.savePack(pack, 'new', { parentId: folder, kind: 'document', file: { name: 'mini.docx', mime: 'application/zip', blob: new Blob([new Uint8Array([1, 2, 3])]) } });
    await repo.putStates(pack.cards.slice(0, 3).map((c) => scheduleAfterSession(newState(pack.id, c.id, T), false, T)));
    await repo.addLogs([{ packId: pack.id, cardId: pack.cards[0].id, ts: 1, app: 'learn', qtype: 'type', correct: true }]);
    await repo.saveBlurt(pack.id, 'L1', 40, [pack.cards[3].id], 5);
    await repo.editCard(pack.id, pack.cards[0].id, { alts: ['KKK'], highlights: ['Katipunan', 'lihim'] });
    await repo.putRewards({ ...emptyRewards(5), xpTotal: 120, coins: 7 });
    await repo.addFocus(24, `${pack.id}|L1`);
    await repo.setSetting('newPerDay', 10);
    const before = await snapshot();
    const file = JSON.parse(JSON.stringify(await buildBackup()));
    expect(file.files[0].base64).toBe('AQID');
    await repo.wipeAll();
    expect(await db.items.count()).toBe(0);
    const sum = await mergeBackup(file);
    expect(sum.itemsAdded).toBe(2);
    const after = await snapshot();
    // updatedAt on rewards is touched by put; compare everything else
    expect({ ...after, rewards: after.rewards.map((r: { updatedAt: number }) => ({ ...r, updatedAt: 0 })) }).toEqual({
      ...before,
      rewards: before.rewards.map((r: { updatedAt: number }) => ({ ...r, updatedAt: 0 })),
    });
    expect((await repo.getFile(pack.id))!.size).toBe(3);
  });

  it('merge conflict: the newer record wins, logs are unioned, rewards combined, local settings win', async () => {
    await repo.savePack(pack);
    const id = pack.cards[0].id;
    await db.cardStates.put({ ...newState(pack.id, id, T), box: 2, updatedAt: 100 });
    await db.cardStates.put({ ...newState(pack.id, pack.cards[1].id, T), box: 5, updatedAt: 900 });
    await db.logs.put({ id: 'local-log', packId: pack.id, ts: 1, app: 'learn', correct: true });
    await db.settings.put({ key: 'newPerDay', value: 10, updatedAt: 1 });
    await db.rewards.put({ ...emptyRewards(1), key: 'me', xpTotal: 300, coins: 2, streakDays: ['2026-11-01'] });
    const incoming = await buildBackup(true);
    incoming.cardStates = [
      { ...newState(pack.id, id, T), box: 4, updatedAt: 500 },
      { ...newState(pack.id, pack.cards[1].id, T), box: 1, updatedAt: 200 },
    ];
    incoming.logs = [
      { id: 'remote-log', packId: pack.id, ts: 2, app: 'learn', correct: false },
      { id: 'local-log', packId: pack.id, ts: 1, app: 'learn', correct: true },
    ];
    incoming.settings = [
      { key: 'newPerDay', value: 99, updatedAt: 5 },
      { key: 'hearts', value: false, updatedAt: 5 },
    ];
    incoming.rewards = [{ ...emptyRewards(1), key: 'me', xpTotal: 100, coins: 9, streakDays: ['2026-11-02'], updatedAt: 99 }];
    const sum = await mergeBackup(incoming);
    expect(sum.cardsUpdated).toBe(1);
    expect(sum.logsAdded).toBe(1);
    expect((await db.cardStates.get([pack.id, id]))!.box).toBe(4);
    expect((await db.cardStates.get([pack.id, pack.cards[1].id]))!.box).toBe(5);
    const s = await repo.getSettings();
    expect(s.newPerDay).toBe(10);
    expect(s.hearts).toBe(false);
    const r = (await db.rewards.get('me'))!;
    expect(r.xpTotal).toBe(300);
    expect(r.coins).toBe(9);
    expect(r.streakDays).toEqual(['2026-11-01', '2026-11-02']);
  });

  it('re-importing the same pack keeps progress for unchanged cards; copies get a new id', async () => {
    await repo.savePack(pack);
    await repo.putStates(pack.cards.map((c) => ({ ...newState(pack.id, c.id, T), box: 3 })));
    const changed = { ...pack, cards: [...pack.cards.slice(1), { ...pack.cards[0], id: 'brand-new-id', prompt: 'changed' }] };
    const r = await repo.savePack(changed, 'update');
    expect(r.kept).toBe(7);
    expect(r.removed).toBe(1);
    expect((await repo.statesFor(pack.id)).get(pack.cards[1].id)!.box).toBe(3);
    const copy = await repo.savePack(pack, 'copy');
    expect(copy.id).not.toBe(pack.id);
    expect((await repo.allPacks()).length).toBe(2);
  });
});

describe('library', () => {
  beforeEach(async () => {
    await repo.wipeAll();
  });

  it('rename, move, delete → bin → restore, empty bin, auto-purge after 30 days', async () => {
    const f = await repo.createFolder('Sci');
    await repo.renameItem(f, 'Science');
    expect((await repo.getItem(f))!.name).toBe('Science');
    await repo.savePack(pack);
    expect(await repo.moveItem(pack.id, f)).toBe(true);
    expect((await repo.getItem(pack.id))!.parentId).toBe(f);
    // a folder can't go inside itself
    const sub = await repo.createFolder('Sub', f);
    expect(await repo.moveItem(f, sub)).toBe(false);

    await repo.putStates([{ ...newState(pack.id, pack.cards[0].id, T), box: 3 }]);
    await repo.deleteItem(pack.id);
    expect((await repo.allPacks()).length).toBe(0);
    expect((await repo.binItems()).map((i) => i.id)).toEqual([pack.id]);
    expect((await repo.statesFor(pack.id)).size).toBe(1); // progress kept in the bin
    await repo.restoreItem(pack.id);
    expect((await repo.getItem(pack.id))!.parentId).toBe(f);
    expect((await repo.allPacks()).length).toBe(1);

    // deleting a folder hides what's inside; emptying the bin removes it all for good
    await repo.deleteItem(f);
    expect((await repo.allPacks()).length).toBe(0);
    expect(await repo.emptyBin()).toBe(1);
    expect(await db.items.count()).toBe(0);
    expect(await db.packs.count()).toBe(0);
    expect(await db.cardStates.count()).toBe(0);

    // auto-purge
    await repo.savePack(pack);
    await repo.deleteItem(pack.id);
    expect(await repo.autoPurge(Date.now() + 29 * 86400000)).toBe(0);
    expect(await repo.autoPurge(Date.now() + 31 * 86400000)).toBe(1);
    expect(await db.items.count()).toBe(0);
  });

  it('restoring into a folder that is gone puts the item at the Library root', async () => {
    const f = await repo.createFolder('Old');
    await repo.savePack(pack, 'new', { parentId: f });
    await repo.deleteItem(pack.id);
    await repo.deleteItem(f);
    await repo.purgeItem(f);
    await repo.restoreItem(pack.id);
    expect((await repo.getItem(pack.id))!.parentId).toBeNull();
  });

  it('deleting a lesson sends it and its cards to the bin, and restore puts them back', async () => {
    await repo.savePack(pack);
    await repo.deleteLesson(pack.id, 'L1');
    let p = (await repo.getPack(pack.id))!;
    expect(p.data.lessons.map((l) => l.id)).toEqual(['L2']);
    expect(p.data.cards.every((c) => c.lesson === 'L2')).toBe(true);
    const bin = await repo.binItems();
    expect(bin[0].kind).toBe('lesson');
    expect(bin[0].payload!.cards).toHaveLength(4);
    await repo.restoreItem(bin[0].id);
    p = (await repo.getPack(pack.id))!;
    expect(p.data.lessons.map((l) => l.id)).toEqual(['L1', 'L2']);
    expect(p.data.cards).toHaveLength(8);
  });

  it('renames and reorders lessons; card edits keep the id', async () => {
    await repo.savePack(pack);
    await repo.renameLesson(pack.id, 'L2', 'Panitikan');
    await repo.moveLesson(pack.id, 'L2', -1);
    const p = (await repo.getPack(pack.id))!;
    expect(p.data.lessons.map((l) => l.title)).toEqual(['Panitikan', 'Aralin 1: Ang Katipunan']);
    await repo.editCard(pack.id, pack.cards[4].id, { term: 'Tanaga (tula)' });
    const e = (await repo.getPack(pack.id))!.data.cards.find((c) => c.id === pack.cards[4].id)!;
    expect(e.term).toBe('Tanaga (tula)');
  });

  it('merges a flashcard set into a pack with the chosen lessons, and moves the set to the bin', async () => {
    await repo.savePack(pack);
    const set: ReviewPack = {
      ...pack,
      id: 'quizlet',
      title: 'Quizlet',
      lessons: [{ id: 'L1', title: 'Flashcards', keyTerms: [], blocks: [] }],
      cards: [
        { id: 'q1', lesson: 'L1', kind: 'D', term: 'Alamat', prompt: 'Kuwento ng pinagmulan.' },
        { id: 'q2', lesson: 'L1', kind: 'Q', term: 'Emilio Aguinaldo', prompt: 'Sino ang nahalal?' },
      ],
      images: {},
    };
    await repo.savePack(set, 'new', { kind: 'flashcards' });
    await repo.putStates([{ ...newState('quizlet', 'q1', T), box: 2 }]);
    const n = await repo.mergeInto('quizlet', pack.id, { q1: 'L2', q2: 'L1' });
    expect(n).toBe(2);
    const p = (await repo.getPack(pack.id))!;
    expect(p.data.cards.find((c) => c.id === 'q1')!.lesson).toBe('L2');
    expect((await repo.statesFor(pack.id)).get('q1')!.box).toBe(2);
    expect((await repo.getItem('quizlet'))!.deletedAt).toBeTruthy();
  });
});

describe('v1 → v2 migration', () => {
  it('keeps packs, progress, logs and lesson states', async () => {
    const name = 'migrate-test';
    await Dexie.delete(name);
    const v1 = new Dexie(name);
    v1.version(1).stores({
      packs: 'id, updatedAt',
      cardStates: '[packId+cardId], packId, due, box, lapses, seen, correct, wrong, lastReviewed, updatedAt',
      logs: 'id, packId, cardId, lessonId, ts, mode',
      lessonStates: '[packId+lessonId], packId, updatedAt',
      settings: 'key',
    });
    await v1.table('packs').put({ id: pack.id, title: 'My PKLP', subject: 'AP', created: '', importedAt: 10, updatedAt: 20, examDate: '2026-12-10', data: pack });
    await v1.table('cardStates').put({ ...newState(pack.id, pack.cards[0].id, T), box: 4 });
    await v1.table('logs').put({ id: 'l1', packId: pack.id, ts: 1, mode: 'typed', correct: true });
    await v1.table('lessonStates').put({ packId: pack.id, lessonId: 'L1', blurtHistory: [{ date: T, pct: 50 }], reciteMissed: [], updatedAt: 1 });
    await v1.table('settings').put({ key: 'theme', value: 'arcana', updatedAt: 1 });
    v1.close();

    const v2 = new StudyDb(name);
    await v2.open();
    const item = (await v2.items.get(pack.id))!;
    expect(item).toMatchObject({ kind: 'pack', name: 'My PKLP', parentId: null, examDate: '2026-12-10', subject: 'AP' });
    expect((await v2.packs.get(pack.id))!.data.cards).toHaveLength(8);
    expect((await v2.cardStates.get([pack.id, pack.cards[0].id]))!.box).toBe(4);
    expect(await v2.logs.get('l1')).toMatchObject({ app: 'learn', qtype: 'type' });
    expect((await v2.lessonStates.get([pack.id, 'L1']))!.blurtHistory).toHaveLength(1);
    expect(await v2.settings.get('theme')).toBeUndefined();
    v2.close();
  });
});

describe('v2 → v3 migration', () => {
  it('turns auto-advance off once and keeps packs and progress', async () => {
    const name = 'migrate-v3-test';
    await Dexie.delete(name);
    const v2 = new Dexie(name);
    v2.version(2).stores({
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
    });
    await v2.table('items').put({ id: pack.id, kind: 'pack', name: 'Mini', parentId: null, created: 1, updatedAt: 1 });
    await v2.table('packs').put({ id: pack.id, data: pack, updatedAt: 1 });
    await v2.table('cardStates').put({ ...newState(pack.id, pack.cards[0].id, T), box: 3 });
    await v2.table('settings').put({ key: 'autoAdvanceMs', value: 700, updatedAt: 1 });
    await v2.table('settings').put({ key: 'newPerDay', value: 40, updatedAt: 1 });
    await v2.table('rewards').put({ ...emptyRewards(1), key: 'me', xpTotal: 250, coins: 9 });
    v2.close();

    const v3 = new StudyDb(name);
    await v3.open();
    expect(v3.verno).toBe(3);
    expect((await v3.settings.get('autoAdvanceMs'))!.value).toBe(0);
    expect((await v3.settings.get('autoAdvanceNoteSeen'))!.value).toBe(false);
    expect((await v3.settings.get('newPerDay'))!.value).toBe(40);
    expect((await v3.packs.get(pack.id))!.data.cards).toHaveLength(pack.cards.length);
    expect((await v3.cardStates.get([pack.id, pack.cards[0].id]))!.box).toBe(3);
    expect((await v3.rewards.get('me'))!.xpTotal).toBe(250);
    v3.close();
  });

  it('a fresh install defaults to Continue (no auto-advance)', async () => {
    await repo.wipeAll();
    expect((await repo.getSettings()).autoAdvanceMs).toBe(0);
  });
});

describe('carryCardId (Pack Studio renames a card)', () => {
  beforeEach(async () => {
    await repo.wipeAll();
  });
  it('moves progress, edits and logs to the new id', async () => {
    await repo.savePack(pack);
    const old = pack.cards[0].id;
    await repo.putStates([{ ...newState(pack.id, old, T), box: 5 }]);
    await repo.editCard(pack.id, old, { alts: ['KKK'] });
    await repo.addLogs([{ packId: pack.id, cardId: old, ts: 1, app: 'learn', correct: true }]);
    await repo.carryCardId(pack.id, old, 'new-id');
    expect(await db.cardStates.get([pack.id, old])).toBeUndefined();
    expect((await db.cardStates.get([pack.id, 'new-id']))!.box).toBe(5);
    const ed = (await db.cardEdits.get([pack.id, 'new-id']))!;
    expect(ed.alts).toEqual(['KKK']);
    expect(ed.prevIds).toContain(old);
    expect(await db.cardEdits.get([pack.id, old])).toBeUndefined();
    expect((await db.logs.toArray()).every((l) => l.cardId !== old)).toBe(true);
  });
  it('never overwrites progress that already exists under the new id', async () => {
    await repo.savePack(pack);
    const [a, b] = [pack.cards[0].id, pack.cards[1].id];
    await repo.putStates([{ ...newState(pack.id, a, T), box: 2 }, { ...newState(pack.id, b, T), box: 6 }]);
    await repo.carryCardId(pack.id, a, b);
    expect((await db.cardStates.get([pack.id, b]))!.box).toBe(6);
  });
});

describe('card edits reach every screen', () => {
  it('green words saved as an edit show on the card that Quick Add / Learn read', async () => {
    await repo.wipeAll();
    await repo.savePack(pack);
    const c = pack.cards[0];
    await repo.editCard(pack.id, c.id, { highlights: ['Espanya'] });
    const got = (await repo.getPack(pack.id))!.data.cards.find((x) => x.id === c.id)!;
    expect(got.highlights).toEqual(['Espanya']);
  });
});

describe('removing the last green word sticks', () => {
  it('an explicit empty list overrides the pack; undefined means no override', async () => {
    await repo.wipeAll();
    await repo.savePack({ ...pack, cards: pack.cards.map((c, i) => (i ? c : { ...c, highlights: ['Espanya'] })) });
    const id = pack.cards[0].id;
    await repo.editCard(pack.id, id, { highlights: [] });
    expect((await repo.getPack(pack.id))!.data.cards.find((c) => c.id === id)!.highlights).toEqual([]);
    await repo.editCard(pack.id, id, { highlights: undefined });
    expect((await repo.getPack(pack.id))!.data.cards.find((c) => c.id === id)!.highlights).toEqual(['Espanya']);
  });
});

describe('quick taps on green words never overwrite each other', () => {
  it('toggleGreen reads the latest saved list, so concurrent taps all count', async () => {
    await repo.wipeAll();
    await repo.savePack(pack);
    const id = pack.cards[0].id;
    // five taps fired at once from the same stale list on screen
    await Promise.all(['a1', 'b2', 'c3', 'd4', 'e5'].map((w) => repo.toggleGreen(pack.id, id, w, [])));
    const got = (await db.cardEdits.get([pack.id, id]))!.highlights!;
    expect([...got].sort()).toEqual(['a1', 'b2', 'c3', 'd4', 'e5']);
    // and removing them all leaves an explicit empty list (not the auto words)
    await Promise.all(got.map((w) => repo.toggleGreen(pack.id, id, w, [])));
    expect((await db.cardEdits.get([pack.id, id]))!.highlights).toEqual([]);
  });
});
