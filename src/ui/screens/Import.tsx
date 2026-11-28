import { useEffect, useRef, useState, type ReactElement } from 'react';
import { go, href } from '../../router';
import * as repo from '../../db/repo';
import { mergeBackup, summaryText, type BackupFile } from '../../db/backup';
import { detectBytes } from '../../import/detect';
import { validateReviewPack } from '../../import/reviewpack';
import { importDocx } from '../../import/docx';
import { parseCsv, parseTsv, toCards, type RawCard } from '../../import/tsv';
import { autoAssign } from '../../import/autoAssign';
import type { Card, PackRecord, ReviewPack } from '../../types';
import { slugify } from '../../core/ids';
import { isIOS, takePendingFiles } from '../data';
import { useLive } from '../hooks';
import { FolderIcon } from '../components/Icons';
import { PageHead } from '../components/Bits';
import { Window, toast } from '../components/Toast';

type Preview =
  | { kind: 'pack'; fileName: string; pack: ReviewPack; warnings: string[]; exists: boolean; source: 'reviewpack' | 'docx' }
  | { kind: 'cards'; fileName: string; raw: RawCard[] }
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
        return { kind: 'pack', fileName: f.name, pack: r.pack, warnings: r.warnings, exists: await repo.packExists(r.pack.id), source: 'reviewpack' };
      }
      case 'docx': {
        const { pack, warnings } = await importDocx(buf, f.name);
        return { kind: 'pack', fileName: f.name, pack, warnings, exists: await repo.packExists(pack.id), source: 'docx' };
      }
      case 'tsv':
      case 'csv': {
        const raw = d.kind === 'tsv' ? parseTsv(d.text) : parseCsv(d.text);
        if (!raw.length) return { kind: 'error', fileName: f.name, message: 'No flashcards found in this file.' };
        return { kind: 'cards', fileName: f.name, raw };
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

async function afterFirstImport(): Promise<void> {
  await repo.requestPersist();
}

function PackPreview({ p, onDone }: { p: Extract<Preview, { kind: 'pack' }>; onDone: (id?: string) => void }): ReactElement {
  const [busy, setBusy] = useState(false);
  const imgs = Object.keys(p.pack.images).length;
  const save = async (mode: 'new' | 'update' | 'copy') => {
    setBusy(true);
    const r = await repo.savePack(p.pack, mode);
    await afterFirstImport();
    toast(mode === 'update' ? `Updated. Kept progress on ${r.kept} card${r.kept === 1 ? '' : 's'}, ${r.added} new.` : 'Pack saved.');
    onDone(r.id);
  };
  return (
    <Window title={`Import ${p.source === 'docx' ? 'Word reviewer' : 'review pack'}`} onClose={() => onDone()}>
      <p className="label" style={{ marginTop: 0 }}>
        {p.fileName}
      </p>
      <div className="reading" style={{ marginBottom: 12 }}>
        <strong>{p.pack.title}</strong>
        <div className="muted">
          {p.pack.lessons.length} lesson{p.pack.lessons.length === 1 ? '' : 's'} · {p.pack.cards.length} card{p.pack.cards.length === 1 ? '' : 's'} · {imgs} image
          {imgs === 1 ? '' : 's'}
        </div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
          {p.pack.lessons.map((l) => (
            <li key={l.id}>
              {l.title} <span className="muted">({p.pack.cards.filter((c) => c.lesson === l.id).length} cards)</span>
            </li>
          ))}
        </ul>
      </div>
      {p.warnings.map((w, i) => (
        <p key={i} className="muted">
          ⚠ {w}
        </p>
      ))}
      {p.exists ? (
        <>
          <p>You already have this pack.</p>
          <div className="row">
            <button className="btn btn--primary" disabled={busy} onClick={() => save('update')}>
              Update existing pack (keep progress)
            </button>
            <button className="btn" disabled={busy} onClick={() => save('copy')}>
              Import as a copy
            </button>
          </div>
        </>
      ) : (
        <div className="row row--end">
          <button className="btn" onClick={() => onDone()}>
            Cancel
          </button>
          <button className="btn btn--primary" disabled={busy} onClick={() => save('new')}>
            Save pack
          </button>
        </div>
      )}
    </Window>
  );
}

function CardsPreview({ p, onDone }: { p: Extract<Preview, { kind: 'cards' }>; onDone: (id?: string) => void }): ReactElement {
  const packs = useLive(repo.allPacks, []);
  const [target, setTarget] = useState<string>('');
  const [assign, setAssign] = useState<string[]>([]);
  const pack: PackRecord | undefined = packs?.find((x) => x.id === target);
  useEffect(() => {
    if (packs && target === '') setTarget(packs[0]?.id ?? 'new');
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
      const exists = await repo.packExists(np.id);
      const r = await repo.savePack(np, exists ? 'copy' : 'new');
      await afterFirstImport();
      toast(`New pack with ${cards.length} cards.`);
      return onDone(r.id);
    }
    const cards = toCards(p.raw, (i) => assign[i] ?? pack.data.lessons[0].id);
    const have = new Set(pack.data.cards.map((c) => c.id));
    const add: Card[] = cards.filter((c) => !have.has(c.id));
    await repo.savePack({ ...pack.data, cards: [...pack.data.cards, ...add] }, 'update');
    toast(`Added ${add.length} card${add.length === 1 ? '' : 's'}${cards.length - add.length ? ` (${cards.length - add.length} already there)` : ''}.`);
    onDone(pack.id);
  };
  return (
    <Window title="Import flashcards" onClose={() => onDone()}>
      <p className="label" style={{ marginTop: 0 }}>
        {p.fileName} · {p.raw.length} cards
      </p>
      <label className="field">
        <span className="label">Where should they go?</span>
        <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target pack">
          {packs?.map((x) => (
            <option key={x.id} value={x.id}>
              Add to existing pack: {x.title}
            </option>
          ))}
          <option value="new">New flashcard-only pack</option>
        </select>
      </label>
      {pack && (
        <div className="reading" style={{ maxHeight: 360, overflow: 'auto', marginBottom: 12 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            Each card was put in the lesson that mentions it most. Change any that look wrong.
          </p>
          {p.raw.map((c, i) => (
            <div key={i} style={{ padding: '6px 0', borderTop: '1px solid var(--rule)' }}>
              <div>
                <strong>{c.term}</strong> <span className="muted">— {c.prompt}</span>
              </div>
              <select
                className="select"
                aria-label={`Lesson for ${c.term}`}
                value={assign[i] ?? ''}
                onChange={(e) => setAssign((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
                style={{ minHeight: 40, marginTop: 4 }}
              >
                {pack.data.lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="row row--end">
        <button className="btn" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn btn--primary" onClick={save}>
          Save cards
        </button>
      </div>
    </Window>
  );
}

function BackupPreview({ p, onDone }: { p: Extract<Preview, { kind: 'backup' }>; onDone: () => void }): ReactElement {
  const [msg, setMsg] = useState<string | null>(null);
  const b = p.backup;
  const run = async () => {
    try {
      const s = await mergeBackup(b);
      setMsg(summaryText(s));
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <Window title="Restore / sync backup" onClose={onDone}>
      <p className="label" style={{ marginTop: 0 }}>
        {p.fileName}
      </p>
      <div className="reading" style={{ marginBottom: 12 }}>
        {b.progressOnly ? 'Progress file' : 'Full backup'} from {new Date(b.exportedAt).toLocaleString()}
        <div className="muted">
          {b.packs?.length ?? 0} pack(s) · {b.cardStates?.length ?? 0} card records · {b.logs?.length ?? 0} study logs
        </div>
      </div>
      {msg ? (
        <>
          <p role="status">{msg}</p>
          <div className="row row--end">
            <button className="btn btn--primary" onClick={onDone}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p>Merging keeps whichever copy is newer for each card, so nothing you did on this device is lost.</p>
          <div className="row row--end">
            <button className="btn" onClick={onDone}>
              Cancel
            </button>
            <button className="btn btn--primary" onClick={run}>
              Merge into this device
            </button>
          </div>
        </>
      )}
    </Window>
  );
}

export function ImportScreen(): ReactElement {
  const [queue, setQueue] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string>();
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
    const on = () => handle(takePendingFiles());
    window.addEventListener('sh-pending-files', on);
    return () => window.removeEventListener('sh-pending-files', on);
  }, []);
  const next = (id?: string) => {
    if (id) setLastId(id);
    setQueue((q) => {
      const rest = q.slice(1);
      if (!rest.length && id) setTimeout(() => go(href('pack', id)), 0);
      return rest;
    });
  };
  const cur = queue[0];
  return (
    <>
      <PageHead title="Import" back={href('library')} sub="Review packs, Word reviewers, Quizlet files and backups" />
      {cur?.kind === 'pack' && <PackPreview key={cur.fileName + queue.length} p={cur} onDone={next} />}
      {cur?.kind === 'cards' && <CardsPreview key={cur.fileName + queue.length} p={cur} onDone={next} />}
      {cur?.kind === 'backup' && <BackupPreview key={cur.fileName + queue.length} p={cur} onDone={() => next(lastId)} />}
      {cur?.kind === 'error' && (
        <Window title="Can't import" onClose={() => next()}>
          <p className="label" style={{ marginTop: 0 }}>
            {cur.fileName}
          </p>
          <p>{cur.message}</p>
          <div className="row row--end">
            <button className="btn btn--primary" onClick={() => next()}>
              OK
            </button>
          </div>
        </Window>
      )}
      {!cur && (
        <section className="panel empty">
          <FolderIcon />
          <p>Choose a .reviewpack.json, a .docx reviewer, a Quizlet .tsv, or a Study Hub backup file.</p>
          <button className="btn btn--primary" onClick={() => input.current?.click()} disabled={busy}>
            <FolderIcon /> {busy ? 'Reading…' : 'Choose files'}
          </button>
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
          <p className="muted" style={{ marginBottom: 0 }}>
            On a phone: download the file from the chat to your Files app first, then choose it here.
          </p>
        </section>
      )}
    </>
  );
}
