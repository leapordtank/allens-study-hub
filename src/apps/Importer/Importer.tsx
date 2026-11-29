import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { mergeBackup, summaryText, type BackupFile } from '../../db/backup';
import { detectBytes } from '../../import/detect';
import { validateReviewPack } from '../../import/reviewpack';
import { importDocx } from '../../import/docx';
import { parseCsv, parseTsv, toCards, type RawCard } from '../../import/tsv';
import { autoAssign } from '../../import/autoAssign';
import type { Card, Item, PackRecord, ReviewPack } from '../../types';
import { slugify } from '../../core/ids';
import { isIOS, takePendingFiles } from '../shared/pending';
import { useLive } from '../shared/hooks';
import { Icon } from '../../os/icons';
import { toast } from '../../os/Dialog';
import { FolderSelect } from '../shared/FolderPicker';
import { Select } from '../shared/Bits';

type Preview =
  | { kind: 'pack'; fileName: string; pack: ReviewPack; warnings: string[]; exists: boolean; source: 'reviewpack' | 'docx'; file?: File }
  | { kind: 'cards'; fileName: string; raw: RawCard[]; file: File }
  | { kind: 'backup'; fileName: string; backup: BackupFile }
  | { kind: 'error'; fileName: string; message: string };

async function readFile(f: File): Promise<Preview> {
  try {
    const buf = await f.arrayBuffer();
    const d = detectBytes(buf);
    switch (d.kind) {
      case 'reviewpack': {
        const r = validateReviewPack(d.json);
        if (!r.ok) return { kind: 'error', fileName: f.name, message: r.error };
        const m = await repo.findPackMatch(r.pack);
        return { kind: 'pack', fileName: f.name, pack: m ? { ...r.pack, id: m } : r.pack, warnings: r.warnings, exists: !!m, source: 'reviewpack' };
      }
      case 'docx': {
        const { pack, warnings } = await importDocx(buf, f.name);
        const m = await repo.findPackMatch(pack);
        return { kind: 'pack', fileName: f.name, pack: m ? { ...pack, id: m } : pack, warnings, exists: !!m, source: 'docx', file: f };
      }
      case 'tsv':
      case 'csv': {
        const raw = d.kind === 'tsv' ? parseTsv(d.text) : parseCsv(d.text);
        if (!raw.length) return { kind: 'error', fileName: f.name, message: 'No flashcards found in this file.' };
        return { kind: 'cards', fileName: f.name, raw, file: f };
      }
      case 'backup':
        return { kind: 'backup', fileName: f.name, backup: d.json as BackupFile };
      default:
        return { kind: 'error', fileName: f.name, message: d.reason };
    }
  } catch (e) {
    return { kind: 'error', fileName: f.name, message: `Couldn't read this file. ${(e as Error).message ?? ''}`.trim() };
  }
}

/** Files shared from another app (Android share sheet) are parked by the service worker in a cache. */
async function takeSharedFiles(): Promise<File[]> {
  try {
    const cache = await caches.open('share-target');
    const keys = await cache.keys();
    const files: File[] = [];
    for (const k of keys) {
      const res = await cache.match(k);
      if (!res) continue;
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-filename') ?? 'shared-file');
      files.push(new File([blob], name, { type: blob.type }));
      await cache.delete(k);
    }
    return files;
  } catch {
    return [];
  }
}

function Footer({ children }: { children: React.ReactNode }): ReactElement {
  return <div className="row row--end" style={{ marginTop: 10 }}>{children}</div>;
}

