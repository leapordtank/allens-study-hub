// Pack Studio: a built-in editor for review packs. Outline · Editor · Inspector, plus Cards, Checks, Pack.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { useLive, usePhone, useSettings } from '../shared/hooks';
import type { Block, Card, CardKind, Item, Lesson, ReviewPack } from '../../types';
import { menuFromElement } from '../../os/ContextMenu';
import { confirmBox, promptBox, toast } from '../../os/Dialog';
import { Icon } from '../../os/icons';
import { BlockEditor, ModeToggles, newBlock } from './BlockEditors';
import { formatCmd } from './RichText';
import { blockText, blocksText, linkCard } from '../../core/blocks';
import { stripMarkup } from '../../core/markup';
import { cardId, slugify } from '../../core/ids';
import { filterHighlights, highlightSegments, toggleHighlight, resolveHighlights } from '../../core/highlights';
import { isCountList, makeCards, nextLessonId, runChecks, setCountList, type Problem } from '../../editor/packTools';
import { exportPack } from '../shared/exportPack';
import { Select } from '../shared/Bits';

type Tab = 'outline' | 'edit' | 'inspect' | 'cards' | 'checks' | 'pack';
interface Sel {
  lessonId: string;
  block: number | null;
  row: number | null;
}

const TYPE_LABEL: Record<string, string> = {
  h2: 'Heading',
  p: 'Paragraph',
  note: 'Note',
  list: 'List',
  defs: 'Definitions',
  table: 'Table',
  image: 'Picture',
  side: 'Text + picture',
  row: 'Columns',
};

