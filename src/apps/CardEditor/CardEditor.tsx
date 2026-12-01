import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';
import { useLive } from '../shared/hooks';
import type { Card, CardEdit, CardState } from '../../types';
import { stripMarkup } from '../../core/markup';
import { normalize } from '../../core/normalize';
import { cardId } from '../../core/ids';
import { highlightSegments, removeInside, toggleHighlight } from '../../core/highlights';
import { cardHighlights } from '../shared/cardHighlights';
import { confirmBox, customBox, toast } from '../../os/Dialog';
import { Select } from '../shared/Bits';
import { localDate, prettyDate } from '../../core/dates';
import { open } from '../../os/wm';
import { menuFromElement, openMenu } from '../../os/ContextMenu';
import { mastery } from '../../core/scheduler';
import { buildPassage, chooseBlanks } from '../../core/defcards';

const DUE_TIP = "Spaced repetition: the app brings this card back when you're about to forget it. You can still practise it any time.";
const LEVEL_NAME = { new: 'New', learning: 'Learning', mastered: 'Mastered' } as const;
const LEVEL_TIP = {
  new: "New: you haven't studied this card yet.",
  learning: "Learning: you've seen it; it comes back soon so it sticks.",
  mastered: "Mastered: you've recalled it over spaced days. It still comes back now and then so you keep it.",
} as const;

/** How the card looks in Definition (Gizmo) style. */
function StylePreview({ card, hl }: { card: Card; hl: string[] }): ReactElement {
  if (!hl.length)
    return (
      <p className="muted" style={{ margin: '4px 0' }}>
        Card style preview: no green words yet, so this card uses Term style (definition shown, type the term).
      </p>
    );
  const p = buildPassage(card, hl, chooseBlanks(hl, 0, 0));
  return (
    <fieldset className="group" style={{ flex: 'none' }} data-testid="style-preview">
      <legend>Card style preview (Definition)</legend>
      <div className="page" style={{ padding: 8 }}>
        {p.label && <div className="defcard__label">{p.label.replace(/\[(\d+)\] ____/g, '[$1] ______')}</div>}
        <div>{p.text.replace(/\[(\d+)\] ____/g, '[$1] ______')}</div>
      </div>
    </fieldset>
  );
}

