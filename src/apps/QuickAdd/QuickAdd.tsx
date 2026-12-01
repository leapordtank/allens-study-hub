// Editor: paste notes → check the list → highlight key words → Study now.
// Rows: lessons, definitions (term optional), notes, list items. No "blocks" anywhere.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { usePhone, useSettings } from '../shared/hooks';
import { menuFromElement, openMenu, type MenuItem } from '../../os/ContextMenu';
import { toast } from '../../os/Dialog';
import { Icon } from '../../os/icons';
import type { ReviewPack, StudyStyle } from '../../types';
import { autoPicks, filterHighlights, highlightSegments, removeInside } from '../../core/highlights';
import { buildPassage, chooseBlanks } from '../../core/defcards';
import { defTextOpts, segmentText } from '../../core/cover';
import { stripMarkup } from '../../core/markup';
import { normalize } from '../../core/normalize';
import { fileToNotes } from '../../import/notesFile';
import { PackStudio } from '../PackStudio/PackStudio';
import { CardEditor } from '../CardEditor/CardEditor';
import { exportPack } from '../shared/exportPack';
import { htmlToRows, markWordsInPlace, rowsToHtml, toggleMarkSelection } from '../../editor/writeDoc';
import { describeReport, listCounts, newPackFromRows, packToRows, parseNotes, rid, rowsToPack, validateRows, type QRow, type RowKind } from '../../editor/quick';

interface Snap {
  rows: QRow[];
  title: string;
  style: StudyStyle;
}

const KIND_LABEL: Record<RowKind, string> = { lesson: 'Lesson', def: 'Definition', p: 'Note', note: 'My note', li: 'List item', h2: 'Heading', keep: 'Kept as it is' };

