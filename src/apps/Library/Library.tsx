import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import { Icon, KIND_ICON } from '../../os/icons';
import { openMenu, menuFromElement, useLongPress, type MenuItem } from '../../os/ContextMenu';
import * as repo from '../../db/repo';
import { useLive, usePhone, useSettings } from '../shared/hooks';
import type { Item } from '../../types';
import { masteryPct } from '../../core/memorise';
import { openItem } from '../shared/open';
import { deleteItems, exportItem, mergeItem, moveItems, newFolder, openProperties, resetItem } from './actions';
import { folderTree } from '../shared/FolderPicker';

const TYPE: Record<string, string> = { folder: 'Folder', pack: 'Review pack', document: 'Word document', flashcards: 'Flashcard set' };

interface Row {
  it: Item;
  cards: number;
  mastery: number;
}

export function Library(): ReactElement {
  const win = useWin();
  const phone = usePhone();
  const settings = useSettings();
  const pick = win.props.pick as string | undefined;
  const [folder, setFolder] = useState<string | null>((win.props.folderId as string) ?? null);
  const [view, setView] = useState<'icons' | 'details'>('details');
  const [sel, setSel] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const anchor = useRef<string | null>(null);

  useEffect(() => {
    if (win.props.folderId !== undefined) setFolder((win.props.folderId as string) ?? null);
  }, [win.props.folderId]);

  const data = useLive(async () => {
    const items = await repo.liveItems();
    const rows: Row[] = [];
    for (const it of items) {
      if (it.kind === 'folder') rows.push({ it, cards: 0, mastery: 0 });
      else {
        const p = await repo.getPackRow(it.id);
        const st = await repo.statesFor(it.id);
        rows.push({ it, cards: p?.data.cards.length ?? 0, mastery: p ? masteryPct(p.data.cards, st) : 0 });
      }
    }
    return { items, rows, binCount: (await repo.binItems()).length };
  }, []);

  const items = data?.items ?? [];
  const folderItem = items.find((i) => i.id === folder);
  useEffect(() => {
    if (data && folder && !folderItem) setFolder(null); // folder was deleted
  }, [data, folder, folderItem]);
  useEffect(() => {
    win.setTitle(pick === 'recite' ? 'Cover: choose a pack' : folderItem ? `${folderItem.name} - My Library` : 'My Library');
  }, [folderItem?.name, pick]);

  const rows = useMemo(() => {
    const r = (data?.rows ?? []).filter((x) => x.it.parentId === folder);
    const val = (x: Row): string | number => {
      switch (sort.key) {
        case 'type':
          return TYPE[x.it.kind];
        case 'subject':
          return x.it.subject ?? '';
        case 'cards':
          return x.cards;
        case 'mastery':
          return x.mastery;
        case 'exam':
          return x.it.examDate ?? '';
        case 'modified':
          return x.it.updatedAt;
        default:
          return x.it.name.toLowerCase();
      }
    };
    return r.sort((a, b) => {
      if ((a.it.kind === 'folder') !== (b.it.kind === 'folder')) return a.it.kind === 'folder' ? -1 : 1;
      const va = val(a);
      const vb = val(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [data, folder, sort]);

  const selItems = rows.filter((r) => sel.includes(r.it.id)).map((r) => r.it);
  const one = selItems.length === 1 ? selItems[0] : null;

  const openIt = (it: Item) => {
    if (it.kind === 'folder') {
      setFolder(it.id);
      setSel([]);
    } else if (pick === 'recite') open('document', { id: it.id, cover: true });
    else openItem(it);
  };

  const fileMenu = (targets: Item[] = selItems): MenuItem[] => {
    const one = targets.length === 1 ? targets[0] : null;
    return [
    { label: 'New Folder', keys: 'Ctrl+Shift+N', icon: 'folder', onClick: () => newFolder(folder) },
    { label: 'Import files…', icon: 'import', onClick: () => open('import', { folderId: folder }) },
    { label: 'Editor…', icon: 'pack', onClick: () => open('quickadd') },
    { sep: true },
    { label: 'Open', keys: 'Enter', disabled: !one, onClick: () => one && openIt(one) },
    ...(one && one.kind !== 'folder'
      ? ([
          { label: 'Learn', icon: 'learn', onClick: () => open('learn', { packId: one.id }) },
          { label: 'Blurt', icon: 'blurt', onClick: () => open('blurt', { packId: one.id }) },
          { label: 'Cover', icon: 'recite', onClick: () => open('document', { id: one.id, cover: true }) },
          { label: 'Edit cards', icon: 'flashcards', onClick: () => open('quickadd', { id: one.id, view: 'cards' }) },
          { label: 'Edit in Editor', icon: 'studio', onClick: () => open('quickadd', { id: one.id }), testId: 'menu-studio' },
        ] as MenuItem[])
      : []),
    { sep: true },
    { label: 'Rename', keys: 'F2', disabled: !one, onClick: () => one && setRenaming(one.id) },
    { label: 'Move to…', disabled: !targets.length, onClick: () => moveItems(targets) },
    { label: 'Delete', keys: 'Del', disabled: !targets.length, onClick: () => deleteItems(targets).then((ok) => ok && setSel([])), testId: 'menu-delete' },
    { sep: true },
    { label: 'Merge into…', disabled: !one || one.kind === 'folder' || one.kind === 'document', onClick: () => one && mergeItem(one) },
    { label: 'Export', disabled: !one || one.kind === 'folder', onClick: () => one && exportItem(one) },
    { label: 'Reset progress…', disabled: !one || one.kind === 'folder', onClick: () => one && resetItem(one) },
    { label: one?.pinned ? 'Unpin from desktop' : 'Pin to desktop', disabled: !one, onClick: () => one && repo.updateItem(one.id, { pinned: !one.pinned }) },
    { sep: true },
    { label: 'Properties', keys: 'Alt+Enter', disabled: !one, onClick: () => one && openProperties(one), testId: 'menu-properties' },
    ];
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (renaming || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'F2' && one) {
      e.preventDefault();
      setRenaming(one.id);
    } else if (e.key === 'Delete' && selItems.length) {
      e.preventDefault();
      deleteItems(selItems).then((ok) => ok && setSel([]));
    } else if (e.key === 'Enter' && e.altKey && one) {
      e.preventDefault();
      openProperties(one);
    } else if (e.key === 'Enter' && one) {
      e.preventDefault();
      openIt(one);
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'N' || e.key === 'n')) {
      e.preventDefault();
      newFolder(folder);
    } else if (e.key === 'Backspace' && folderItem) {
      setFolder(folderItem.parentId);
    } else if (e.ctrlKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      setSel(rows.map((r) => r.it.id));
    }
  };

  const listFocused = useRef(false);
  const click = (e: React.MouseEvent, id: string) => {
    // keys (F2, Enter, Delete) go to the list right after a click
    (e.currentTarget as HTMLElement).closest<HTMLElement>('.listview')?.focus({ preventScroll: true });
    if (e.ctrlKey || e.metaKey) setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    else if (e.shiftKey && anchor.current) {
      const ids = rows.map((r) => r.it.id);
      const [a, b] = [ids.indexOf(anchor.current), ids.indexOf(id)].sort((x, y) => x - y);
      setSel(ids.slice(a, b + 1));
    } else setSel([id]);
    if (!e.shiftKey) anchor.current = id;
  };

  const crumbs: Item[] = [];
  for (let cur = folderItem; cur; cur = items.find((i) => i.id === cur!.parentId)) crumbs.unshift(cur);

  return (
    <>
      <div className="menubar" role="menubar">
        <button role="menuitem" onClick={(e) => menuFromElement(e.currentTarget, fileMenu(), 'File')}>
          File
        </button>
        <button
          role="menuitem"
          onClick={(e) =>
            menuFromElement(
              e.currentTarget,
              [
                { label: `${view === 'icons' ? '• ' : ''}Icons`, onClick: () => setView('icons') },
                { label: `${view === 'details' ? '• ' : ''}Details`, onClick: () => setView('details') },
                { sep: true },
                { label: `${settings.focus?.library ? '✓ ' : ''}Focus mode (Ctrl+.)`, onClick: () => repo.setSetting('focus', { ...(settings.focus ?? {}), library: !settings.focus?.library }) },
              ],
              'View',
            )
          }
        >
          View
        </button>
        <button role="menuitem" onClick={() => open('help')}>
          Help
        </button>
      </div>
      <div className="toolbar" role="toolbar" aria-label="Library toolbar">
        <button className="btn btn--small" disabled={!folderItem} onClick={() => folderItem && setFolder(folderItem.parentId)} aria-label="Up one level">
          ↑ Up
        </button>
        <button className="btn btn--small btn--default" onClick={() => open('quickadd')} data-testid="lib-make">
          <Icon name="studio" /> Make a reviewer
        </button>
        <button className="btn btn--small" onClick={() => newFolder(folder)} data-testid="new-folder">
          <Icon name="folder" /> New Folder
        </button>
        <button className="btn btn--small" onClick={() => open('import', { folderId: folder })}>
          <Icon name="import" /> Import
        </button>
        <button className="btn btn--small" disabled={!selItems.length} onClick={() => deleteItems(selItems).then((ok) => ok && setSel([]))} aria-label="Delete">
          Delete
        </button>
        <span className="grow" />
        <button className="btn btn--small" aria-pressed={view === 'icons'} onClick={() => setView('icons')}>
          Icons
        </button>
        <button className="btn btn--small" aria-pressed={view === 'details'} onClick={() => setView('details')}>
          Details
        </button>
      </div>
      {phone && (
        <div className="row" style={{ padding: '0 2px 4px' }} aria-label="Location">
          <button className="btn btn--small" onClick={() => setFolder(null)}>
            Library
          </button>
          {crumbs.map((c) => (
            <span key={c.id} className="row">
              ›
              <button className="btn btn--small" onClick={() => setFolder(c.id)}>
                {c.name}
              </button>
            </span>
          ))}
        </div>
      )}
      {pick === 'recite' && <div style={{ padding: '2px 4px 4px' }}>Double-click a pack or document to open it with the answers covered.</div>}
      <div className="winbody" style={{ flexDirection: 'row', gap: 4 }}>
        {!phone && <Tree items={items} folder={folder} onPick={(f) => { setFolder(f); setSel([]); }} binCount={data?.binCount ?? 0} />}
        <div
          className="listview grow"
          tabIndex={0}
          ref={(el) => {
            // the list has the keyboard as soon as the window opens
            if (el && !listFocused.current) {
              listFocused.current = true;
              el.focus({ preventScroll: true });
            }
          }}
          onKeyDown={onKey}
          data-folder-id={folder ?? undefined}
          onClick={(e) => e.target === e.currentTarget && setSel([])}
          onContextMenu={(e) => {
            if (e.target !== e.currentTarget) return;
            e.preventDefault();
            openMenu(e.clientX, e.clientY, [
              { label: 'New Folder', icon: 'folder', onClick: () => newFolder(folder) },
              { label: 'Import files…', icon: 'import', onClick: () => open('import', { folderId: folder }) },
            ]);
          }}
          aria-label="Library contents"
          role="listbox"
          aria-multiselectable="true"
        >
          {!rows.length && data && (
            <p style={{ padding: 12 }}>
              {folder ? 'This folder is empty.' : 'Your Library is empty. Import a .reviewpack.json, .docx or Quizlet .tsv to start.'}{' '}
              <button className="btn btn--small" onClick={() => open('import', { folderId: folder })}>
                Import files…
              </button>
            </p>
          )}
          {view === 'details' && rows.length > 0 && (
            <table className="details">
              <thead>
                <tr>
                  {[
                    ['name', 'Name'],
                    ['type', 'Type'],
                    ['subject', 'Subject'],
                    ['cards', 'Cards'],
                    ['mastery', 'Mastery'],
                    ['exam', 'Exam'],
                    ['modified', 'Modified'],
                  ].map(([k, l]) => (
                    <th key={k} onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}>
                      {l}
                      {sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <ItemRow
                    key={r.it.id}
                    r={r}
                    selected={sel.includes(r.it.id)}
                    renaming={renaming === r.it.id}
                    onClick={(e) => click(e, r.it.id)}
                    onOpen={() => openIt(r.it)}
                    onRenamed={() => setRenaming(null)}
                    onMenu={(x, y) => {
                      if (!sel.includes(r.it.id)) setSel([r.it.id]);
                      openMenu(x, y, fileMenu(sel.includes(r.it.id) ? selItems : [r.it]).slice(4), r.it.name);
                    }}
                    onDropInto={(ids) => ids.forEach((id) => id !== r.it.id && repo.moveItem(id, r.it.id))}
                    dragIds={sel.includes(r.it.id) ? sel : [r.it.id]}
                    phone={phone}
                  />
                ))}
              </tbody>
            </table>
          )}
          {view === 'icons' && rows.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: 6 }}>
              {rows.map((r) => (
                <IconTile
                  key={r.it.id}
                  r={r}
                  selected={sel.includes(r.it.id)}
                  renaming={renaming === r.it.id}
                  onClick={(e) => click(e, r.it.id)}
                  onOpen={() => openIt(r.it)}
                  onRenamed={() => setRenaming(null)}
                  onMenu={(x, y) => {
                    if (!sel.includes(r.it.id)) setSel([r.it.id]);
                    openMenu(x, y, fileMenu(sel.includes(r.it.id) ? selItems : [r.it]).slice(4), r.it.name);
                  }}
                  phone={phone}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="statusbar">
        <span>
          {rows.length} item{rows.length === 1 ? '' : 's'}
        </span>
        <span>{sel.length ? `${sel.length} selected` : folderItem ? folderItem.name : 'Library'}</span>
      </div>
    </>
  );
}

function RenameInput({ it, done }: { it: Item; done: () => void }): ReactElement {
  const [v, setV] = useState(it.name);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = async () => {
    if (v.trim() && v.trim() !== it.name) await repo.renameItem(it.id, v);
    done();
  };
  return (
    <input
      ref={ref}
      className="field"
      value={v}
      aria-label="New name"
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') done();
      }}
      onBlur={commit}
      onClick={(e) => e.stopPropagation()}
      style={{ width: '100%' }}
    />
  );
}

function ItemRow({
  r,
  selected,
  renaming,
  onClick,
  onOpen,
  onRenamed,
  onMenu,
  onDropInto,
  dragIds,
  phone,
}: {
  r: Row;
  selected: boolean;
  renaming: boolean;
  onClick: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onRenamed: () => void;
  onMenu: (x: number, y: number) => void;
  onDropInto: (ids: string[]) => void;
  dragIds: string[];
  phone: boolean;
}): ReactElement {
  const lp = useLongPress(onMenu);
  const [over, setOver] = useState(false);
  const it = r.it;
  const isFolder = it.kind === 'folder';
  return (
    <tr
      className={`${selected ? 'is-sel' : ''}`}
      role="option"
      aria-selected={selected}
      data-testid={`item-${it.name}`}
      onClick={(e) => (phone && !renaming ? onOpen() : onClick(e))}
      onDoubleClick={() => !phone && onOpen()}
      draggable={!phone && !renaming}
      onDragStart={(e) => e.dataTransfer.setData('application/x-studyhub-items', JSON.stringify(dragIds))}
      onDragOver={(e) => {
        if (isFolder && e.dataTransfer.types.includes('application/x-studyhub-items')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer.getData('application/x-studyhub-items');
        if (isFolder && raw) {
          e.preventDefault();
          e.stopPropagation();
          onDropInto(JSON.parse(raw));
        }
      }}
      style={over ? { outline: '1px dotted var(--text)' } : undefined}
      {...lp}
    >
      <td style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <Icon name={KIND_ICON[it.kind]} />
        {renaming ? <RenameInput it={it} done={onRenamed} /> : <span>{it.name}</span>}
        {it.color && <span aria-hidden style={{ width: 8, height: 8, background: it.color, display: 'inline-block' }} />}
      </td>
      <td>{TYPE[it.kind]}</td>
      <td>{it.subject ?? ''}</td>
      <td>{isFolder ? '' : r.cards}</td>
      <td>{isFolder ? '' : `${r.mastery}%`}</td>
      <td>{it.examDate ?? ''}</td>
      <td>{new Date(it.updatedAt).toLocaleDateString()}</td>
    </tr>
  );
}

function IconTile({
  r,
  selected,
  renaming,
  onClick,
  onOpen,
  onRenamed,
  onMenu,
  phone,
}: {
  r: Row;
  selected: boolean;
  renaming: boolean;
  onClick: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onRenamed: () => void;
  onMenu: (x: number, y: number) => void;
  phone: boolean;
}): ReactElement {
  const lp = useLongPress(onMenu);
  return (
    <div
      role="option"
      aria-selected={selected}
      className={selected ? 'is-sel' : ''}
      data-testid={`item-${r.it.name}`}
      style={{ width: 96, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: 4, cursor: 'default', textAlign: 'center' }}
      onClick={(e) => (phone && !renaming ? onOpen() : onClick(e))}
      onDoubleClick={() => !phone && onOpen()}
      {...lp}
    >
      <Icon name={KIND_ICON[r.it.kind]} size={32} />
      {renaming ? <RenameInput it={r.it} done={onRenamed} /> : <span className="sel-target" style={{ padding: '0 2px', overflowWrap: 'anywhere' }}>{r.it.name}</span>}
    </div>
  );
}

function Tree({ items, folder, onPick, binCount }: { items: Item[]; folder: string | null; onPick: (f: string | null) => void; binCount: number }): ReactElement {
  const tree = folderTree(items);
  return (
    <div className="listview" role="tree" aria-label="Folders" style={{ width: 190, flex: 'none', padding: 2 }}>
      {tree.map((f) => (
        <div
          key={f.id ?? 'root'}
          role="treeitem"
          aria-selected={folder === f.id}
          tabIndex={0}
          className={`sel-row${folder === f.id ? ' is-sel' : ''}`}
          style={{ paddingLeft: 4 + f.depth * 14, display: 'flex', gap: 4, alignItems: 'center', minHeight: 22, cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          onClick={() => onPick(f.id)}
          onKeyDown={(e) => e.key === 'Enter' && onPick(f.id)}
          data-folder-id={f.id ?? undefined}
          onDragOver={(e) => e.dataTransfer.types.includes('application/x-studyhub-items') && e.preventDefault()}
          onDrop={(e) => {
            const raw = e.dataTransfer.getData('application/x-studyhub-items');
            if (raw) {
              e.preventDefault();
              (JSON.parse(raw) as string[]).forEach((id) => repo.moveItem(id, f.id));
            }
          }}
        >
          <Icon name={f.id ? (folder === f.id ? 'folderOpen' : 'folder') : 'library'} />
          {f.name}
        </div>
      ))}
      <div
        role="treeitem"
        aria-selected="false"
        tabIndex={0}
        className="sel-row"
        style={{ display: 'flex', gap: 4, alignItems: 'center', minHeight: 22, paddingLeft: 4, cursor: 'pointer', marginTop: 4 }}
        onClick={() => open('bin')}
        onKeyDown={(e) => e.key === 'Enter' && open('bin')}
      >
        <Icon name={binCount ? 'binFull' : 'binEmpty'} />
        Recycle Bin
      </div>
    </div>
  );
}
