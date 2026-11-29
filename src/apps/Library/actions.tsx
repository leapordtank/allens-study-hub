// Library actions shared by the Library window, context menus and the Desktop.
import * as repo from '../../db/repo';
import type { Item } from '../../types';
import { confirmBox, alertBox, promptBox, customBox, toast } from '../../os/Dialog';
import { open } from '../../os/wm';
import { pickFolder } from '../shared/FolderPicker';
import { downloadBlob } from '../../db/backup';
import { slugify } from '../../core/ids';
import { stripMarkup } from '../../core/markup';
import { autoAssign } from '../../import/autoAssign';

export async function newFolder(parentId: string | null): Promise<string | null> {
  const name = await promptBox('New Folder', 'Folder name:', 'New Folder');
  if (name === null) return null;
  const id = await repo.createFolder(name || 'New Folder', parentId);
  return id;
}

export async function moveItems(items: Item[]): Promise<void> {
  if (!items.length) return;
  const exclude = new Set(items.filter((i) => i.kind === 'folder').map((i) => i.id));
  const target = await pickFolder(items.length === 1 ? `Move '${items[0].name}' to…` : `Move ${items.length} items to…`, items[0].parentId, exclude);
  if (target === undefined) return;
  let bad = 0;
  for (const it of items) if (!(await repo.moveItem(it.id, target))) bad++;
  if (bad) await alertBox('Move', "A folder can't be moved inside itself.", 'warning');
}

export async function deleteItems(items: Item[]): Promise<boolean> {
  if (!items.length) return false;
  const msg = items.length === 1 ? `Move '${items[0].name}' to the Recycle Bin?` : `Move these ${items.length} items to the Recycle Bin?`;
  if (!(await confirmBox('Confirm Delete', msg, 'Yes', 'No', 'warning'))) return false;
  for (const it of items) await repo.deleteItem(it.id);
  return true;
}

export async function exportItem(it: Item): Promise<void> {
  if (it.kind === 'folder') return;
  if (it.kind === 'document') {
    const f = await repo.getFile(it.id);
    if (f) return downloadBlob(f.name, f.blob);
  }
  const p = await repo.getPack(it.id);
  if (!p) return;
  if (it.kind === 'flashcards') {
    const tsv = p.data.cards.map((c) => `${stripMarkup(c.term)}\t${stripMarkup(c.prompt).replace(/\s+/g, ' ')}`).join('\n') + '\n';
    return downloadBlob(`${slugify(it.name)}.tsv`, new Blob([tsv], { type: 'text/tab-separated-values' }));
  }
  downloadBlob(`${slugify(it.name)}.reviewpack.json`, new Blob([JSON.stringify({ ...p.data, title: it.name })], { type: 'application/json' }));
}

export async function mergeItem(it: Item): Promise<void> {
  const packs = (await repo.allPacks()).filter((p) => p.id !== it.id && p.kind !== 'flashcards');
  if (!packs.length) return alertBox('Merge', 'There is no other pack to merge into yet.', 'info');
  const target = await customBox(`Merge '${it.name}' into…`, (done) => (
    <div>
      <p style={{ marginTop: 0 }}>Choose the pack to add these cards to. {it.kind === 'flashcards' ? 'Each card goes to the lesson that mentions it most.' : 'Its lessons are added at the end.'}</p>
      <div className="listview" style={{ maxHeight: 220, padding: 2 }} role="listbox" aria-label="Packs">
        {packs.map((p) => (
          <div key={p.id} role="option" aria-selected="false" tabIndex={0} className="sel-row" style={{ padding: '4px 6px', cursor: 'pointer', minHeight: 28 }} onClick={() => done(p.id)} onKeyDown={(e) => e.key === 'Enter' && done(p.id)}>
            {p.title}
          </div>
        ))}
      </div>
      <div className="row row--end" style={{ marginTop: 8 }}>
        <button className="btn" onClick={() => done('')}>
          Cancel
        </button>
      </div>
    </div>
  ));
  if (!target) return;
  const src = await repo.getPack(it.id);
  const dst = await repo.getPack(target);
  if (!src || !dst) return;
  let assign: Record<string, string> | undefined;
  if (it.kind === 'flashcards') {
    const lessonIds = autoAssign(src.data.cards.map((c) => ({ term: c.term, prompt: c.prompt, kind: c.kind })), dst.data.lessons);
    assign = Object.fromEntries(src.data.cards.map((c, i) => [c.id, lessonIds[i]]));
  }
  const n = await repo.mergeInto(it.id, target, assign);
  toast(`Merged ${n} card${n === 1 ? '' : 's'} into ${dst.title}. '${it.name}' is in the Recycle Bin.`);
}

export async function resetItem(it: Item, lessonId?: string): Promise<void> {
  if (!(await confirmBox('Reset progress', `Reset all progress for '${it.name}'${lessonId ? ' (this lesson)' : ''}? The cards become new again.`, 'Reset', 'Cancel', 'warning'))) return;
  await repo.resetProgress(it.id, lessonId);
  toast('Progress reset.');
}

export function openProperties(it: Item): void {
  open('properties', { id: it.id });
}