function Blank({ text }: { text: string }): ReactElement {
  const parts = text.split(/(\[\d+\] ____)/);
  return (
    <>
      {parts.map((p, i) => {
        const m = /^\[(\d+)\] ____$/.exec(p);
        return m ? (
          <span key={i} className="blank">
            <span className="blank-badge">{m[1]}</span>
          </span>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </>
  );
}

export function QuickAdd(): ReactElement {
  const win = useWin();
  const phone = usePhone();
  const settings = useSettings();
  const id = win.props.id as string | undefined;
  const [packId, setPackId] = useState<string | undefined>(id);
  const base = useRef<ReviewPack | null>(null);
  const created = useRef<string>(); // a pack made here: its rows are already on screen, do not reload them
  const [rows, setRows] = useState<QRow[]>([]);
  const [title, setTitle] = useState('');
  const [style, setStyle] = useState<StudyStyle>('defonly');
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [undoDel, setUndoDel] = useState<{ rows: QRow[] } | null>(null);
  const hist = useRef<{ stack: Snap[]; at: number }>({ stack: [], at: -1 });
  const timer = useRef<number>();
  const latest = useRef({ rows, title, style, packId });
  latest.current = { rows, title, style, packId };

  // paste screen
  const [text, setText] = useState('');
  const htmlRef = useRef('');
  const [plainAs, setPlainAs] = useState<'auto' | 'defs' | 'notes'>('auto');
  const parsed = useMemo(() => parseNotes({ text, html: htmlRef.current }, { plainAsDefs: plainAs === 'auto' ? undefined : plainAs === 'defs', title: title || 'Lesson 1' }), [text, plainAs, title]);

  // ---------- load an existing pack ----------
  useEffect(() => {
    if (!id || created.current === id) return;
    (async () => {
      const p = await repo.getPack(id);
      if (!p) return;
      base.current = JSON.parse(JSON.stringify(p.data));
      const r = packToRows(p.data);
      setRows(r);
      latest.current = { ...latest.current, rows: r };
      setPageVer((v) => v + 1);
      setTitle(p.data.title);
      setStyle(p.data.studyStyle ?? (p.data.cards.length && p.data.cards.every((c) => !stripMarkup(c.term).trim()) ? 'defonly' : settings.studyStyle));
      hist.current = { stack: [{ rows: r, title: p.data.title, style: p.data.studyStyle ?? 'termdef' }], at: 0 };
    })();
  }, [id]);
  useEffect(() => {
    win.setTitle(title.trim() ? `Editor - ${title.trim()}` : 'Editor');
  }, [title]);

  const reload = useCallback(async () => {
    const pid = latest.current.packId;
    const p = pid ? await repo.getPack(pid) : undefined;
    if (!p) return;
    base.current = JSON.parse(JSON.stringify(p.data));
    const r = packToRows(p.data);
    setRows(r);
    latest.current = { ...latest.current, rows: r };
    setPageVer((v) => v + 1);
    hist.current = { stack: [{ rows: r, title: p.data.title, style: p.data.studyStyle ?? 'termdef' }], at: 0 };
  }, []);

  // ---------- save ----------
  const save = useCallback(async (): Promise<string | undefined> => {
    flushPage.current();
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const { rows: rs, title: t, style: st, packId: pid } = latest.current;
    if (!rs.length) return pid;
    if (!pid) {
      const pack = newPackFromRows(t || 'My reviewer', rs, st);
      pack.title = t || 'My reviewer';
      const out = await repo.savePack(pack, 'new', { kind: 'pack' });
      base.current = (await repo.getPack(out.id))!.data;
      const stored = packToRows(base.current);
      setRows(stored);
      latest.current = { ...latest.current, rows: stored };
      // redraw only when there is something new to show (saved green words); a blank page stays untouched, so typing is never lost
      if (stored.some((r) => r.kind === 'def')) setPageVer((v) => v + 1);
      created.current = out.id;
      setPackId(out.id);
      win.setProps({ id: out.id });
      setStatus('Saved ✓');
      return out.id;
    }
    const baseData = base.current ?? (await repo.getPack(pid))!.data;
    const { pack, removed, links, newHl } = rowsToPack({ ...baseData, title: t || baseData.title, studyStyle: st }, rs);
    if (removed.length) await repo.binCards(pid, removed);
    await repo.putPackData(pid, pack);
    // a green-word change made here must win over an older Card Editor / Document override (else the Document view shows stale words)
    for (const c of pack.cards) {
      const was = baseData.cards.find((x) => x.id === c.id);
      if (JSON.stringify(was?.highlights ?? []) !== JSON.stringify(c.highlights ?? [])) await repo.editCard(pid, c.id, { highlights: undefined });
    }
    if (t && t !== baseData.title) await repo.updateItem(pid, { name: t });
    base.current = pack;
    // rows that just got a card remember it
    setRows((cur) => cur.map((r) => (links.has(r.id) && r.cardId !== links.get(r.id) ? { ...r, cardId: links.get(r.id), fresh: false, ...(newHl.has(r.id) ? { highlights: newHl.get(r.id), origHl: JSON.stringify(newHl.get(r.id)) } : {}) } : r)));
    // picked green words show on the page at once, in place (no redraw while he types)
    if (newHl.size && pageRef.current) for (const [rid2, words] of newHl) markWordsInPlace(pageRef.current, rid2, words);
    else if (newHl.size) setPageVer((v) => v + 1);
    setStatus('Saved ✓');
    return pid;
  }, []);
  useEffect(() => {
    const flush = () => {
      if (timer.current) void save();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [save]);

  const commit = (next: Partial<Snap>, record = true) => {
    const cur = latest.current;
    const snap: Snap = { rows: next.rows ?? cur.rows, title: next.title ?? cur.title, style: next.style ?? cur.style };
    if (next.rows) setRows(snap.rows);
    if (next.title !== undefined) setTitle(snap.title);
    if (next.style) setStyle(snap.style);
    latest.current = { ...cur, ...snap };
    if (next.rows && !fromPage.current) setPageVer((v) => v + 1); // the page is redrawn only for changes made elsewhere
    if (record) {
      const h = hist.current;
      h.stack = [...h.stack.slice(0, h.at + 1), snap].slice(-100);
      h.at = h.stack.length - 1;
    }
    if (latest.current.packId) {
      setStatus('Saving…');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), 1500);
    }
  };
  const undo = () => {
    const h = hist.current;
    if (h.at <= 0) return;
    h.at--;
    commit(h.stack[h.at], false);
  };
  const redo = () => {
    const h = hist.current;
    if (h.at >= h.stack.length - 1) return;
    h.at++;
    commit(h.stack[h.at], false);
  };

  const patch = (rid2: string, p: Partial<QRow>) => commit({ rows: rows.map((r) => (r.id === rid2 ? { ...r, ...p, ...(r.kind === 'def' && !r.cardId ? { fresh: true } : {}) } : r)) });

  // ---------- green words ----------
  const cardLike = (r: QRow) => ({ term: stripMarkup(r.term), prompt: stripMarkup(r.text) });
  const toggleGreen = (r: QRow, phrase: string) => {
    const t = phrase.replace(/\s+/g, ' ').trim();
    const n = normalize(t);
    if (!n) return;
    if (n.split(' ').length > 4) return toast('Green words are 1–4 words long.');
    const hl = r.highlights ?? [];
    if (hl.some((h) => normalize(h) === n)) return patch(r.id, { highlights: hl.filter((h) => normalize(h) !== n) });
    const ok = filterHighlights([t], cardLike(r));
    if (!ok.length) return toast('Select words inside the definition.');
    patch(r.id, { highlights: [...hl, ok[0]] });
  };
  const selectionPhrase = (): { row: QRow; text: string } | null => {
    const s = window.getSelection();
    const txt = s?.toString().replace(/\s+/g, ' ').trim();
    if (!s || !txt || !s.anchorNode) return null;
    const el = (s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode.parentElement)?.closest('[data-row]');
    const row = rows.find((r) => r.id === el?.getAttribute('data-row'));
    return row && (row.kind === 'def' || row.kind === 'p' || row.kind === 'note') ? { row, text: txt } : null;
  };
  const [pasteMore, setPasteMore] = useState(false);
  const [more2, setMore2] = useState('');
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  // opened again from elsewhere (e.g. Edit cards): switch to the tab that was asked for
  useEffect(() => {
    const v = win.props.view as typeof view | undefined;
    if (v && v !== view && (v === 'cards' || v === 'page' || v === 'list')) setView(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win.props.view]);
  // Word-style page (default) or the list of lines
  const [view, setView] = useState<'page' | 'list' | 'cards' | 'advanced'>((win.props.view as 'page' | 'list' | 'cards' | 'advanced') ?? 'page');
  const [pageVer, setPageVer] = useState(0);
  const fromPage = useRef(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const pageT = useRef<number>();
  const [pageZoom, setPageZoom] = useState(100);
  const focusLast = useRef(false); // a blank page starts with the caret in its empty paragraph (not in the lesson title)
  const flushPage = useRef<() => void>(() => undefined); // applies a pending page edit at once (before switching view, saving, studying)
  const onSelect = () => {
    const sp = selectionPhrase();
    if (!sp) return setBubble(null);
    const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    setBubble({ x: r.left + r.width / 2, y: r.top });
  };
  const hideSelection = () => {
    const sp = selectionPhrase();
    if (!sp) return;
    let row = sp.row;
    // a note / paragraph becomes a definition so it can have green words
    if (row.kind !== 'def') {
      row = { ...row, kind: 'def', term: '', fresh: true, newBlock: true };
      commit({ rows: rows.map((x) => (x.id === row.id ? row : x)) });
    }
    toggleGreen(row, sp.text);
    window.getSelection()?.removeAllRanges();
    setBubble(null);
  };
  const autoPickAll = () => {
    if (!rows.some((r) => r.kind === 'def')) return toast('No definitions yet. Type a line like "Term – meaning" first.');
    const next = rows.map((r) => (r.kind === 'def' && !(r.highlights ?? []).length ? { ...r, highlights: autoPicks({ term: r.term, prompt: r.text }, []).slice(0, 3) } : r));
    commit({ rows: next });
    toast('Key words picked for every definition. Tap a green word to remove it.');
  };

  // ---------- row operations ----------
  const insertAfter = (afterId: string | null, nr: QRow[]) => {
    const i = afterId ? rows.findIndex((r) => r.id === afterId) : rows.length - 1;
    commit({ rows: [...rows.slice(0, i + 1), ...nr, ...rows.slice(i + 1)] });
  };
  const remove = (rowId: string) => {
    const gone = rows.find((r) => r.id === rowId);
    if (!gone) return;
    commit({ rows: rows.filter((r) => r.id !== rowId) });
    setUndoDel({ rows });
    window.setTimeout(() => setUndoDel((u) => (u && u.rows === rows ? null : u)), 8000);
  };
  const setKind = (r: QRow, kind: RowKind) => {
    if (r.kind === kind) return;
    const next: QRow = { ...r, kind, newBlock: true, fresh: kind === 'def' ? true : r.fresh };
    if (kind !== 'def') {
      next.term = '';
      next.highlights = undefined;
    }
    if (kind === 'li') next.level = 0;
    commit({ rows: rows.map((x) => (x.id === r.id ? next : x)) });
  };
  const merge = (r: QRow) => {
    const i = rows.findIndex((x) => x.id === r.id);
    const prev = rows[i - 1];
    if (!prev || prev.kind === 'lesson' || prev.kind === 'keep') return toast('Nothing to join with above.');
    commit({ rows: [...rows.slice(0, i - 1), { ...prev, text: `${prev.text} ${r.text}`.trim() }, ...rows.slice(i + 1)] });
  };
  const split = (r: QRow) => {
    // "Make definition": before the selection = term, after = definition
    const sp = selectionPhrase();
    const plain = r.text;
    let at = -1;
    let len = 0;
    if (sp && sp.row.id === r.id) {
      at = plain.indexOf(sp.text);
      len = sp.text.length;
    }
    if (at < 0) {
      const d = parseNotes({ text: plain }).rows.find((x) => x.kind === 'def');
      if (d) return commit({ rows: rows.map((x) => (x.id === r.id ? { ...r, kind: 'def', term: d.term, text: d.text, fresh: true, newBlock: true } : x)) });
      return toast('Select the term first, then choose Make definition.');
    }
    const before = plain.slice(0, at).trim() || sp!.text;
    const after = plain.slice(plain.slice(0, at).trim() ? at : at + len).replace(/^[\s:–—=-]+/, '').trim();
    commit({ rows: rows.map((x) => (x.id === r.id ? { ...r, kind: 'def', term: before, text: after || plain, fresh: true, newBlock: true } : x)) });
  };
  const rowMenu = (e: React.MouseEvent | HTMLElement, r: QRow) => {
    const items: MenuItem[] = [
      { label: 'Edit text', onClick: () => setEditing(r.id) },
      ...(['def', 'p', 'li', 'lesson'] as RowKind[]).filter((k) => k !== r.kind && r.kind !== 'keep').map((k) => ({ label: `Make this a ${KIND_LABEL[k === 'p' ? 'p' : k].toLowerCase()}`, onClick: () => setKind(r, k) })),
      { label: 'Make definition (split at selection)', onClick: () => split(r) },
      { label: 'Join with the line above', onClick: () => merge(r) },
      ...((r.kind === 'def' || r.newBlock) && r.kind !== 'lesson' && r.kind !== 'keep'
        ? (['learn', 'blurt', 'recite'] as const).map((m) => {
            const cur = (r.kind === 'def' ? r.exclude : r.blockExclude) ?? [];
            const off = cur.includes(m);
            const next = off ? cur.filter((x) => x !== m) : [...cur, m];
            return { label: `${off ? '☐' : '☑'} Use in ${m === 'recite' ? 'Cover' : m === 'learn' ? 'Learn' : 'Blurt'}`, onClick: () => patch(r.id, r.kind === 'def' ? { exclude: next.length ? next : undefined } : { blockExclude: next.length ? next : undefined }) };
          })
        : []),
      { label: 'Insert a line below', onClick: () => insertAfter(r.id, [{ id: rid(), kind: r.kind === 'lesson' ? 'def' : r.kind, term: '', text: '', newBlock: r.kind === 'lesson', fresh: true }]) },
      { sep: true },
      { label: 'Delete', onClick: () => remove(r.id) },
    ];
    if (e instanceof HTMLElement) menuFromElement(e, items, 'Line');
    else menuFromElement(e.currentTarget as HTMLElement, items, 'Line');
  };

  // keyboard: H = hide selection, Ctrl+Z/Y
  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      void studyNow(); // Ctrl+Enter: save and study (like Anki's add shortcut)
    } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && (e.altKey || (!typing && !t.isContentEditable)) && selectionPhrase()) {
      // plain H on the Word-style page types an "h"; Alt+H makes the selection green anywhere
      e.preventDefault();
      hideSelection();
    } else if (e.ctrlKey && !typing && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      flushPage.current(); // what he just typed on the page is part of the history first
      e.shiftKey ? redo() : undo();
    } else if (e.ctrlKey && !typing && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      flushPage.current();
      redo();
    } else if (e.key === 'Escape') {
      setEditing(null);
      setBubble(null);
    }
  };

  const studyNow = async () => {
    const pid = await save();
    if (!latest.current.rows.some((r) => r.kind === 'def')) return toast('No cards to study yet. Type a line like "Term – meaning" first.');
    if (pid) open('learn', { packId: pid, autostart: true });
  };

  // ---------- paste screen ----------
  const createFromPaste = async (blank = false) => {
    focusLast.current = blank;
    const rs: QRow[] = blank ? [{ id: rid(), kind: 'lesson', term: '', text: title.trim() || 'Lesson 1', newBlock: true }, { id: rid(), kind: 'p', term: '', text: '', newBlock: true }] : parsed.rows;
    if (!blank && !rs.some((r) => r.kind !== 'lesson')) return toast('Paste some notes first.');
    const nm = title.trim() || (stripMarkup(rs.find((r) => r.kind === 'lesson')?.text ?? '') || 'My reviewer');
    const st: StudyStyle = parsed.rows.filter((r) => r.kind === 'def').every((r) => !stripMarkup(r.term).trim()) ? 'defonly' : settings.studyStyle === 'defonly' ? 'defonly' : 'termdef';
    setTitle(nm);
    setStyle(st);
    setRows(rs);
    setPageVer((v) => v + 1);
    latest.current = { rows: rs, title: nm, style: st, packId: undefined };
    hist.current = { stack: [{ rows: rs, title: nm, style: st }], at: 0 };
    const pid = await save();
    if (pid) {
      setSel(latest.current.rows.find((r) => r.kind === 'def')?.id ?? null); // (the rows were rebuilt from the saved pack: pick from those)
      toast('Next: select words and press Green to hide them. Then Study now.');
    }
  };

  // the page HTML is built once per redraw (pageVer): rebuilding it on every keystroke would reset the caret
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = pageRef.current;
    if (!focusLast.current || !el || view !== 'page') return;
    const last = el.lastElementChild;
    if (!last) return;
    focusLast.current = false;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(last);
    r.collapse(true);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  });
  const pageHtml = useMemo(() => rowsToHtml(latest.current.rows), [pageVer, view]);
  const applyPage = () => {
    window.clearTimeout(pageT.current);
    pageT.current = undefined;
    if (!pageRef.current) return;
    fromPage.current = true;
    commit({ rows: htmlToRows(pageRef.current, latest.current.rows) });
    fromPage.current = false;
  };
  flushPage.current = () => pageT.current && applyPage();
  const onPageInput = () => {
    window.clearTimeout(pageT.current);
    pageT.current = window.setTimeout(applyPage, 500);
  };
  const fmt = (cmd: string, arg?: string) => {
    pageRef.current?.focus();
    document.execCommand(cmd, false, arg);
    onPageInput();
  };
  const tb = (label: string, aria: string, run: () => void, extra?: string) => (
    <button key={aria} className="btn btn--small" aria-label={aria} title={aria} data-testid={extra} onMouseDown={(e) => (e.preventDefault(), run())}>
      {label}
    </button>
  );
  const defs = rows.filter((r) => r.kind === 'def');
  const problems = useMemo(() => validateRows(rows, style), [rows, style]);
  const selRow = rows.find((r) => r.id === sel && r.kind === 'def');

  if (!packId && !rows.length)
    return (
      <div className="winbody winbody--pad quick" onKeyDown={onKey} data-testid="quick-paste-screen">
        <div className="stack">
          <div className="formgrid">
            <label htmlFor="qa-title">Name:</label>
            <input id="qa-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Araling Panlipunan, Quarter 3" data-testid="quick-title" />
          </div>
          <label htmlFor="qa-paste">
            <strong>Paste your notes here</strong> (from Google Docs, Word, or plain text)
          </label>
          <textarea
            id="qa-paste"
            className="field"
            style={{ minHeight: phone ? 160 : 220, width: '100%', fontFamily: 'var(--read-font)' }}
            value={text}
            placeholder={'Katipunan: lihim na samahang itinatag noong 1892…\nTanaga – maikling tula na may apat na taludtod\nOr just paste whole paragraphs. No terms needed.'}
            onChange={(e) => ((htmlRef.current = ''), setText(e.target.value))}
            onPaste={(e) => {
              const html = e.clipboardData.getData('text/html');
              if (html) htmlRef.current = html;
            }}
            data-testid="quick-paste"
          />
          <div className="row">
            <label className="btn btn--small" style={{ cursor: 'pointer' }}>
              Open slides or a Word file…
              <input
                type="file"
                accept=".pptx,.docx,.txt,.md"
                hidden
                data-testid="quick-file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const n = await fileToNotes(file);
                    htmlRef.current = n.html ?? '';
                    const shown = n.html ? new DOMParser().parseFromString(n.html, 'text/html').body.innerText : n.text ?? '';
                    setText(shown || n.html || '');
                    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
                  } catch {
                    toast('Could not read that file.');
                  }
                }}
              />
            </label>
            <span className="muted">PowerPoint, Word or a text file: its headings become lessons.</span>
          </div>
          <p data-testid="quick-summary" style={{ margin: 0 }}>
                        {text.trim() ? `I found: ${describeReport(parsed.report, listCounts(parsed.rows))}.` : 'Nothing pasted yet.'}
          </p>
          {parsed.report.unknown.length > 0 && (
            <details>
              <summary>Lines I didn&apos;t understand ({parsed.report.unknown.length})</summary>
              <ul style={{ margin: 0 }}>
                {parsed.report.unknown.slice(0, 12).map((u, i) => (
                  <li key={i}>{u.slice(0, 120)}</li>
                ))}
              </ul>
              <p className="muted">They stay in your reviewer as notes. You can turn any line into a definition in the next step.</p>
            </details>
          )}
          <fieldset className="group">
            <legend>Plain paragraphs (no term)</legend>
            <div className="row">
              {(
                [
                  ['auto', 'Let Study Hub decide'],
                  ['defs', 'Definitions (hide key words)'],
                  ['notes', 'Notes only'],
                ] as const
              ).map(([v, l]) => (
                <label key={v} className="check">
                  <input type="radio" name="plain" checked={plainAs === v} onChange={() => setPlainAs(v)} /> {l}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="row row--end">
            <button className="btn" onClick={() => void createFromPaste(true)} data-testid="quick-blank">
              Start with a blank page
            </button>
            <button className="btn btn--default" onClick={() => void createFromPaste()} data-testid="quick-create">
              Make my reviewer
            </button>
          </div>
        </div>
      </div>
    );

  const preview = selRow && (
    <div className="stack" data-testid="quick-preview">
      {(() => {
        const hl = selRow.highlights !== undefined ? selRow.highlights : autoPicks(cardLike(selRow), []).slice(0, 3);
        const card = { id: 'p', lesson: 'x', kind: 'D' as const, term: stripMarkup(selRow.term), prompt: stripMarkup(selRow.text), alts: [] as string[] };
        const hideTerm = style === 'defonly' || !card.term; // "both" previews the term version
        const p = hl.length ? buildPassage(card, hl, chooseBlanks(hl, 0, 0, { all: settings.hideAllGreen }), { hideTerm }) : null;
        const segs = segmentText(selRow.text, defTextOpts(hideTerm ? 'keys' : 'terms', 1, selRow.term, card, hl) ?? { level: 1 });
        return (
          <>
            <strong>How it looks in Learn</strong>
            <div className="defcard" data-testid="preview-learn">
              {p ? (
                <>
                  {p.label && (
                    <div className="defcard__label">
                      <Blank text={p.label} />
                    </div>
                  )}
                  <p className="prompt">
                    <Blank text={p.text} />
                  </p>
                </>
              ) : (
                <p className="muted">Select key words in the definition and press Hide this.</p>
              )}
            </div>
            <strong>How it looks in Cover</strong>
            <p className="page" style={{ padding: 8, margin: 0 }} data-testid="preview-cover">
              {segs.map((s, i) => (s.hide ? <span key={i} className="chip"><span className="chip__txt">{s.text}</span></span> : <span key={i}>{s.text}</span>))}
            </p>
          </>
        );
      })()}
    </div>
  );

  const list = (
    <div className="page-scroll quick-list" data-testid="quick-list" onMouseUp={onSelect} onTouchEnd={() => window.setTimeout(onSelect, 300)}>
      <div className="page-inner rv" style={{ maxWidth: 'none' }}>
        {rows.map((r) => (
          <div key={r.id} className={`qrow qrow--${r.kind}${sel === r.id ? ' is-sel' : ''}`} data-testid={`qrow-${r.kind}`} onClick={() => setSel(r.id)}>
            {r.kind === 'lesson' ? (
              <input className="field field--read" style={{ fontWeight: 700, fontSize: '1.1em', width: '100%' }} value={r.text} onChange={(e) => patch(r.id, { text: e.target.value })} aria-label="Lesson name" />
            ) : r.kind === 'keep' ? (
              <p className="muted" style={{ margin: 0 }}>
                {r.block?.type === 'table' ? 'A table' : r.block?.type === 'image' ? 'A picture' : 'A layout'} (kept as it is; change it in Pack Studio).
              </p>
            ) : (
              <div className="qrow__body">
                {r.kind === 'def' && (style === 'termdef' || stripMarkup(r.term).trim()) && (
                  <input className="field field--read qrow__term" value={stripMarkup(r.term)} placeholder={style === 'termdef' ? 'Term' : 'Title (optional)'} onChange={(e) => patch(r.id, { term: e.target.value })} aria-label="Term" data-testid="qrow-term" />
                )}
                {editing === r.id ? (
                  <textarea
                    className="field field--read"
                    style={{ width: '100%', minHeight: 60 }}
                    value={r.text}
                    autoFocus
                    onChange={(e) => patch(r.id, { text: e.target.value })}
                    onBlur={() => setEditing(null)}
                    aria-label="Text"
                  />
                ) : (
                  <div className="qrow__text" data-row={r.id} onDoubleClick={() => setEditing(r.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEditing(r.id)}>
                    {highlightSegments(stripMarkup(r.text), r.highlights ?? []).map((s, i) =>
                      s.hl ? (
                        <mark key={i} className="hl" role="button" tabIndex={0} title="Tap to remove this green word" aria-label={`Green word ${s.text}. Tap to remove`} onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openMenu(
                            e.clientX,
                            e.clientY,
                            [
                              { label: 'Remove this green word', onClick: () => patch(r.id, { highlights: removeInside(r.highlights ?? [], s.text) }) },
                              { label: 'Remove all green words in this line', onClick: () => patch(r.id, { highlights: [] }) },
                            ],
                            'Green word',
                          );
                        }}
                        onClick={(e) => (e.stopPropagation(), patch(r.id, { highlights: removeInside(r.highlights ?? [], s.text) }))} onKeyDown={(e) => e.key === 'Enter' && patch(r.id, { highlights: removeInside(r.highlights ?? [], s.text) })}>
                          {s.text}
                        </mark>
                      ) : (
                        <span key={i}>{s.text}</span>
                      ),
                    )}
                    {!r.text.trim() && <span className="muted">(empty: double-click to type)</span>}
                  </div>
                )}
                {r.kind === 'def' && (r.sub?.length || editing === r.id) ? (
                  <textarea
                    className="field field--read"
                    style={{ width: '100%', minHeight: 44, marginTop: 4 }}
                    value={(r.sub ?? []).join('\n')}
                    placeholder="Bullets under it, one per line"
                    onChange={(e) => patch(r.id, { sub: e.target.value ? e.target.value.split('\n') : undefined })}
                    onBlur={(e) => patch(r.id, { sub: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })}
                    aria-label="Bullets under this definition"
                    data-testid="qrow-sub"
                  />
                ) : null}
              </div>
            )}
            <button className="btn btn--small qrow__more" aria-label={`Line options (${KIND_LABEL[r.kind]})`} onClick={(e) => (e.stopPropagation(), rowMenu(e, r))} onContextMenu={(e) => (e.preventDefault(), rowMenu(e, r))}>
              ⋯
            </button>
          </div>
        ))}
        <button className="btn btn--small" style={{ marginTop: 8 }} onClick={() => insertAfter(null, [{ id: rid(), kind: 'def', term: '', text: '', newBlock: true, fresh: true }])} data-testid="quick-add-line">
          + Add a line
        </button>
      </div>
    </div>
  );

  const pageView = (
    <div className="page-scroll write-wrap" data-testid="write-page">
      <div className="write-bar" role="toolbar" aria-label="Formatting">
        {tb('B', 'Bold (select a term)', () => fmt('bold'))}
        {tb('I', 'Italic', () => fmt('italic'))}
        {tb('U', 'Underline', () => fmt('underline'))}
        {tb('A−', 'Smaller page', () => setPageZoom((z) => Math.max(70, z - 10)))}
        <span style={{ minWidth: 38, textAlign: 'center' }} data-testid="page-zoom">{pageZoom}%</span>
        {tb('A+', 'Bigger page', () => setPageZoom((z) => Math.min(200, z + 10)))}
        {tb('Lesson', 'Lesson title', () => fmt('formatBlock', 'h2'))}
        {tb('Heading', 'Heading', () => fmt('formatBlock', 'h3'))}
        {tb('• List', 'Bullet list', () => fmt('insertUnorderedList'))}
        {tb('Green', 'Green word (hide it in Learn and Cover). Alt+H', () => toggleMarkSelection(pageRef.current!) && onPageInput(), 'write-green')}
      </div>
      <div className="page-inner rv" style={{ maxWidth: 'none' }}>
        <div
          key={pageVer}
          ref={pageRef}
          className="write-page"
          style={{ fontSize: `calc(var(--read-size) * ${pageZoom / 100})` }}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Your reviewer"
          spellCheck={false}
          data-testid="write-editor"
          onInput={onPageInput}
          onContextMenu={(e) => {
            const m = (e.target as HTMLElement).closest('mark');
            if (!m) return;
            e.preventDefault();
            const line = m.closest('p');
            openMenu(
              e.clientX,
              e.clientY,
              [
                { label: 'Remove this green word', onClick: () => (m.replaceWith(document.createTextNode(m.textContent ?? '')), onPageInput()) },
                {
                  label: 'Remove all green words in this line',
                  onClick: () => {
                    line?.querySelectorAll('mark').forEach((x) => x.replaceWith(document.createTextNode(x.textContent ?? '')));
                    onPageInput();
                  },
                },
              ],
              'Green word',
            );
          }}
          onKeyDown={(e) => {
            if (e.altKey && e.key.toLowerCase() === 'h') {
              e.preventDefault();
              toggleMarkSelection(pageRef.current!) && onPageInput();
            }
          }}
          onPaste={(e) => {
            // paste from Word / Docs: keep headings, bold, lists; strip the rest
            const html = e.clipboardData.getData('text/html');
            if (!html) return;
            e.preventDefault();
            const { rows: pr } = parseNotes({ html });
            document.execCommand('insertHTML', false, rowsToHtml(pr.filter((r) => !(r.kind === 'lesson' && r.text === 'Lesson 1' && pr.length > 1))));
            onPageInput();
          }}
          dangerouslySetInnerHTML={{ __html: pageHtml }}
        />
        <p className="muted" style={{ fontSize: '0.85em' }}>
          Type <b>Term</b> – meaning, or just a paragraph. Select words and press <b>Green</b> to hide them in Learn and Cover.
        </p>
      </div>
    </div>
  );

  const switchView = async (v: 'page' | 'list' | 'cards' | 'advanced') => {
    flushPage.current();
    if (v === 'advanced' || v === 'cards') {
      const id = await save(); // the blocks editor reads the saved pack
      if (!id) return;
      setView(v);
      return;
    }
    if (view === 'advanced' || view === 'cards') await reload();
    // the list always starts with a definition selected, so its preview is never empty
    if (v === 'list' && !latest.current.rows.some((r) => r.id === sel && r.kind === 'def')) setSel(latest.current.rows.find((r) => r.kind === 'def')?.id ?? null);
    setView(v);
    setPageVer((x) => x + 1);
  };
  const viewSwitch = (
    <span className="row" role="group" aria-label="View" style={{ gap: 2 }}>
      {(['page', 'list', 'cards', 'advanced'] as const).map((v) => (
        <button key={v} className="btn btn--small" aria-pressed={view === v} onClick={() => void switchView(v)} data-testid={`view-${v}`}>
          {v === 'page' ? 'Page' : v === 'list' ? 'List' : v === 'cards' ? 'Cards' : 'Advanced'}
        </button>
      ))}
    </span>
  );
  const more = (el: HTMLElement) =>
    menuFromElement(
      el,
      [
        { label: 'Auto-pick key words', onClick: autoPickAll },
        { label: 'Undo', keys: 'Ctrl+Z', onClick: undo },
        { label: 'Redo', keys: 'Ctrl+Y', onClick: redo },
        { label: 'Paste more notes…', onClick: () => setPasteMore(true) },
        { label: 'New reviewer (another window)', onClick: () => open('quickadd', { fresh: Date.now() }) },
        { sep: true },
        { label: 'Open in Document window', onClick: async () => (await save(), packId && open('document', { id: packId })) },
        { label: 'Tables, pictures, layout (Advanced)…', onClick: () => void switchView('advanced') },
        { sep: true },
        { label: 'Export .reviewpack.json', onClick: async () => { const id = await save(); id && base.current && (await exportPack(base.current, 'json')); } },
        { label: 'Export Word (.docx)', onClick: async () => { const id = await save(); id && base.current && (await exportPack(base.current, 'docx')); } },
        { label: 'Export Quizlet (.tsv)', onClick: async () => { const id = await save(); id && base.current && (await exportPack(base.current, 'tsv')); } },
        { sep: true },
        { label: 'Coverage (what each mode reaches)…', onClick: async () => (await save(), packId && open('properties', { id: packId, tab: 'coverage' })) },
      ],
      'More',
    );

  if (view === 'cards')
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} data-testid="quick">
        <div className="toolbar quick-bar" role="toolbar" aria-label="Editor views">
          {viewSwitch}
          <span className="muted grow">Cards: click or select words to make them green; tap a green word to remove it.</span>
          <button className="btn btn--default" onClick={() => void switchView('page')}>
            Back to writing
          </button>
        </div>
        <CardEditor />
      </div>
    );
  if (view === 'advanced')
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} data-testid="quick">
        <div className="toolbar quick-bar" role="toolbar" aria-label="Editor views">
          {viewSwitch}
          <span className="muted grow">Advanced: tables, pictures, columns and per-block settings. Page and List are for quick writing.</span>
          <button className="btn btn--default" onClick={() => void switchView('page')}>
            Done
          </button>
        </div>
        <PackStudio />
      </div>
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} onKeyDown={onKey} data-testid="quick">
      <div className="toolbar quick-bar" role="toolbar" aria-label="Editor">
        <input className="field grow" style={{ minWidth: 0 }} value={title} onChange={(e) => commit({ title: e.target.value })} aria-label="Reviewer name" data-testid="quick-title" />
        {!phone && (
          <>
            <select className="field" value={style} onChange={(e) => commit({ style: e.target.value as StudyStyle })} aria-label="Study style" data-testid="quick-style">
              <option value="defonly">Definition only</option>
              <option value="termdef">Term + definition</option>
              <option value="both">Both (alternate)</option>
            </select>
            <button className="btn btn--small" onClick={undo} aria-label="Undo" disabled={hist.current.at <= 0}>
              <Icon name="undo" />
            </button>
            <button className="btn btn--small" onClick={redo} aria-label="Redo" disabled={hist.current.at >= hist.current.stack.length - 1}>
              <Icon name="redo" />
            </button>
            <button className="btn btn--small" onClick={autoPickAll} data-testid="quick-autopick">
              Auto-pick key words
            </button>
          </>
        )}
        {viewSwitch}
        <button className="btn btn--small" onClick={(e) => more(e.currentTarget)} aria-label="More actions" data-testid="quick-more">
          ⋯
        </button>
        <button className="btn btn--default" onClick={studyNow} data-testid="quick-study">
          <Icon name="learn" /> Study now
        </button>
      </div>
      {phone && (
        <div className="row" style={{ padding: '2px 4px' }}>
          <select className="field grow" value={style} onChange={(e) => commit({ style: e.target.value as StudyStyle })} aria-label="Study style" data-testid="quick-style">
            <option value="defonly">Definition only</option>
            <option value="termdef">Term + definition</option>
              <option value="both">Both (alternate)</option>
          </select>
        </div>
      )}
      {pasteMore && (
        <div className="stack" style={{ padding: 6 }}>
          <textarea className="field" style={{ minHeight: 100 }} value={more2} onChange={(e) => setMore2(e.target.value)} placeholder="Paste more notes" aria-label="More notes" />
          <div className="row row--end">
            <button
              className="btn btn--default"
              onClick={() => {
                const add = parseNotes({ text: more2 }, { title });
                insertAfter(null, add.rows.filter((r, i) => !(i === 0 && r.kind === 'lesson' && r.text === (title || 'Lesson 1') && add.rows.length > 1) || true));
                setMore2('');
                setPasteMore(false);
              }}
            >
              Add to the end
            </button>
            <button className="btn" onClick={() => setPasteMore(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="quick-sum" data-testid="quick-sum">
        {defs.length} definition{defs.length === 1 ? '' : 's'} · {defs.filter((r) => (r.highlights ?? []).length).length} with green words
        {problems.length > 0 && (
          <button className="btn btn--small" onClick={(e) => menuFromElement(e.currentTarget, problems.slice(0, 12).map((p) => ({ label: p.message, onClick: () => p.rowId && setSel(p.rowId) })), 'Things to check')} data-testid="quick-problems">
            {problems.length} thing{problems.length === 1 ? '' : 's'} to check
          </button>
        )}
        <span className="grow" />
        <span data-testid="quick-status">{status}</span>
      </div>
      {undoDel && (
        <div className="row quick-undo" role="status">
          <span>Line deleted.</span>
          <button
            className="btn btn--small"
            onClick={() => {
              commit({ rows: undoDel.rows });
              setUndoDel(null);
            }}
            data-testid="quick-undo-delete"
          >
            Undo
          </button>
        </div>
      )}
      <div className={`quick-body${phone ? ' is-phone' : ''}`}>
        {view === 'page' ? pageView : list}
        {view === 'list' && !phone && <div className="quick-side">{preview ?? <p className="muted">Click a definition to see how it looks in Learn and Cover.</p>}</div>}
      </div>
      {phone && preview && (
        <details className="quick-phone-preview">
          <summary>How it looks</summary>
          {preview}
        </details>
      )}
      {bubble && (
        <button className="quick-bubble" style={{ left: bubble.x, top: bubble.y }} onMouseDown={(e) => e.preventDefault()} onClick={hideSelection} data-testid="quick-hide">
          Hide this (green)
        </button>
      )}
    </div>
  );
}
