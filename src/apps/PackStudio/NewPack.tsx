// "New pack…": blank, from pasted text (Word / Google Docs), or from a .docx — then opened in Pack Studio.
import { useRef, useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { customBox, toast } from '../../os/Dialog';
import { open } from '../../os/wm';
import { blankPack, htmlToPack, textToPack } from '../../editor/packTools';
import { importDocx } from '../../import/docx';
import type { ReviewPack } from '../../types';

function Picker({ done }: { done: (v: string) => void }): ReactElement {
  const [mode, setMode] = useState<'blank' | 'paste' | 'docx'>('blank');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ pack: ReviewPack; warnings: string[] } | null>(null);
  const pasteRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const readPaste = () => {
    const el = pasteRef.current;
    if (!el) return null;
    const html = el.innerHTML.trim();
    const name = title.trim() || 'Pasted reviewer';
    if (!el.textContent?.trim()) return null;
    // rich text keeps headings, bold, lists and tables; plain text uses line rules
    return /<(h\d|b|strong|ul|ol|table|p)\b/i.test(html) ? htmlToPack(html, name) : textToPack(el.innerText, name);
  };

  const create = async () => {
    setBusy(true);
    try {
      let id: string;
      if (mode === 'blank') {
        const p = blankPack(title.trim() || 'New pack');
        id = (await repo.savePack(p, 'new', { kind: 'pack' })).id;
      } else if (mode === 'paste') {
        const r = preview ?? readPaste();
        if (!r) {
          setBusy(false);
          return toast('Paste your notes into the box first.');
        }
        id = (await repo.savePack(r.pack, 'new', { kind: 'pack' })).id;
      } else {
        const f = fileRef.current?.files?.[0];
        if (!f) {
          setBusy(false);
          return toast('Choose a .docx file first.');
        }
        const { pack } = await importDocx(await f.arrayBuffer(), f.name);
        id = (await repo.savePack(pack, 'new', { kind: 'document', file: { name: f.name, mime: f.type || 'application/octet-stream', blob: f } })).id;
      }
      await repo.requestPersist();
      done(id);
    } catch (e) {
      setBusy(false);
      toast(`Couldn't make the pack: ${(e as Error).message}`);
    }
  };

  return (
    <div className="stack" style={{ minWidth: 0 }}>
      <div className="formgrid">
        <label htmlFor="np-title">Name:</label>
        <input id="np-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Filipino Quarter 3 Reviewer" data-testid="newpack-title" />
      </div>
      <fieldset className="group">
        <legend>Start from</legend>
        <div className="stack">
          <label className="check">
            <input type="radio" name="np" checked={mode === 'blank'} onChange={() => setMode('blank')} data-testid="newpack-blank" /> Blank pack
          </label>
          <label className="check">
            <input type="radio" name="np" checked={mode === 'paste'} onChange={() => setMode('paste')} data-testid="newpack-paste" /> Pasted text (from Word or Google Docs)
          </label>
          <label className="check">
            <input type="radio" name="np" checked={mode === 'docx'} onChange={() => setMode('docx')} /> A Word file (.docx)
          </label>
        </div>
      </fieldset>
      {mode === 'paste' && (
        <>
          <div
            ref={pasteRef}
            className="page"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label="Paste your notes here"
            data-testid="paste-box"
            style={{ minHeight: 120, maxHeight: 220, overflow: 'auto', padding: 8 }}
            onInput={() => setPreview(null)}
          />
          <div className="row">
            <button className="btn btn--small" onClick={() => setPreview(readPaste())}>
              Preview
            </button>
            {preview && (
              <span data-testid="paste-preview">
                {preview.pack.lessons.length} lesson{preview.pack.lessons.length === 1 ? '' : 's'} · {preview.pack.cards.length} cards ·{' '}
                {preview.pack.lessons.reduce((a, l) => a + l.blocks.length, 0)} blocks
                {preview.warnings.length ? ` · ${preview.warnings[0]}` : ''}
              </span>
            )}
          </div>
        </>
      )}
      {mode === 'docx' && <input ref={fileRef} type="file" accept=".docx" aria-label="Word file" />}
      <div className="row row--end">
        <button className="btn btn--default" disabled={busy} onClick={create} data-testid="newpack-create">
          Create
        </button>
        <button className="btn" onClick={() => done('')}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export async function newPackDialog(): Promise<void> {
  const id = await customBox('New pack', (done) => <Picker done={done} />);
  if (id) open('studio', { id });
}