export function PackStudio(): ReactElement {
  const win = useWin();
  const phone = usePhone();
  const settings = useSettings();
  const id = win.props.id as string | undefined;
  const packs = useLive(repo.allPacks, []);
  const [pack, setPack] = useState<ReviewPack | null>(null);
  const [item, setItem] = useState<Item | null>(null);
  const [sel, setSel] = useState<Sel>({ lessonId: '', block: null, row: null });
  const [tab, setTab] = useState<Tab>('edit');
  const [status, setStatus] = useState('Saved ✓');
  const history = useRef<{ stack: string[]; at: number }>({ stack: [], at: -1 });
  const idMap = useRef(new Map<string, string>()); // old card id → new id (progress carries over on save)
  const timer = useRef<number>();
  const latest = useRef<ReviewPack | null>(null);

  // ---------- load ----------
  useEffect(() => {
    if (!id) return;
    (async () => {
      const [p, it] = await Promise.all([repo.getPack(id), repo.getItem(id)]);
      if (!p || !it) return;
      const data = JSON.parse(JSON.stringify(p.data)) as ReviewPack;
      setPack(data);
      latest.current = data;
      setItem(it);
      history.current = { stack: [JSON.stringify(data)], at: 0 };
      setSel({ lessonId: data.lessons[0]?.id ?? '', block: null, row: null });
      idMap.current.clear();
    })();
  }, [id]);
  useEffect(() => {
    // inside the Editor (Advanced tab) the Editor keeps its own title
    if (item && win.app === 'studio') win.setTitle(`Pack Studio - ${item.name.trim() || 'Untitled'}`);
  }, [item?.name]);

  // ---------- save (autosave every 2 s after a change) ----------
  const save = useCallback(async () => {
    const data = latest.current;
    if (!id || !data) return;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    // Card text edits here change the card id: carry progress to the new id, and let the new text win
    for (const [oldId, newId] of idMap.current) if (oldId !== newId) await repo.carryCardId(id, oldId, newId);
    idMap.current.clear();
    const edits = new Map((await repo.editsFor(id)).map((x) => [x.cardId, x])); // read once, not once per card
    for (const c of data.cards) {
      const e = edits.get(c.id);
      if (e && (e.term !== undefined || e.prompt !== undefined || e.alts !== undefined)) await repo.editCard(id, c.id, { term: undefined, prompt: undefined, alts: undefined });
    }
    await repo.putPackData(id, data);
    if (item && data.title !== item.name) await repo.updateItem(id, { name: data.title });
    setStatus('Saved ✓');
  }, [id, item]);
  useEffect(() => () => void save(), [save]);
  // flush pending edits when the page is hidden or closed (the 2 s timer would otherwise lose them)
  useEffect(() => {
    const flush = () => {
      if (timer.current) void save();
    };
    const vis = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [save]);

  const commit = useCallback(
    (next: ReviewPack, opts: { history?: boolean } = {}) => {
      setPack(next);
      latest.current = next;
      const h = history.current;
      if (opts.history !== false) {
        const snap = JSON.stringify(next);
        if (h.stack[h.at] !== snap) {
          h.stack = [...h.stack.slice(0, h.at + 1), snap].slice(-100);
          h.at = h.stack.length - 1;
        }
      }
      setStatus('Saving…');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), 2000);
    },
    [save],
  );

  const undo = () => {
    const h = history.current;
    if (h.at <= 0) return;
    h.at--;
    commit(JSON.parse(h.stack[h.at]), { history: false });
  };
  const redo = () => {
    const h = history.current;
    if (h.at >= h.stack.length - 1) return;
    h.at++;
    commit(JSON.parse(h.stack[h.at]), { history: false });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey)) return;
    const inText = (e.target as HTMLElement).isContentEditable;
    if (k === 'z' && !e.shiftKey && !inText) {
      e.preventDefault();
      undo();
    } else if ((k === 'y' || (k === 'z' && e.shiftKey)) && !inText) {
      e.preventDefault();
      redo();
    } else if (k === 's') {
      e.preventDefault();
      void save();
    }
  };

  // ---------- helpers ----------
  const lesson = pack?.lessons.find((l) => l.id === sel.lessonId) ?? pack?.lessons[0];
  const setLesson = (l: Lesson) => pack && commit({ ...pack, lessons: pack.lessons.map((x) => (x.id === l.id ? l : x)) });
  const setBlocks = (blocks: Block[]) => lesson && setLesson({ ...lesson, blocks });
  const updateBlock = (i: number, b: Block) => lesson && setBlocks(lesson.blocks.map((x, k) => (k === i ? b : x)));
  const setCards = (cards: Card[]) => pack && commit({ ...pack, cards });
  const setImage = (imgId: string, url: string) => pack && commit({ ...pack, images: { ...pack.images, [imgId]: url } });

  const addBlock = (type: Block['type']) => {
    if (!lesson) return;
    const at = sel.block === null ? lesson.blocks.length : sel.block + 1;
    const blocks = [...lesson.blocks];
    blocks.splice(at, 0, newBlock(type));
    setBlocks(blocks);
    setSel({ ...sel, block: at, row: null });
  };
  const moveBlock = (from: number, to: number) => {
    if (!lesson || to < 0 || to >= lesson.blocks.length) return;
    const blocks = [...lesson.blocks];
    const [b] = blocks.splice(from, 1);
    blocks.splice(to, 0, b);
    setBlocks(blocks);
    setSel({ ...sel, block: to });
  };

  /** Edit a card; a changed term/prompt/kind gives it a new id, remembered so progress carries over. */
  const editCard = (c: Card, patch: Partial<Card>) => {
    if (!pack) return;
    const next: Card = { ...c, ...patch };
    if (patch.term !== undefined || patch.prompt !== undefined || patch.kind !== undefined) {
      const nid = cardId(next.kind, next.term, next.prompt);
      if (nid !== c.id && !pack.cards.some((x) => x.id === nid)) {
        const origin = [...idMap.current].find(([, v]) => v === c.id)?.[0] ?? c.id;
        idMap.current.set(origin, nid);
        next.id = nid;
      }
    }
    if (next.highlights) next.highlights = filterHighlights(next.highlights, next);
    setCards(pack.cards.map((x) => (x.id === c.id ? next : x)));
    return next;
  };

  /** Highlight tool: the selected words become (or stop being) a green word of the linked card. */
  const highlightSelection = () => {
    if (!pack || !lesson) return;
    const text = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() ?? '';
    if (!text) return toast('Select some words in a definition first.');
    if (text.split(' ').length > 4) return toast('Green words are 1–4 words long.');
    const b = sel.block !== null ? lesson.blocks[sel.block] : null;
    if (b?.type !== 'defs' || sel.row === null) return toast('Select words inside a definition that has a card.');
    const row = b.items[sel.row];
    const cards = pack.cards.filter((c) => c.lesson === lesson.id);
    const c = linkCard(row.term, blocksText(row.def), cards);
    if (!c) return toast('This definition has no card yet. Use "Make cards" first.');
    const current = resolveHighlights(c).hl;
    const hl = toggleHighlight(current, text, '');
    // green is not bold: the Marker only changes green words, never the formatting
    editCard(c, { highlights: hl });
    toast(hl.length > current.length ? `"${text}" is now a green word.` : `"${text}" is no longer a green word.`);
  };

  if (!id)
    return (
      <div className="winbody winbody--pad">
        <p>Choose a pack to edit, or make a new one.</p>
        <div className="listview" role="listbox" aria-label="Packs" style={{ maxHeight: 260 }}>
          {(packs ?? []).map((p) => (
            <div key={p.id} role="option" aria-selected="false" tabIndex={0} className="sel-row" style={{ padding: 6, cursor: 'pointer' }} onClick={() => win.setProps({ id: p.id })} onKeyDown={(e) => e.key === 'Enter' && win.setProps({ id: p.id })}>
              {p.title}
            </div>
          ))}
        </div>
      </div>
    );
  if (!pack || !lesson || !item) return <div className="winbody winbody--pad">Loading…</div>;

  const selBlock = sel.block !== null ? lesson.blocks[sel.block] : null;
  const problems = runChecks(pack);

  // ---------- panes ----------
  const outline = (
    <div className="listview studio-outline" role="tree" aria-label="Outline">
      {pack.lessons.map((l) => (
        <div key={l.id} role="treeitem" aria-expanded={l.id === lesson.id} aria-selected={l.id === lesson.id && sel.block === null}>
          <div
            className={`sel-row${l.id === lesson.id && sel.block === null ? ' is-sel' : ''}`}
            style={{ display: 'flex', gap: 4, padding: '3px 4px', cursor: 'pointer', fontWeight: 'bold' }}
            onClick={() => setSel({ lessonId: l.id, block: null, row: null })}
          >
            <Icon name="lesson" /> {l.title}
          </div>
          {l.id === lesson.id &&
            l.blocks.map((b, i) => (
              <div
                key={i}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/x-block', String(i))}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const from = Number(e.dataTransfer.getData('text/x-block'));
                  if (!Number.isNaN(from)) moveBlock(from, i);
                }}
                className={`sel-row${sel.block === i ? ' is-sel' : ''}`}
                style={{ padding: '2px 4px 2px 22px', cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                onClick={() => {
                  setSel({ lessonId: l.id, block: i, row: null });
                  if (phone) setTab('edit');
                  document.getElementById(`sb-${i}`)?.scrollIntoView({ block: 'nearest' });
                }}
                data-testid={`outline-${i}`}
                title={blockText(b)}
              >
                <span className="muted">{TYPE_LABEL[b.type] ?? b.type}</span> {stripMarkup(blockText(b)).slice(0, 40)}
                {b.exclude?.length ? ' ⊘' : ''}
              </div>
            ))}
        </div>
      ))}
    </div>
  );

  const editor = (
    <div className="page-scroll studio-editor">
      <div className="page-inner rv">
        <h2 className="rv-h1">{lesson.title}</h2>
        <p className="rv-keyterms">
          <strong>Key terms:</strong> {lesson.keyTerms.join(' · ') || <span className="muted">none yet (add them in the Pack tab)</span>}
        </p>
        {lesson.blocks.map((b, i) => (
          <div
            key={i}
            id={`sb-${i}`}
            className={`studio-block${sel.block === i ? ' is-sel' : ''}`}
            onFocusCapture={() => sel.block !== i && setSel({ lessonId: lesson.id, block: i, row: null })}
            onClick={() => sel.block !== i && setSel({ lessonId: lesson.id, block: i, row: null })}
            data-testid={`block-${i}`}
          >
            <div className="studio-block__tag">
              {TYPE_LABEL[b.type] ?? b.type}
              {b.exclude?.length ? ` · not in ${b.exclude.join(', ')}` : ''}
            </div>
            <BlockEditor block={b} pack={pack} update={(nb) => updateBlock(i, nb)} onFocusRow={(row) => setSel({ lessonId: lesson.id, block: i, row })} setImage={setImage} />
          </div>
        ))}
        <button className="btn btn--small" onClick={(e) => menuFromElement(e.currentTarget, addMenu(addBlock), 'Add block')} style={{ marginTop: 8 }}>
          + Block ▾
        </button>
      </div>
    </div>
  );

  const inspector = (
    <div className="studio-inspector stack">
      {selBlock ? (
        <>
          <strong>{TYPE_LABEL[selBlock.type] ?? selBlock.type}</strong>
          <fieldset className="group">
            <legend>Use this block in</legend>
            <ModeToggles target={selBlock} onChange={(ex) => updateBlock(sel.block!, { ...selBlock, exclude: ex })} />
          </fieldset>
          {selBlock.type === 'list' && (
            <label className="check">
              <input type="checkbox" checked={isCountList(lesson.blocks, sel.block!)} onChange={(e) => setBlocks(setCountList(lesson.blocks, sel.block!, e.target.checked))} data-testid="count-list" /> Count list
              (Cover reveals items one by one; adds &quot;(N)&quot; to the heading)
            </label>
          )}
          {selBlock.type === 'table' && (
            <>
              <label className="check">
                <input type="checkbox" checked={selBlock.firstCol} onChange={(e) => updateBlock(sel.block!, { ...selBlock, firstCol: e.target.checked })} /> First column is the name (bold)
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={selBlock.head.length > 0}
                  onChange={(e) => {
                    const cols = Math.max(...selBlock.rows.map((r) => r.length), 1);
                    if (e.target.checked) updateBlock(sel.block!, { ...selBlock, head: selBlock.rows[0] ?? Array.from({ length: cols }, () => []), rows: selBlock.rows.slice(1) });
                    else updateBlock(sel.block!, { ...selBlock, head: [], rows: [selBlock.head, ...selBlock.rows] });
                  }}
                />{' '}
                Header row
              </label>
              <span>Start covered in Cover:</span>
              <div className="row">
                {Array.from({ length: Math.max(selBlock.head.length, ...selBlock.rows.map((r) => r.length), 1) }, (_, ci) => (
                  <label key={ci} className="check">
                    <input
                      type="checkbox"
                      checked={!!selBlock.cover?.includes(ci)}
                      onChange={(e) => {
                        const set = new Set(selBlock.cover ?? []);
                        if (e.target.checked) set.add(ci);
                        else set.delete(ci);
                        updateBlock(sel.block!, { ...selBlock, cover: [...set].sort() });
                      }}
                    />
                    {ci + 1}
                  </label>
                ))}
              </div>
            </>
          )}
          {selBlock.type === 'image' && (
            <div className="formgrid">
              <label>Width (px):</label>
              <input className="field" type="number" min={40} max={900} value={selBlock.width} onChange={(e) => updateBlock(sel.block!, { ...selBlock, width: Number(e.target.value) || 300 })} />
              <label>Caption:</label>
              <input className="field" value={selBlock.caption ?? ''} onChange={(e) => updateBlock(sel.block!, { ...selBlock, caption: e.target.value || undefined })} />
              <label>Description (for screen readers):</label>
              <input className="field" value={selBlock.alt ?? ''} onChange={(e) => updateBlock(sel.block!, { ...selBlock, alt: e.target.value || undefined })} />
            </div>
          )}
          {selBlock.type === 'defs' && sel.row !== null && selBlock.items[sel.row] && <LinkedCard pack={pack} lesson={lesson} row={selBlock.items[sel.row]} />}
          <div className="row">
            <button className="btn btn--small" onClick={() => moveBlock(sel.block!, sel.block! - 1)} aria-label="Move block up">
              ↑
            </button>
            <button className="btn btn--small" onClick={() => moveBlock(sel.block!, sel.block! + 1)} aria-label="Move block down">
              ↓
            </button>
            <button
              className="btn btn--small"
              onClick={() => {
                const blocks = [...lesson.blocks];
                blocks.splice(sel.block! + 1, 0, JSON.parse(JSON.stringify(selBlock)));
                setBlocks(blocks);
              }}
            >
              Duplicate
            </button>
            <button
              className="btn btn--small"
              onClick={() => {
                setBlocks(lesson.blocks.filter((_, k) => k !== sel.block));
                setSel({ ...sel, block: null, row: null });
              }}
            >
              Delete
            </button>
          </div>
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          Select a block to see its settings. Use the green marker to turn selected words into a card&apos;s green words.
        </p>
      )}
    </div>
  );

  const tabs: [Tab, string][] = phone
    ? [
        ['outline', 'Outline'],
        ['edit', 'Edit'],
        ['inspect', 'Inspector'],
        ['cards', 'Cards'],
        ['checks', `Checks (${problems.length})`],
        ['pack', 'Pack'],
      ]
    : [
        ['edit', 'Reviewer'],
        ['cards', 'Cards'],
        ['checks', `Checks (${problems.length})`],
        ['pack', 'Pack'],
      ];
  const shown = !phone && tab === 'outline' ? 'edit' : !phone && tab === 'inspect' ? 'edit' : tab;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} onKeyDown={onKey} data-testid="studio">
      <div className="menubar" role="menubar">
        <button
          role="menuitem"
          onClick={(e) =>
            menuFromElement(
              e.currentTarget,
              [
                { label: 'Save', keys: 'Ctrl+S', onClick: () => void save() },
                { label: 'Export .reviewpack.json', onClick: async () => (await save(), exportPack(latest.current!, 'json')) },
                { label: 'Export .docx', onClick: async () => (await save(), exportPack(latest.current!, 'docx')) },
                { label: 'Export Quizlet .tsv', onClick: async () => (await save(), exportPack(latest.current!, 'tsv')) },
                { sep: true },
                { label: 'Open in Document window', onClick: async () => (await save(), open('document', { id })) },
                { label: 'Learn this pack', onClick: async () => (await save(), open('learn', { packId: id })) },
              ],
              'File',
            )
          }
        >
          File
        </button>
        <button
          role="menuitem"
          onClick={(e) =>
            menuFromElement(
              e.currentTarget,
              [
                { label: 'Undo', keys: 'Ctrl+Z', onClick: undo },
                { label: 'Redo', keys: 'Ctrl+Y', onClick: redo },
                { sep: true },
                { label: `${settings.boldHighlights ? '✓ ' : ''}Bold highlights in reviewer`, onClick: () => repo.setSetting('boldHighlights', !settings.boldHighlights) },
                { label: `${settings.focus?.studio ? '✓ ' : ''}Focus mode (Ctrl+.)`, onClick: () => repo.setSetting('focus', { ...(settings.focus ?? {}), studio: !settings.focus?.studio }) },
              ],
              'Edit',
            )
          }
        >
          Edit
        </button>
        <button role="menuitem" onClick={() => open('help')}>
          Help
        </button>
      </div>
      <div className="toolbar" role="toolbar" aria-label="Formatting">
        <button className="btn btn--small" onClick={undo} aria-label="Undo" disabled={history.current.at <= 0}>
          <Icon name="undo" />
        </button>
        <button className="btn btn--small" onClick={redo} aria-label="Redo" disabled={history.current.at >= history.current.stack.length - 1}>
          <Icon name="redo" />
        </button>
        <button className="btn btn--small" onMouseDown={(e) => (e.preventDefault(), formatCmd('bold'))} aria-label="Bold" style={{ fontWeight: 'bold' }}>
          B
        </button>
        <button className="btn btn--small" onMouseDown={(e) => (e.preventDefault(), formatCmd('underline'))} aria-label="Underline" style={{ textDecoration: 'underline' }}>
          U
        </button>
        <button className="btn btn--small" onMouseDown={(e) => (e.preventDefault(), formatCmd('italic'))} aria-label="Italic" style={{ fontStyle: 'italic' }}>
          I
        </button>
        <button className="btn btn--small" onMouseDown={(e) => (e.preventDefault(), highlightSelection())} aria-label="Highlight (green marker)" data-testid="highlight-tool">
          <span className="hl">ab</span> Marker
        </button>
        <button className="btn btn--small" onClick={(e) => menuFromElement(e.currentTarget, addMenu(addBlock), 'Add block')}>
          + Block ▾
        </button>
        <button
          className="btn btn--small"
          onClick={() => {
            const nl: Lesson = { id: nextLessonId(pack), title: `Lesson ${pack.lessons.length + 1}`, keyTerms: [], blocks: [{ type: 'p', text: '' }] };
            commit({ ...pack, lessons: [...pack.lessons, nl] });
            setSel({ lessonId: nl.id, block: 0, row: null });
          }}
        >
          + Lesson
        </button>
        <button
          className="btn btn--small"
          onClick={(e) =>
            menuFromElement(
              e.currentTarget,
              [
                { label: 'Export .reviewpack.json', onClick: async () => (await save(), exportPack(latest.current!, 'json')), testId: 'export-json' },
                { label: 'Export .docx (Word)', onClick: async () => (await save(), exportPack(latest.current!, 'docx')), testId: 'export-docx' },
                { label: 'Export Quizlet .tsv', onClick: async () => (await save(), exportPack(latest.current!, 'tsv')), testId: 'export-tsv' },
              ],
              'Export',
            )
          }
          data-testid="export-menu"
        >
          Export ▾
        </button>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(([t, l]) => (
          <button key={t} role="tab" className="tab" aria-selected={shown === t} onClick={() => setTab(t)} data-testid={`studio-tab-${t}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="winbody tabpanel studio" style={{ padding: 4 }}>
        {shown === 'edit' && !phone && (
          <div className="studio-3">
            {outline}
            {editor}
            {inspector}
          </div>
        )}
        {shown === 'edit' && phone && editor}
        {shown === 'outline' && outline}
        {shown === 'inspect' && inspector}
        {shown === 'cards' && <CardsPanel pack={pack} lesson={lesson} setCards={setCards} editCard={editCard} />}
        {shown === 'checks' && (
          <ChecksPanel
            problems={problems}
            onFix={(p) => {
              setSel({ lessonId: p.lessonId, block: p.blockIndex ?? null, row: null });
              setTab(p.cardId || p.kind === 'few-cards' ? 'cards' : p.kind === 'no-key-terms' ? 'pack' : 'edit');
            }}
          />
        )}
        {shown === 'pack' && <PackPanel pack={pack} item={item} commit={commit} save={save} setSel={(l) => setSel({ lessonId: l, block: null, row: null })} />}
      </div>
      <div className="statusbar">
        <span>
          {pack.lessons.length} lessons · {pack.cards.length} cards
        </span>
        <span data-testid="studio-status">{status}</span>
      </div>
    </div>
  );
}

function addMenu(add: (t: Block['type']) => void) {
  return (['h2', 'p', 'note', 'list', 'defs', 'table', 'image', 'side', 'row'] as Block['type'][]).map((t) => ({ label: TYPE_LABEL[t], onClick: () => add(t), testId: `add-${t}` }));
}

function HlText({ text, hl }: { text: string; hl: string[] }): ReactElement {
  return (
    <>
      {highlightSegments(stripMarkup(text), hl).map((s, i) =>
        s.hl ? (
          <mark key={i} className="hl">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

function LinkedCard({ pack, lesson, row }: { pack: ReviewPack; lesson: Lesson; row: { term: string; def: Block[] } }): ReactElement {
  const c = linkCard(row.term, blocksText(row.def), pack.cards.filter((x) => x.lesson === lesson.id));
  if (!c) return <p className="muted">No card for this definition yet (Cards tab → Make cards).</p>;
  const hl = resolveHighlights(c).hl;
  return (
    <fieldset className="group" data-testid="linked-card">
      <legend>Linked card</legend>
      <div className="page" style={{ padding: 6 }}>
        <strong>{stripMarkup(c.term)}</strong>: <HlText text={c.prompt} hl={hl} />
      </div>
      <div className="muted" style={{ marginTop: 4 }}>
        Green words: {hl.length ? hl.join(' · ') : 'none (select words and press Marker)'}
      </div>
    </fieldset>
  );
}

function CardsPanel({
  pack,
  lesson,
  setCards,
  editCard,
}: {
  pack: ReviewPack;
  lesson: Lesson;
  setCards: (c: Card[]) => void;
  editCard: (c: Card, p: Partial<Card>) => Card | undefined;
}): ReactElement {
  const cards = pack.cards.filter((c) => c.lesson === lesson.id);
  const [selId, setSelId] = useState<string | null>(cards[0]?.id ?? null);
  const [cloze, setCloze] = useState(false);
  const cur = cards.find((c) => c.id === selId);
  const hl = cur ? resolveHighlights(cur).hl : [];
  return (
    <div className="studio-cards">
      <div className="row" style={{ marginBottom: 4 }}>
        <strong className="grow">
          Cards in {lesson.title} ({cards.length})
        </strong>
        <label className="check">
          <input type="checkbox" checked={cloze} onChange={(e) => setCloze(e.target.checked)} /> also cloze cards from bold words
        </label>
        <button
          className="btn btn--small"
          data-testid="make-cards"
          onClick={() => {
            const made = makeCards(pack, lesson.id, { cloze });
            if (!made.length) return toast('Every definition already has a card.');
            setCards([...pack.cards, ...made]);
            toast(`Made ${made.length} card${made.length === 1 ? '' : 's'}.`);
          }}
        >
          Make cards from this lesson
        </button>
        <button
          className="btn btn--small"
          onClick={() => {
            const c: Card = { id: cardId('Q', 'Answer', `Question ${Date.now()}?`), lesson: lesson.id, kind: 'Q', term: 'Answer', prompt: 'Question?' };
            setCards([...pack.cards, c]);
            setSelId(c.id);
          }}
        >
          + Card
        </button>
      </div>
      <div className="studio-cards__grid">
        <div className="listview" role="listbox" aria-label="Cards">
          {cards.map((c) => (
            <div
              key={c.id}
              role="option"
              aria-selected={c.id === selId}
              tabIndex={0}
              className={`sel-row${c.id === selId ? ' is-sel' : ''}`}
              style={{ padding: '4px 6px', cursor: 'pointer', borderBottom: '1px solid var(--rule)' }}
              onClick={() => setSelId(c.id)}
              onKeyDown={(e) => e.key === 'Enter' && setSelId(c.id)}
              data-testid={`studio-card-${stripMarkup(c.term)}`}
            >
              <strong>{stripMarkup(c.term)}</strong> <span className="muted">({c.kind})</span>
              <div style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stripMarkup(c.prompt)}</div>
            </div>
          ))}
          {!cards.length && <p style={{ padding: 8 }}>No cards yet. Press &quot;Make cards from this lesson&quot;.</p>}
        </div>
        {cur && (
          <div className="stack" key={cur.id}>
            <div className="formgrid">
              <label>Type:</label>
              <Select value={cur.kind} onChange={(v) => editCard(cur, { kind: v as CardKind })} label="Card type">
                <option value="D">D: definition</option>
                <option value="Q">Q: question</option>
              </Select>
              <label htmlFor="sc-term">Answer (term):</label>
              <input id="sc-term" className="field" value={cur.term} onChange={(e) => (setSelId(editCard(cur, { term: e.target.value })?.id ?? cur.id))} />
              <label htmlFor="sc-prompt">{cur.kind === 'Q' ? 'Question:' : 'Definition:'}</label>
              <textarea id="sc-prompt" className="textarea" style={{ minHeight: 70 }} value={cur.prompt} onChange={(e) => setSelId(editCard(cur, { prompt: e.target.value })?.id ?? cur.id)} />
              <label htmlFor="sc-alts">Also accept:</label>
              <input
                id="sc-alts"
                className="field"
                defaultValue={(cur.alts ?? []).join('; ')}
                onBlur={(e) => {
                  const clean = e.target.value.split(';').map((a) => a.trim()).filter(Boolean);
                  e.target.value = clean.join('; '); // no empty "; ;" left in the box
                  editCard(cur, { alts: clean });
                }}
                placeholder="separate with ;"
              />
            </div>
            <fieldset className="group">
              <legend>Green words (what Learn blanks out)</legend>
              <div className="page" style={{ padding: 6 }} data-testid="card-hl-preview">
                <HlText text={`${cur.term} — ${cur.prompt}`} hl={hl} />
              </div>
              <div className="row" style={{ marginTop: 4 }}>
                {hl.map((h) => (
                  <button key={h} className="btn btn--small" onClick={() => editCard(cur, { highlights: hl.filter((x) => x !== h) })} aria-label={`Remove green word ${h}`}>
                    <span className="hl">{h}</span> ×
                  </button>
                ))}
                <button
                  className="btn btn--small"
                  onClick={async () => {
                    const w = await promptBox('Add a green word', 'Word or phrase (1–4 words) from the term or definition:');
                    if (w) {
                      const next = filterHighlights([...hl, w], cur);
                      if (next.length === hl.length) toast(`"${w}" isn't in this card's text.`);
                      editCard(cur, { highlights: next });
                    }
                  }}
                >
                  + Green word
                </button>
              </div>
            </fieldset>
            <div className="row">
              <span className="grow" />
              <button
                className="btn btn--small"
                onClick={async () => {
                  if (await confirmBox('Delete card', `Delete the card "${stripMarkup(cur.term)}"?`, 'Delete', 'Cancel', 'warning')) {
                    setCards(pack.cards.filter((c) => c.id !== cur.id));
                    setSelId(null);
                  }
                }}
              >
                Delete card
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ChecksPanel({ problems, onFix }: { problems: Problem[]; onFix: (p: Problem) => void }): ReactElement {
  if (!problems.length) return <p data-testid="checks-ok">✓ No problems found.</p>;
  return (
    <div className="listview" role="list" aria-label="Problems">
      {problems.map((p, i) => (
        <div key={i} role="listitem" className="row" style={{ padding: '4px 6px', borderBottom: '1px solid var(--rule)', flexWrap: 'nowrap' }}>
          <Icon name="warning" />
          <span className="grow">{p.message}</span>
          <button className="btn btn--small" onClick={() => onFix(p)}>
            Fix
          </button>
        </div>
      ))}
    </div>
  );
}

function PackPanel({ pack, item, commit, save, setSel }: { pack: ReviewPack; item: Item; commit: (p: ReviewPack) => void; save: () => Promise<void>; setSel: (lessonId: string) => void }): ReactElement {
  const [chip, setChip] = useState<Record<string, string>>({});
  const exam = useMemo(() => item.examDate ?? '', [item]);
  const setL = (l: Lesson) => commit({ ...pack, lessons: pack.lessons.map((x) => (x.id === l.id ? l : x)) });
  return (
    <div className="stack" style={{ overflow: 'auto' }}>
      <div className="formgrid">
        <label htmlFor="pp-title">Title:</label>
        <input id="pp-title" className="field" value={pack.title} onChange={(e) => commit({ ...pack, title: e.target.value })} />
        <label htmlFor="pp-subject">Subject:</label>
        <input id="pp-subject" className="field" value={pack.subject} onChange={(e) => commit({ ...pack, subject: e.target.value })} />
        <label>Pack id:</label>
        <span className="row">
          <code>{pack.id}</code>
          <button
            className="btn btn--small"
            onClick={async () => {
              await save();
              const copy = { ...pack, id: `${slugify(pack.title)}-${Date.now().toString(36).slice(-4)}`, title: `${pack.title} (copy)` };
              const r = await repo.savePack(copy, 'new', { kind: 'pack', parentId: item.parentId });
              open('studio', { id: r.id });
            }}
          >
            Duplicate as new pack
          </button>
        </span>
        <label htmlFor="pp-exam">Exam date:</label>
        <span className="row">
          <input id="pp-exam" className="field" type="date" defaultValue={exam} onChange={(e) => repo.updateItem(item.id, { examDate: e.target.value || undefined })} />
        </span>
      </div>
      <fieldset className="group">
        <legend>Lessons</legend>
        {pack.lessons.map((l, i) => (
          <div key={l.id} className="stack" style={{ borderBottom: '1px solid var(--rule)', paddingBottom: 6 }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="field grow" value={l.title} onChange={(e) => setL({ ...l, title: e.target.value })} aria-label={`Lesson ${i + 1} title`} />
              <button
                className="btn btn--small"
                disabled={i === 0}
                onClick={() => {
                  const ls = [...pack.lessons];
                  [ls[i - 1], ls[i]] = [ls[i], ls[i - 1]];
                  commit({ ...pack, lessons: ls });
                }}
                aria-label="Move lesson up"
              >
                ↑
              </button>
              <button className="btn btn--small" onClick={() => setSel(l.id)}>
                Open
              </button>
              <button
                className="btn btn--small"
                disabled={pack.lessons.length === 1}
                onClick={async () => {
                  if (!(await confirmBox('Delete lesson', `Move the lesson '${l.title}' and its cards to the Recycle Bin?`, 'Yes', 'No', 'warning'))) return;
                  await save();
                  await repo.deleteLesson(item.id, l.id);
                  const fresh = await repo.getPackRow(item.id);
                  if (fresh) commit(fresh.data);
                }}
              >
                Delete
              </button>
            </div>
            <div className="row" aria-label="Key terms">
              <span className="muted">Key terms:</span>
              {l.keyTerms.map((k) => (
                <button key={k} className="btn btn--small" onClick={() => setL({ ...l, keyTerms: l.keyTerms.filter((x) => x !== k) })} aria-label={`Remove key term ${k}`}>
                  {k} ×
                </button>
              ))}
              <input
                className="field"
                style={{ width: 140 }}
                placeholder="add a key term"
                value={chip[l.id] ?? ''}
                onChange={(e) => setChip({ ...chip, [l.id]: e.target.value })}
                onKeyDown={(e) => {
                  const v = (chip[l.id] ?? '').trim();
                  if (e.key === 'Enter' && v) {
                    setL({ ...l, keyTerms: [...l.keyTerms, v] });
                    setChip({ ...chip, [l.id]: '' });
                  }
                }}
                aria-label={`Add key term to ${l.title}`}
              />
            </div>
          </div>
        ))}
      </fieldset>
    </div>
  );
}