/** One card in the feed: select words to make them green (no row to pick first), ⋮ for the rest. */
function FeedCard({ packId, card, hl, starred, selected, onSelect }: { packId: string; card: Card; hl: string[]; starred: boolean; selected: boolean; onSelect: () => void }): ReactElement {
  const [editing, setEditing] = useState(false);
  // a tap shows its result at once; the saved list replaces it a moment later
  const [local, setLocal] = useState<string[] | null>(null);
  const savedKey = hl.join('\u0001');
  useEffect(() => setLocal(null), [savedKey]);
  const shown = local ?? hl;
  // the latest list, so fast taps build on each other instead of on a stale render
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const justSelected = useRef(false);
  const [term, setTerm] = useState(card.term);
  const [prompt, setPrompt] = useState(card.prompt);
  const clean = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const toggle = (raw: string) => {
    const phrase = clean(raw.replace(/\s+/g, ' ').trim());
    if (phrase && phrase.split(' ').length <= 4) {
      const next = toggleHighlight(shownRef.current, phrase);
      shownRef.current = next;
      setLocal(next);
      void repo.toggleGreen(packId, card.id, phrase, hl);
    }
  };
  const unMark = (text: string) => {
    const next = removeInside(shownRef.current, text);
    shownRef.current = next;
    setLocal(next);
    void repo.unGreen(packId, card.id, text, hl);
  };
  const saveText = async () => {
    await repo.editCard(packId, card.id, { term: term.trim(), prompt: prompt.trim() });
    setEditing(false);
  };
  const cancelText = () => {
    setTerm(card.term);
    setPrompt(card.prompt);
    setEditing(false);
  };
  const editKeys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), cancelText());
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), e.stopPropagation(), void saveText());
  };
  const fromSelection = () => {
    const sel = window.getSelection();
    const t = sel?.toString() ?? '';
    if (!t.trim()) return;
    sel?.removeAllRanges();
    // the click that ends this drag must not also toggle the last word
    justSelected.current = true;
    window.setTimeout(() => (justSelected.current = false), 0);
    toggle(t);
  };
  const show = (text: string) =>
    highlightSegments(stripMarkup(text), shown).map((x, i) =>
      x.hl ? (
        <mark
          key={i}
          className="hl"
          role="button"
          title="Tap to remove (or right-click)"
          onContextMenu={(e) => {
            e.preventDefault();
            openMenu(
              e.clientX,
              e.clientY,
              [
                { label: 'Remove this green word', onClick: () => unMark(x.text) },
                { label: 'Remove all green words on this card', onClick: () => ((shownRef.current = []), setLocal([]), void repo.editCard(packId, card.id, { highlights: [] })) },
              ],
              'Green word',
            );
          }}
          onClick={() => {
            if (justSelected.current || window.getSelection()?.toString().trim()) return;
            unMark(x.text);
          }}
        >
          {x.text}
        </mark>
      ) : (
        <span key={i}>
          {x.text.split(/(\s+)/).map((w, k) => (
            <span key={k} className="feedword" onClick={() => w.trim() && !justSelected.current && !window.getSelection()?.toString().trim() && toggle(w)}>
              {w}
            </span>
          ))}
        </span>
      ),
    );
  return (
    <div className={`feedcard${selected ? ' is-sel' : ''}`} onClick={onSelect} data-testid={`feed-${stripMarkup(card.term) || card.id}`}>
      <div className="feedcard__top">
        {editing ? (
          <input className="field grow" value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={editKeys} aria-label="Term" />
        ) : (
          <strong className="grow feedcard__term" onMouseUp={fromSelection} onTouchEnd={() => window.setTimeout(fromSelection, 300)}>
            {stripMarkup(card.term) ? show(card.term) : <span className="muted">(definition only)</span>}
          </strong>
        )}
        <button className="btn btn--small" aria-pressed={starred} aria-label={starred ? 'Unstar card' : 'Star card'} title="Star this card" onClick={() => void repo.editCard(packId, card.id, { starred: !starred })} data-testid="star">
          <Icon name={starred ? 'star' : 'starOutline'} />
        </button>
        <button
          className="btn btn--small"
          aria-label="Card options"
          onClick={(e) =>
            menuFromElement(e.currentTarget, [
              { label: editing ? 'Save text' : 'Edit text', onClick: () => (editing ? void saveText() : setEditing(true)) },
              { label: 'Study this card', onClick: () => open('learn', { packId, cardIds: [card.id], autostart: true }) },
              { label: 'Auto-pick green words', onClick: () => (setLocal(null), void repo.editCard(packId, card.id, { highlights: undefined })) },
              { label: 'Remove all green words', onClick: () => ((shownRef.current = []), setLocal([]), void repo.editCard(packId, card.id, { highlights: [] })) },
              { sep: true },
              { label: 'Delete', onClick: () => void repo.deleteCard(packId, card.id) },
            ], 'Card')
          }
        >
          <Icon name="more" />
        </button>
      </div>
      {editing ? (
        <div onClick={(e) => e.stopPropagation()}>
          <textarea className="field" style={{ width: '100%', minHeight: 70 }} value={prompt} autoFocus onChange={(e) => setPrompt(e.target.value)} onKeyDown={editKeys} aria-label="Text" />
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            <button className="btn btn--small" onClick={() => void saveText()} data-testid="feed-save">Save</button>
            <button className="btn btn--small" onClick={cancelText} data-testid="feed-cancel">Cancel</button>
            <span className="muted">Ctrl+Enter saves · Esc cancels</span>
          </div>
        </div>
      ) : (
        <p className="feedcard__text" onMouseUp={fromSelection} onTouchEnd={() => window.setTimeout(fromSelection, 300)}>
          {show(card.prompt)}
        </p>
      )}
    </div>
  );
}

type Col = 'lesson' | 'term' | 'prompt' | 'kind' | 'box' | 'due';