function PackPreview({ p, items, folder, setFolder, onDone }: { p: Extract<Preview, { kind: 'pack' }>; items: Item[]; folder: string | null; setFolder: (f: string | null) => void; onDone: (id?: string) => void }): ReactElement {
  const [busy, setBusy] = useState(false);
  const imgs = Object.keys(p.pack.images).length;
  const save = async (mode: 'new' | 'update' | 'copy') => {
    setBusy(true);
    const r = await repo.savePack(p.pack, mode, {
      parentId: folder,
      kind: p.source === 'docx' ? 'document' : 'pack',
      file: p.file ? { name: p.file.name, mime: p.file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', blob: p.file } : undefined,
    });
    await repo.requestPersist();
    toast(mode === 'update' ? `Updated. Kept progress on ${r.kept} card${r.kept === 1 ? '' : 's'}, ${r.added} new.` : `'${p.pack.title}' saved to your Library.`);
    onDone(r.id);
  };
  return (
    <fieldset className="group">
      <legend>{p.source === 'docx' ? 'Word document' : 'Review pack'}: {p.fileName}</legend>
      <div className="page" style={{ padding: 10, marginBottom: 8 }}>
        <strong>{p.pack.title}</strong>
        <div className="muted">
          {p.pack.lessons.length} lesson{p.pack.lessons.length === 1 ? '' : 's'} · {p.pack.cards.length} card{p.pack.cards.length === 1 ? '' : 's'} · {imgs} image{imgs === 1 ? '' : 's'}
        </div>
        <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
          {p.pack.lessons.map((l) => (
            <li key={l.id}>
              {l.title} <span className="muted">({p.pack.cards.filter((c) => c.lesson === l.id).length} cards)</span>
            </li>
          ))}
        </ul>
      </div>
      {p.warnings.map((w, i) => (
        <p key={i} className="row" style={{ margin: '4px 0' }}>
          <Icon name="warning" /> {w}
        </p>
      ))}
      {!p.exists && (
        <div className="row">
          <label>Save to folder:</label>
          <FolderSelect items={items} value={folder} onChange={setFolder} />
        </div>
      )}
      {p.exists ? (
        <>
          <p>You already have this pack.</p>
          <Footer>
            <button className="btn btn--default" disabled={busy} onClick={() => save('update')}>
              Update existing pack (keep progress)
            </button>
            <button className="btn" disabled={busy} onClick={() => save('copy')}>
              Import as a copy
            </button>
            <button className="btn" onClick={() => onDone()}>
              Cancel
            </button>
          </Footer>
        </>
      ) : (
        <Footer>
          <button className="btn btn--default" disabled={busy} onClick={() => save('new')}>
            Save
          </button>
          <button className="btn" onClick={() => onDone()}>
            Cancel
          </button>
        </Footer>
      )}
    </fieldset>
  );
}

function CardsPreview({ p, items, folder, setFolder, onDone }: { p: Extract<Preview, { kind: 'cards' }>; items: Item[]; folder: string | null; setFolder: (f: string | null) => void; onDone: (id?: string) => void }): ReactElement {
  const packs = useLive(async () => repo.allPacks(), []);
  const [target, setTarget] = useState<string>('');
  const [assign, setAssign] = useState<string[]>([]);
  const pack: PackRecord | undefined = packs?.find((x) => x.id === target);
  useEffect(() => {
    // a re-imported set goes back into the set of the same name; anything else starts a new set (never "add 0 cards")
    if (packs && target === '') {
      const nm = p.fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().toLowerCase();
      setTarget(packs.find((x) => x.title.trim().toLowerCase() === nm)?.id ?? 'new');
    }
  }, [packs, target]);
  useEffect(() => {
    if (pack) setAssign(autoAssign(p.raw, pack.data.lessons));
  }, [pack, p.raw]);
  const save = async () => {
    if (target === 'new' || !pack) {
      const title = p.fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ') || 'Flashcards';
      const cards = toCards(p.raw, () => 'L1');
      const np: ReviewPack = {
        format: 'reviewpack',
        version: 1,
        id: slugify(title),
        title,
        subject: '',
        created: new Date().toISOString(),
        lessons: [{ id: 'L1', title: 'Flashcards', keyTerms: [], blocks: [{ type: 'defs', items: cards.map((c) => ({ term: c.term, def: [{ type: 'p', text: c.prompt }] })) }] }],
        cards,
        images: {},
      };
      const r = await repo.savePack(np, 'new', { parentId: folder, kind: 'flashcards', file: { name: p.file.name, mime: 'text/tab-separated-values', blob: p.file } });
      await repo.requestPersist();
      toast(`New flashcard set with ${cards.length} cards.`);
      return onDone(r.id);
    }
    const cards = toCards(p.raw, (i) => assign[i] ?? pack.data.lessons[0].id);
    const row = await repo.getPackRow(pack.id);
    if (!row) return onDone();
    const have = new Set(row.data.cards.map((c) => c.id));
    const add: Card[] = cards.filter((c) => !have.has(c.id));
    await repo.putPackData(pack.id, { ...row.data, cards: [...row.data.cards, ...add] });
    toast(`Added ${add.length} card${add.length === 1 ? '' : 's'} to ${pack.title}${cards.length - add.length ? ` (${cards.length - add.length} already there)` : ''}.`);
    onDone(pack.id);
  };
  return (
    <fieldset className="group">
      <legend>Flashcards: {p.fileName} ({p.raw.length} cards)</legend>
      <div className="row" style={{ marginBottom: 6 }}>
        <label>Where should they go?</label>
        <Select value={target} onChange={setTarget} label="Target pack" testId="target-pack">
          {packs?.map((x) => (
            <option key={x.id} value={x.id}>
              Add to existing pack: {x.title}
            </option>
          ))}
          <option value="new">New flashcard-only pack</option>
        </Select>
      </div>
      {target === 'new' && (
        <div className="row" style={{ marginBottom: 6 }}>
          <label>Save to folder:</label>
          <FolderSelect items={items} value={folder} onChange={setFolder} />
        </div>
      )}
      {pack && (
        <div className="page" style={{ maxHeight: 300, overflow: 'auto', padding: 8 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            Each card was put in the lesson that mentions it most. Change any that look wrong.
          </p>
          {p.raw.map((c, i) => (
            <div key={i} style={{ padding: '4px 0', borderTop: '1px solid var(--rule)' }}>
              <div>
                <strong>{c.term}</strong> <span className="muted">— {c.prompt}</span>
              </div>
              <Select value={assign[i] ?? ''} onChange={(v) => setAssign((a) => a.map((x, j) => (j === i ? v : x)))} label={`Lesson for ${c.term}`}>
                {pack.data.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      )}
      <Footer>
        <button className="btn btn--default" onClick={save}>
          Save cards
        </button>
        <button className="btn" onClick={() => onDone()}>
          Cancel
        </button>
      </Footer>
    </fieldset>
  );
}

function BackupPreview({ p, onDone }: { p: Extract<Preview, { kind: 'backup' }>; onDone: () => void }): ReactElement {
  const [msg, setMsg] = useState<string | null>(null);
  const b = p.backup as BackupFile & { packs?: unknown[] };
  return (
    <fieldset className="group">
      <legend>Backup: {p.fileName}</legend>
      <p style={{ marginTop: 0 }}>
        {b.progressOnly ? 'Progress file' : 'Full backup'} from {new Date(b.exportedAt).toLocaleString()} · {b.cardStates?.length ?? 0} card records · {b.logs?.length ?? 0} study logs
      </p>
      {msg ? (
        <>
          <p role="status">{msg}</p>
          <Footer>
            <button className="btn btn--default" onClick={onDone}>
              OK
            </button>
          </Footer>
        </>
      ) : (
        <>
          <p>Merging keeps whichever copy is newer, so nothing you did on this device is lost.</p>
          <Footer>
            <button
              className="btn btn--default"
              onClick={async () => {
                try {
                  setMsg(summaryText(await mergeBackup(b)));
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
            >
              Merge into this device
            </button>
            <button className="btn" onClick={onDone}>
              Cancel
            </button>
          </Footer>
        </>
      )}
    </fieldset>
  );
}

export function Importer(): ReactElement {
  const win = useWin();
  const [queue, setQueue] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<string | null>((win.props.folderId as string) ?? null);
  const items = useLive(repo.liveItems, []) ?? [];
  const input = useRef<HTMLInputElement>(null);
  const handle = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    const out: Preview[] = [];
    for (const f of files) out.push(await readFile(f));
    setQueue((q) => [...q, ...out]);
    setBusy(false);
  };
  useEffect(() => {
    handle(takePendingFiles());
    if (win.props.shared) takeSharedFiles().then(handle);
  }, [win.props.pending, win.props.shared]);
  useEffect(() => {
    if (win.props.folderId !== undefined) setFolder((win.props.folderId as string) ?? null);
  }, [win.props.folderId]);
  const next = (id?: string) => {
    setQueue((q) => q.slice(1));
    if (id && queue.length <= 1) {
      const it = items.find((x) => x.id === id);
      open('library', { folderId: it?.parentId ?? folder });
    }
  };
  const cur = queue[0];
  return (
    <div className="winbody winbody--pad">
      {cur?.kind === 'pack' && <PackPreview key={cur.fileName + queue.length} p={cur} items={items} folder={folder} setFolder={setFolder} onDone={next} />}
      {cur?.kind === 'cards' && <CardsPreview key={cur.fileName + queue.length} p={cur} items={items} folder={folder} setFolder={setFolder} onDone={next} />}
      {cur?.kind === 'backup' && <BackupPreview key={cur.fileName + queue.length} p={cur} onDone={() => next()} />}
      {cur?.kind === 'error' && (
        <fieldset className="group">
          <legend>Can&apos;t import {cur.fileName}</legend>
          <p className="row">
            <Icon name="warning" size={32} /> {cur.message}
          </p>
          <Footer>
            <button className="btn btn--default" onClick={() => next()}>
              OK
            </button>
          </Footer>
        </fieldset>
      )}
      {!cur && (
        <div className="stack">
          <div className="row">
            <Icon name="import" size={32} />
            <p className="grow" style={{ margin: 0 }}>
              Choose a <strong>.reviewpack.json</strong>, a <strong>.docx</strong> reviewer, a Quizlet <strong>.tsv</strong>, or a Study Hub backup file.
            </p>
          </div>
          <div className="row">
            <label>Save to folder:</label>
            <FolderSelect items={items} value={folder} onChange={setFolder} />
          </div>
          <div className="row">
            <button className="btn btn--default" onClick={() => input.current?.click()} disabled={busy}>
              {busy ? 'Reading…' : 'Choose files…'}
            </button>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            data-testid="file-input"
            // iOS greys out .json files when `accept` is strict, so leave it off there and detect by content
            {...(isIOS() ? {} : { accept: '.json,.reviewpack,.docx,.tsv,.txt,.csv' })}
            onChange={(e) => {
              handle(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <p className="muted">On a phone: download the file from the chat to your Files app first, then choose it here. On a laptop you can also drag files onto the desktop or the Library.</p>
        </div>
      )}
    </div>
  );
}
