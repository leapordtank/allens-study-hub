import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { db } from '../../src/db/schema';
import * as repo from '../../src/db/repo';
import { buildBackup, mergeBackup } from '../../src/db/backup';
import type { ReviewPack } from '../../src/types';
import { newState, scheduleAfterSession } from '../../src/core/scheduler';

const pack: ReviewPack = JSON.parse(readFileSync('tests/fixtures/mini.reviewpack.json', 'utf8'));
const T = '2026-11-29';

async function snapshot() {
  const strip = <T extends object>(rows: T[]) => rows.map((r) => JSON.parse(JSON.stringify(r)));
  return {
    packs: strip(await db.packs.orderBy('id').toArray()),
    cardStates: strip(await db.cardStates.toArray()),
    logs: strip(await db.logs.orderBy('id').toArray()),
    lessonStates: strip(await db.lessonStates.toArray()),
    settings: strip(await db.settings.toArray()),
  };
}

describe('backup and merge', () => {
  beforeEach(async () => {
    await repo.wipeAll();
  });

  it('export → wipe → import gives an identical state', async () => {
    await repo.savePack(pack);
    await repo.putStates(pack.cards.slice(0, 3).map((c) => scheduleAfterSession(newState(pack.id, c.id, T), false, T)));
    await repo.addLogs([{ packId: pack.id, cardId: pack.cards[0].id, ts: 1, mode: 'typed', correct: true }]);
    await repo.saveBlurt(pack.id, 'L1', 40, [pack.cards[3].id]);
    await repo.setSetting('newPerDay', 10);
    const before = await snapshot();
    const file = JSON.parse(JSON.stringify(await buildBackup()));
    await repo.wipeAll();
    expect(await db.packs.count()).toBe(0);
    const sum = await mergeBackup(file);
    expect(sum.packsAdded).toBe(1);
    expect(await snapshot()).toEqual(before);
  });

  it('re-importing the same pack keeps progress for unchanged cards', async () => {
    await repo.savePack(pack);
    await repo.putStates(pack.cards.map((c) => ({ ...newState(pack.id, c.id, T), box: 3, updatedAt: 1 })));
    const changed = { ...pack, cards: [...pack.cards.slice(1), { ...pack.cards[0], id: 'brand-new-id', prompt: 'changed' }] };
    const r = await repo.savePack(changed, 'update');
    expect(r.kept).toBe(7);
    expect(r.removed).toBe(1);
    const st = await repo.statesFor(pack.id);
    expect(st.size).toBe(7);
    expect(st.get(pack.cards[1].id)!.box).toBe(3);
    const copy = await repo.savePack(pack, 'copy');
    expect(copy.id).not.toBe(pack.id);
    expect(await db.packs.count()).toBe(2);
  });

  it('merge conflict: the newer record wins, logs are unioned, local settings win', async () => {
    await repo.savePack(pack);
    const id = pack.cards[0].id;
    await db.cardStates.put({ ...newState(pack.id, id, T), box: 2, updatedAt: 100 });
    await db.cardStates.put({ ...newState(pack.id, pack.cards[1].id, T), box: 5, updatedAt: 900 });
    await db.logs.put({ id: 'local-log', packId: pack.id, ts: 1, mode: 'typed', correct: true });
    await db.settings.put({ key: 'newPerDay', value: 10, updatedAt: 1 });
    const incoming = await buildBackup(true);
    incoming.cardStates = [
      { ...newState(pack.id, id, T), box: 4, updatedAt: 500 }, // newer → wins
      { ...newState(pack.id, pack.cards[1].id, T), box: 1, updatedAt: 200 }, // older → loses
    ];
    incoming.logs = [{ id: 'remote-log', packId: pack.id, ts: 2, mode: 'mc', correct: false }, { id: 'local-log', packId: pack.id, ts: 1, mode: 'typed', correct: true }];
    incoming.settings = [
      { key: 'newPerDay', value: 99, updatedAt: 5 },
      { key: 'mcFirst', value: false, updatedAt: 5 },
    ];
    const sum = await mergeBackup(incoming);
    expect(sum.cardsUpdated).toBe(1);
    expect(sum.logsAdded).toBe(1);
    expect((await db.cardStates.get([pack.id, id]))!.box).toBe(4);
    expect((await db.cardStates.get([pack.id, pack.cards[1].id]))!.box).toBe(5);
    expect(await db.logs.count()).toBe(2);
    const s = await repo.getSettings();
    expect(s.newPerDay).toBe(10);
    expect(s.mcFirst).toBe(false);
  });
});