export function CardEditor(): ReactElement {
  const win = useWin();
  const packId = (win.props.packId ?? win.props.id) as string; // opened alone, or as a tab of the Editor
  const embedded = win.props.packId === undefined && win.props.id !== undefined;
  const data = useLive(async () => ({ pack: await repo.getPack(packId), states: await repo.statesFor(packId), edits: await repo.editsFor(packId) }), [packId]);
  const [q, setQ] = useState('');
  const [lessonF, setLessonF] = useState('');
  const [sort, setSort] = useState<{ col: Col; dir: 1 | -1 }>({ col: 'lesson', dir: 1 });
  const [sel, setSel] = useState<string | null>((win.props.cardId as string) ?? null);
  const [feed, setFeed] = useState(true);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; col: 'term' | 'prompt' } | null>(null);
  const pack = data?.pack;
  useEffect(() => {
    if (pack && !embedded) win.setTitle(`Cards - ${pack.title}`);
  }, [pack?.title]);
  useEffect(() => {
    if (win.props.cardId) setSel(win.props.cardId as string);
  }, [win.props.cardId]);
  const lessonTitle = new Map((pack?.data.lessons ?? []).map((l, i) => [l.id, `${i + 1}. ${l.title}`]));
  const order = new Map((pack?.data.lessons ?? []).map((l, i) => [l.id, i]));
  const rows = useMemo(() => {
    if (!pack || !data) return [];
    const nq = normalize(q);
    const list = pack.data.cards.filter((c) => (!lessonF || c.lesson === lessonF) && (!nq || normalize(`${c.term} ${c.prompt} ${(c.alts ?? []).join(' ')}`).includes(nq)));
    const st = (c: Card): CardState | undefined => data.states.get(c.id);
    const val = (c: Card): string | number => {
      switch (sort.col) {
        case 'lesson':
          return order.get(c.lesson) ?? 0;
        case 'term':
          return normalize(c.term);
        case 'prompt':
          return normalize(c.prompt);
        case 'kind':
          return c.kind;
        case 'box':
          return st(c)?.box ?? 0;
        case 'due':
          return st(c)?.box ? st(c)!.due : '9999';
      }
    };
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [pack, data, q, lessonF, sort]);
  if (!data) return <div className="winbody winbody--pad">Loading…</div>;
  if (!pack) return <div className="winbody winbody--pad">This pack was deleted.</div>;
  const card = pack.data.cards.find((c) => c.id === sel);
  const edit = data.edits.find((e) => e.cardId === sel);
  const today = localDate();

  const addCard = async () => {
    const r = await customBox('Add card', (done) => <AddCard lessons={pack.data.lessons} done={done} />);
    if (!r) return;
    const v = JSON.parse(r) as { lesson: string; term: string; prompt: string; kind: 'D' | 'Q' };
    const c: Card = { id: cardId(v.kind, v.term, v.prompt), lesson: v.lesson, kind: v.kind, term: v.term, prompt: v.prompt };
    await repo.addCard(packId, c);
    setSel(c.id);
  };
  const delCard = async () => {
    if (!card) return;
    if (!(await confirmBox('Delete card', `Move the card '${stripMarkup(card.term)}' to the Recycle Bin?`, 'Yes', 'No', 'warning'))) return;
    await repo.deleteCard(packId, card.id);
    setSel(null);
  };
  const head = (col: Col, label: string, title?: string) => (
    <th title={title} onClick={() => setSort((s) => ({ col, dir: s.col === col ? (-s.dir as 1 | -1) : 1 }))}>
      {label}
      {sort.col === col ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
    </th>
  );
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Card Editor">
        <button className="btn btn--small" onClick={addCard}>
          Add card
        </button>
        <button
          className="btn btn--small"
          disabled={!data.edits.some((e) => e.starred)}
          onClick={() => open('learn', { packId, cardIds: data.edits.filter((e) => e.starred).map((e) => e.cardId), autostart: true })}
          data-testid="study-starred"
        >
          Study starred ★{data.edits.filter((e) => e.starred).length || ''}
        </button>
        <button className="btn btn--small" aria-pressed={feed} onClick={() => setFeed((v) => !v)} data-testid="feed-toggle">
          {feed ? 'Table view' : 'Cards view'}
        </button>
        <button
          className="btn btn--small"
          disabled={!checked.size && !card}
          onClick={() => open('learn', { packId, cardIds: checked.size ? [...checked] : [card!.id], autostart: true })}
          data-testid="study-these"
          title="Practise these cards now (early practice never hurts your schedule)"
        >
          Study {checked.size ? `these ${checked.size}` : 'this'} now
        </button>
        {!embedded && (
          <button className="btn btn--small" onClick={() => open('quickadd', { id: packId })}>
            Edit in the Editor
          </button>
        )}
        <button className="btn btn--small" disabled={!card} onClick={delCard}>
          Delete card
        </button>
        <input className="field" placeholder="Filter cards" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter cards" style={{ width: 160 }} />
        <Select value={lessonF} onChange={setLessonF} label="Lesson filter">
          <option value="">All lessons</option>
          {pack.data.lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </Select>
      </div>
      <div className="winbody" style={{ gap: 4 }}>
        {feed && (
          <div className="page-scroll" style={{ flex: '1 1 auto' }} data-testid="card-feed">
            <div className="page-inner" style={{ maxWidth: 'none' }}>
              <p className="muted" style={{ margin: '0 0 6px' }}>Select words to make them green (tap a green word to remove it). These are the words Learn and Cover hide.</p>
              {rows.map((c) => (
                <FeedCard key={c.id} packId={packId} card={c} hl={cardHighlights(pack.data, c, data.edits.find((e) => e.cardId === c.id))} starred={!!data.edits.find((e) => e.cardId === c.id)?.starred} selected={sel === c.id} onSelect={() => setSel(c.id)} />
              ))}
            </div>
          </div>
        )}
        <div className="listview" style={{ flex: '1 1 55%', minHeight: 120, display: feed ? 'none' : undefined }}>
          <table className="details">
            <thead>
              <tr>
                <th aria-label="Select" />
                {head('lesson', 'Lesson')}
                {head('term', 'Term')}
                {head('prompt', 'Prompt')}
                {head('kind', 'Type')}
                {head('box', 'Level', "New: not studied yet. Learning: seen, still settling. Mastered: you've recalled it over spaced days.")}
                {head('due', 'Next review', DUE_TIP)}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const st = data.states.get(c.id);
                return (
                  <tr key={c.id} className={sel === c.id ? 'is-sel' : ''} onClick={() => setSel(c.id)} data-testid={`card-${stripMarkup(c.term)}`}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${stripMarkup(c.term)}`}
                        checked={checked.has(c.id)}
                        onChange={(e) => {
                          const next = new Set(checked);
                          if (e.target.checked) next.add(c.id);
                          else next.delete(c.id);
                          setChecked(next);
                        }}
                      />
                    </td>
                    <td>{lessonTitle.get(c.lesson)}</td>
                    {(['term', 'prompt'] as const).map((col) => (
                      <td key={col} onDoubleClick={() => setEditing({ id: c.id, col })} title="Double-click to edit">
                        {editing?.id === c.id && editing.col === col ? (
                          <CellInput
                            value={c[col]}
                            onDone={async (v) => {
                              setEditing(null);
                              if (v !== null && v.trim() && v !== c[col]) await repo.editCard(packId, c.id, { [col]: v.trim() });
                            }}
                          />
                        ) : (
                          stripMarkup(c[col])
                        )}
                      </td>
                    ))}
                    <td>{c.kind}</td>
                    <td title={LEVEL_TIP[mastery(st?.box ?? 0)]}>{LEVEL_NAME[mastery(st?.box ?? 0)]}</td>
                    <td title={DUE_TIP}>{st?.box ? (st.due <= today ? 'Next review: today' : `Next review: ${prettyDate(st.due, today)}`) : 'New: not studied yet'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!feed && card && <CardPanel key={card.id} packId={packId} card={card} edit={edit} highlights={cardHighlights(pack.data, card, edit)} />}
        {!feed && card && <StylePreview card={card} hl={cardHighlights(pack.data, card, edit)} />}
      </div>
      <div className="statusbar">
        <span>
          {rows.length} of {pack.data.cards.length} card{pack.data.cards.length === 1 ? '' : 's'}
        </span>
        <span>{feed ? 'Use ⋮ on a card to edit its text. Edits keep your progress.' : 'Double-click a term or prompt to edit. Edits keep your progress.'}</span>
      </div>
    </>
  );
}

function CellInput({ value, onDone }: { value: string; onDone: (v: string | null) => void }): ReactElement {
  const [v, setV] = useState(value);
  return (
    <input
      className="field"
      autoFocus
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(v);
        if (e.key === 'Escape') onDone(null);
      }}
      onBlur={() => onDone(v)}
      style={{ width: '100%', minWidth: 160 }}
      aria-label="Edit cell"
    />
  );
}

/** Prompt preview: click a word to toggle its green highlight, or drag across words for a phrase. */
function CardPanel({ packId, card, edit, highlights }: { packId: string; card: Card; edit?: CardEdit; highlights: string[] }): ReactElement {
  const [alts, setAlts] = useState((card.alts ?? []).join('; '));
  const text = stripMarkup(card.prompt);
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
  const segs = highlightSegments(text, highlights);
  const hlRanges: [number, number][] = [];
  let pos = 0;
  for (const s of segs) {
    if (s.hl) hlRanges.push([pos, pos + s.text.length]);
    pos += s.text.length;
  }
  const isHl = (i: number) => hlRanges.some(([a, b]) => i >= a && i < b);
  const clean = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  /** Select words (mouse or finger) and release: they become a green phrase. A plain tap on one word toggles it. */
  const finish = (k: number | null) => {
    const sel = window.getSelection();
    const picked = sel?.toString().replace(/\s+/g, ' ').trim() ?? '';
    const phrase = clean(picked || (k !== null ? words[k].w : ''));
    sel?.removeAllRanges();
    if (phrase && phrase.split(' ').length <= 4) void repo.toggleGreen(packId, card.id, phrase, highlights);
  };
  return (
    <fieldset className="group" style={{ flex: 'none' }}>
      <legend>
        Highlights for <strong>{stripMarkup(card.term)}</strong>
      </legend>
      <div className="page" style={{ padding: 8 }} data-testid="hl-preview" onMouseUp={() => window.getSelection()?.toString().trim() && finish(null)} onTouchEnd={() => window.setTimeout(() => window.getSelection()?.toString().trim() && finish(null), 300)}>
        {words.map((x, k) => (
          <span key={k}>
            <span
              className={isHl(x.i) ? 'hl' : undefined}
              style={{ cursor: 'pointer' }}
              onClick={() => !window.getSelection()?.toString().trim() && finish(k)}
              role="button"
              aria-pressed={isHl(x.i)}
            >
              {x.w}
            </span>{' '}
          </span>
        ))}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <span className="muted grow">Green words are what Learn blanks out. Tap a word to toggle, or select several words for a phrase.</span>
        {edit?.highlights !== undefined ? (
          <button className="btn btn--small" onClick={() => repo.editCard(packId, card.id, { highlights: undefined })}>
            Auto
          </button>
        ) : null}
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <label htmlFor="alts">Also accept:</label>
        <input id="alts" className="field grow" value={alts} placeholder="e.g. KKK; Katipunan (separate with ;)" onChange={(e) => setAlts(e.target.value)} />
        <button
          className="btn btn--small"
          onClick={async () => {
            const clean = alts.split(';').map((a) => a.trim()).filter(Boolean);
            setAlts(clean.join('; ')); // the box shows what was saved (no empty "; ;")
            await repo.editCard(packId, card.id, { alts: clean });
            toast('Saved.');
          }}
        >
          Save
        </button>
      </div>
    </fieldset>
  );
}

function AddCard({ lessons, done }: { lessons: { id: string; title: string }[]; done: (v: string) => void }): ReactElement {
  const [lesson, setLesson] = useState(lessons[0]?.id ?? '');
  const [term, setTerm] = useState('');
  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState<'D' | 'Q'>('D');
  return (
    <div className="stack">
      <div className="formgrid">
        <label>Lesson:</label>
        <Select value={lesson} onChange={setLesson} label="Lesson">
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </Select>
        <label>Type:</label>
        <span className="row">
          <label className="check">
            <input type="radio" checked={kind === 'D'} onChange={() => setKind('D')} /> Definition
          </label>
          <label className="check">
            <input type="radio" checked={kind === 'Q'} onChange={() => setKind('Q')} /> Question
          </label>
        </span>
        <label htmlFor="add-term">Answer (term):</label>
        <input id="add-term" className="field" value={term} onChange={(e) => setTerm(e.target.value)} />
        <label htmlFor="add-prompt">{kind === 'Q' ? 'Question:' : 'Definition:'}</label>
        <textarea id="add-prompt" className="textarea" style={{ minHeight: 80 }} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </div>
      <div className="row row--end">
        <button className="btn btn--default" disabled={!term.trim() || !prompt.trim()} onClick={() => done(JSON.stringify({ lesson, term: term.trim(), prompt: prompt.trim(), kind }))}>
          Add
        </button>
        <button className="btn" onClick={() => done('')}>
          Cancel
        </button>
      </div>
    </div>
  );
}
