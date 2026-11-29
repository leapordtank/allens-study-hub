import { useState, type ReactElement } from 'react';
import type { Item } from '../../types';
import { customBox } from '../../os/Dialog';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';

export function folderTree(items: Item[], exclude?: Set<string>): { id: string | null; name: string; depth: number }[] {
  const folders = items.filter((i) => i.kind === 'folder' && !exclude?.has(i.id));
  const out: { id: string | null; name: string; depth: number }[] = [{ id: null, name: 'Library', depth: 0 }];
  const walk = (pid: string | null, depth: number) => {
    for (const f of folders.filter((x) => x.parentId === pid).sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ id: f.id, name: f.name, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 1);
  return out;
}

function Picker({ items, initial, exclude, done }: { items: Item[]; initial: string | null; exclude?: Set<string>; done: (v: string) => void }): ReactElement {
  const [sel, setSel] = useState<string | null>(initial);
  const tree = folderTree(items, exclude);
  return (
    <div>
      <div className="listview" role="tree" aria-label="Folders" style={{ height: 220, padding: 2 }}>
        {tree.map((f) => (
          <div
            key={f.id ?? 'root'}
            role="treeitem"
            aria-selected={sel === f.id}
            tabIndex={0}
            className={`sel-row${sel === f.id ? ' is-sel' : ''}`}
            style={{ paddingLeft: 4 + f.depth * 16, display: 'flex', gap: 4, alignItems: 'center', minHeight: 24, cursor: 'pointer' }}
            onClick={() => setSel(f.id)}
            onDoubleClick={() => done(f.id ?? '__root__')}
            onKeyDown={(e) => e.key === 'Enter' && done(f.id ?? '__root__')}
          >
            <Icon name={f.id ? 'folder' : 'library'} />
            {f.name}
          </div>
        ))}
      </div>
      <div className="row row--end" style={{ marginTop: 8 }}>
        <button className="btn btn--default" onClick={() => done(sel ?? '__root__')}>
          OK
        </button>
        <button className="btn" onClick={() => done('__cancel__')}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Folder picker dialog. Resolves to a folder id, null for the Library root, or undefined when cancelled. */
export async function pickFolder(title: string, initial: string | null = null, exclude?: Set<string>): Promise<string | null | undefined> {
  const items = await repo.liveItems();
  const v = await customBox(title, (done) => <Picker items={items} initial={initial} exclude={exclude} done={done} />);
  if (v === '__cancel__') return undefined;
  return v === '__root__' ? null : v;
}

/** Inline folder dropdown (Import's "Save to folder"). */
export function FolderSelect({ items, value, onChange }: { items: Item[]; value: string | null; onChange: (v: string | null) => void }): ReactElement {
  const tree = folderTree(items);
  return (
    <span className="selectwrap">
      <select className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} aria-label="Save to folder" data-testid="save-folder">
        {tree.map((f) => (
          <option key={f.id ?? 'root'} value={f.id ?? ''}>
            {'  '.repeat(f.depth)}
            {f.name}
          </option>
        ))}
      </select>
    </span>
  );
}
