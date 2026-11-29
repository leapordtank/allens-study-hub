import { useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useLive } from '../shared/hooks';
import { Icon, KIND_ICON } from '../../os/icons';
import { confirmBox, toast } from '../../os/Dialog';
import { useLongPress, openMenu } from '../../os/ContextMenu';
import type { Item } from '../../types';

const TYPE: Record<string, string> = { folder: 'Folder', pack: 'Review pack', document: 'Word document', flashcards: 'Flashcard set', lesson: 'Lesson', card: 'Card' };

export function RecycleBin(): ReactElement {
  const data = useLive(async () => ({ bin: await repo.binItems(), items: await repo.allItemsRaw() }), []);
  const [sel, setSel] = useState<string | null>(null);
  const bin = data?.bin ?? [];
  const names = new Map((data?.items ?? []).map((i) => [i.id, i.name]));
  const where = (it: Item) => {
    if (it.kind === 'lesson' || it.kind === 'card') return it.subject ?? names.get(it.deletedFrom ?? '') ?? 'a pack';
    return it.deletedFrom ? names.get(it.deletedFrom) ?? 'Library' : 'Library';
  };
  const cur = bin.find((b) => b.id === sel);
  const restore = async (it: Item) => {
    await repo.restoreItem(it.id);
    setSel(null);
    toast(`'${it.name}' restored.`);
  };
  const purge = async (it: Item) => {
    if (!(await confirmBox('Delete permanently', `Permanently delete '${it.name}'? Its progress is deleted too. This can't be undone.`, 'Delete', 'Cancel', 'warning'))) return;
    await repo.purgeItem(it.id);
    setSel(null);
  };
  const empty = async () => {
    if (!(await confirmBox('Empty Recycle Bin', `Permanently delete all ${bin.length} item${bin.length === 1 ? '' : 's'} in the Recycle Bin? This can't be undone.`, 'Empty', 'Cancel', 'warning'))) return;
    await repo.emptyBin();
    setSel(null);
  };
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Recycle Bin">
        <button className="btn btn--small" disabled={!cur} onClick={() => cur && restore(cur)}>
          Restore
        </button>
        <button className="btn btn--small" disabled={!cur} onClick={() => cur && purge(cur)}>
          Delete permanently
        </button>
        <span className="grow" />
        <button className="btn btn--small" disabled={!bin.length} onClick={empty} data-testid="empty-bin">
          Empty Recycle Bin
        </button>
      </div>
      <div className="winbody listview">
        {!bin.length ? (
          <p style={{ padding: 12 }}>The Recycle Bin is empty.</p>
        ) : (
          <table className="details">
            <thead>
              <tr>
                <th>Name</th>
                <th>Original location</th>
                <th>Date deleted</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {bin.map((it) => (
                <BinRow key={it.id} it={it} where={where(it)} selected={sel === it.id} onSel={() => setSel(it.id)} onRestore={() => restore(it)} onPurge={() => purge(it)} />
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="statusbar">
        <span>
          {bin.length} item{bin.length === 1 ? '' : 's'}
        </span>
        <span>Items are removed for good after {repo.BIN_DAYS} days.</span>
      </div>
    </>
  );
}

function BinRow({ it, where, selected, onSel, onRestore, onPurge }: { it: Item; where: string; selected: boolean; onSel: () => void; onRestore: () => void; onPurge: () => void }): ReactElement {
  const lp = useLongPress((x, y) => {
    onSel();
    openMenu(x, y, [
      { label: 'Restore', onClick: onRestore },
      { label: 'Delete permanently', onClick: onPurge },
    ]);
  });
  return (
    <tr className={selected ? 'is-sel' : ''} onClick={onSel} onDoubleClick={onRestore} data-testid={`bin-${it.name}`} {...lp}>
      <td style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <Icon name={KIND_ICON[it.kind]} />
        {it.name}
      </td>
      <td>{where}</td>
      <td>{new Date(it.deletedAt ?? 0).toLocaleString()}</td>
      <td>{TYPE[it.kind]}</td>
    </tr>
  );
}
