import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { Reviewer, type DefMark } from '../shared/Reviewer';
import { menuFromElement, openMenu, type MenuItem } from '../../os/ContextMenu';
import { downloadBlob } from '../../db/backup';
import { blockText } from '../../core/blocks';
import { normalize } from '../../core/normalize';
import { exportItem, openProperties } from '../Library/actions';
import { Icon } from '../../os/icons';
import { coverStats } from '../../core/cover';
import { filterHighlights, resolveHighlights } from '../../core/highlights';
import { cardId } from '../../core/ids';
import { isTermless } from '../../core/cardinfo';
import type { Card, CoverPref, CoverSide } from '../../types';

export function DocumentViewer(): ReactElement {
  const win = useWin();
  const settings = useSettings();
  const id = win.props.id as string;
  const data = useLive(async () => ({ pack: await repo.getPack(id), item: await repo.getItem(id), file: await repo.getFile(id) }), [id]);
  const [cover, setCover] = useState(!!win.props.cover);
  const [zoom, setZoom] = useState(100);
  const [find, setFind] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [hit, setHit] = useState(0);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [marks, setMarks] = useState<Record<string, DefMark>>({});
  const [round, setRound] = useState(0);
  const [revealAll, setRevealAll] = useState(false);
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // look things up inside THIS document window only (two open documents share the same ids)
  const byId = (x: string): HTMLElement | null => scroller.current?.querySelector<HTMLElement>(`[id="${x.replace(/"/g, '')}"]`) ?? null;
  // Ctrl + wheel and two-finger pinch zoom the document (same 60-200 % steps as the buttons)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const clamp = (z: number) => Math.max(60, Math.min(200, Math.round(z)));
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => clamp(z - Math.sign(e.deltaY) * 10));
    };
    let d0 = 0;
    let z0 = 100;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        d0 = dist(e.touches);
        setZoom((z) => ((z0 = z), z));
      }
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length === 2 && d0) {
        e.preventDefault();
        setZoom(clamp((z0 * dist(e.touches)) / d0));
      }
    };
    const end = () => (d0 = 0);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
    };
  }, [!!data?.pack]);
  const findRef = useRef<HTMLInputElement>(null);
  const pack = data?.pack;
  const lessonFilter = win.props.lessonId as string | undefined;

  useEffect(() => {
    if (win.props.cover !== undefined) setCover(!!win.props.cover);
  }, [win.props.cover]);
  useEffect(() => {
    if (pack) win.setTitle(`${cover ? 'Cover: ' : ''}${pack.title}`);
  }, [pack?.title, cover]);

  // scroll to a lesson / block (search results, Explain → Open in reviewer)
  useEffect(() => {
    if (!pack) return;
    const target = win.props.block as string | undefined;
    const lesson = win.props.lessonId as string | undefined;
    const el = target ? byId(target) : lesson ? byId(`lesson-${lesson}`) : null;
    if (!el || !scroller.current?.contains(el)) return;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('is-target');
    const t = window.setTimeout(() => el.classList.remove('is-target'), 2500);
    return () => window.clearTimeout(t);
  }, [pack, win.props.block, win.props.lessonId, win.props.jump]);

  const hits = useMemo(() => {
    const q = normalize(find);
    if (!pack || q.length < 2) return [];
    const out: string[] = [];
    for (const l of pack.data.lessons) l.blocks.forEach((b, i) => normalize(blockText(b)).includes(q) && out.push(`blk-${l.id}-${i}`));
    return out;
  }, [find, pack]);
  useEffect(() => {
    setHit(0);
  }, [find]);
  useEffect(() => {
    scroller.current?.querySelectorAll('.is-find').forEach((e) => e.classList.remove('is-find', 'is-target'));
    const el = hits[hit] ? byId(hits[hit]) : null;
    if (el && scroller.current?.contains(el)) {
      el.classList.add('is-find', 'is-target');
      el.scrollIntoView({ block: 'center' });
    }
  }, [hits, hit]);

  // Cover side / level are remembered per pack: terms for packs with terms, key words for definition-only packs
  const edits = useLive(() => repo.editsFor(id), [id]);
  const greensOf = useMemo(() => {
    const m = new Map((edits ?? []).filter((e) => e.highlights !== undefined).map((e) => [e.cardId, e.highlights!]));
    return (c: Card) => resolveHighlights(c, m.has(c.id) ? { highlights: m.get(c.id) } : undefined).hl;
  }, [edits]);
  const defaultSide: CoverSide = pack && (pack.data.studyStyle === 'defonly' || (pack.data.cards.length > 0 && pack.data.cards.every(isTermless))) ? 'keys' : 'terms';
  const pref: CoverPref = settings.cover?.[id] ?? { side: defaultSide, level: 1 };
  const setPref = (p: Partial<CoverPref>) => {
    setRevealed(new Set());
    setRevealAll(false);
    void repo.setSetting('cover', { ...(settings.cover ?? {}), [id]: { ...pref, ...p } });
  };
  const lessonsShown = pack ? (lessonFilter && cover ? pack.data.lessons.filter((l) => l.id === lessonFilter) : pack.data.lessons) : [];
  const stats = useMemo(() => (pack && cover ? coverStats(lessonsShown.length ? lessonsShown : pack.data.lessons, pack.data.cards, pref, greensOf) : null), [pack, cover, pref.side, pref.level, greensOf, lessonFilter]);

  if (!data) return <div className="winbody winbody--pad">Loading…</div>;
  if (!pack || !data.item) return <div className="winbody winbody--pad">This document was deleted or isn&apos;t on this device.</div>;
  const lessons = lessonFilter && cover ? pack.data.lessons.filter((l) => l.id === lessonFilter) : pack.data.lessons;
  const shownLessons = lessons.length ? lessons : pack.data.lessons;

  const studyMenu = (): MenuItem[] => [
    { label: 'Learn', icon: 'learn', onClick: () => open('learn', { packId: id }) },
    { label: 'Blurt', icon: 'blurt', onClick: () => open('blurt', { packId: id }) },
    { label: 'Cover', icon: 'recite', onClick: () => setCover(true) },
    { label: 'Edit cards', icon: 'flashcards', onClick: () => open('quickadd', { id, view: 'cards' }) },
    { label: 'Edit in Editor', icon: 'studio', onClick: () => open('quickadd', { id }) },
  ];
  const lessonMenu = (): MenuItem[] =>
    pack.data.lessons.map((l) => ({
      label: l.title,
      onClick: () => {
        const el = byId(`lesson-${l.id}`);
        if (el && scroller.current?.contains(el)) el.scrollIntoView({ block: 'start' });
        else win.setProps({ lessonId: l.id, jump: Date.now() });
      },
    }));
  const openOriginal = () => data.file && downloadBlob(data.file.name, data.file.blob);
  const defOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>('.rv-def__def') ?? null;
  const toggleGreen = async (el: HTMLElement, phrase: string) => {
    if (!pack) return;
    const text = el.dataset.defText ?? '';
    const term = el.dataset.defTerm ?? '';
    const ph = phrase.replace(/\s+/g, ' ').trim();
    if (!ph || ph.split(' ').length > 4) return;
    let card = pack.data.cards.find((c) => c.id === el.dataset.defCard);
    if (!card) {
      // no card yet: make one for this definition so the words can be hidden in Learn too
      const lesson = pack.data.lessons.find((l) => l.blocks.length)?.id ?? 'L1';
      card = { id: cardId('D', term, text), lesson, kind: 'D', term, prompt: text };
      await repo.addCard(id, card);
    }
    // only words found in this definition count (the term and its text), and quick taps never overwrite each other
    if (!filterHighlights([ph], { term, prompt: text }).length && !greensOf(card).some((h) => normalize(h) === normalize(ph))) return;
    await repo.toggleGreen(id, card.id, ph, greensOf(card));
  };
  const unGreenMark = async (el: HTMLElement, markText: string) => {
    const card = pack?.data.cards.find((c) => c.id === el.dataset.defCard);
    if (card) await repo.unGreen(id, card.id, markText, greensOf(card));
  };
  const onSelectUp = () => {
    const s = window.getSelection();
    const el = defOf(s?.anchorNode ?? null);
    if (!el || !s?.toString().trim() || cover) return setBubble(null);
    const r = s.getRangeAt(0).getBoundingClientRect();
    setBubble({ x: r.left + r.width / 2, y: r.top });
  };
  const nextChip = (): HTMLElement | null => scroller.current?.querySelector<HTMLElement>('button.chip, input.chip-input, button.cover') ?? null;
  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (cover && (e.key === ' ' || e.key === 'Enter') && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(t.tagName) && t.getAttribute('role') !== 'button') {
      const c = nextChip();
      if (c) {
        e.preventDefault();
        if (c instanceof HTMLInputElement) c.focus();
        else c.click();
        return;
      }
    }
    if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
      e.preventDefault();
      setFindOpen(true);
      setTimeout(() => findRef.current?.focus(), 0);
    }
  };
  const got = Object.values(marks).filter((m) => m === 'got').length;
  const missed = Object.values(marks).filter((m) => m === 'miss').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} onKeyDown={onKey}>
      <div className="menubar" role="menubar">
        <button
          role="menuitem"
          onClick={(e) =>
            menuFromElement(
              e.currentTarget,
              [
                { label: 'Open original', disabled: !data.file, onClick: openOriginal },
                { label: 'Export', onClick: () => exportItem(data.item!) },
                { label: 'Properties', onClick: () => openProperties(data.item!) },
                { sep: true },
                { label: 'Close', keys: 'Ctrl+W', onClick: win.close },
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
                { label: `${cover ? '✓ ' : ''}Cover`, onClick: () => setCover((c) => !c) },
                { label: 'Find…', keys: 'Ctrl+F', onClick: () => setFindOpen(true) },
                { label: 'Zoom in', onClick: () => setZoom((z) => Math.min(200, z + 10)) },
                { label: 'Zoom out', onClick: () => setZoom((z) => Math.max(60, z - 10)) },
                { label: 'Actual size', onClick: () => setZoom(100) },
                { sep: true },
                { label: `${settings.focus?.document ? '✓ ' : ''}Focus mode (Ctrl+.)`, onClick: () => repo.setSetting('focus', { ...(settings.focus ?? {}), document: !settings.focus?.document }) },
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
      <div className="toolbar" role="toolbar" aria-label="Document toolbar">
        <button className="btn btn--small" onClick={(e) => menuFromElement(e.currentTarget, studyMenu(), 'Study this')} data-testid="study-this">
          Study this ▾
        </button>
        <button className="btn btn--small" aria-pressed={cover} onClick={() => setCover((c) => !c)} data-testid="cover-mode">
          <Icon name="recite" /> Cover
        </button>
        <button className="btn btn--small" onClick={() => open('quickadd', { id })} data-testid="doc-edit">
          <Icon name="studio" /> Edit
        </button>
        <button className="btn btn--small" aria-pressed={findOpen} onClick={() => setFindOpen((f) => !f)}>
          Find
        </button>
        <span className="row" style={{ gap: 2 }}>
          <button className="btn btn--small" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(60, z - 10))}>
            −
          </button>
          <span style={{ minWidth: 40, textAlign: 'center' }}>{zoom}%</span>
          <button className="btn btn--small" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(200, z + 10))}>
            +
          </button>
        </span>
        <button className="btn btn--small" onClick={(e) => menuFromElement(e.currentTarget, lessonMenu(), 'Lessons')}>
          Lessons ▾
        </button>
        {data.file && (
          <button className="btn btn--small" onClick={openOriginal}>
            Open original
          </button>
        )}
      </div>
      {findOpen && (
        <div className="row" style={{ padding: '0 2px 4px' }}>
          <input
            ref={findRef}
            className="field grow"
            placeholder="Find in this document"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits.length) setHit((h) => (h + (e.shiftKey ? hits.length - 1 : 1)) % hits.length);
              if (e.key === 'Escape') setFindOpen(false);
            }}
            aria-label="Find"
            autoFocus
          />
          <span>{find.trim().length > 1 ? (hits.length ? `${hit + 1} of ${hits.length}` : 'Not found') : ''}</span>
          <button className="btn btn--small" disabled={!hits.length} onClick={() => setHit((h) => (h + hits.length - 1) % hits.length)} aria-label="Previous match">
            ▲
          </button>
          <button className="btn btn--small" disabled={!hits.length} onClick={() => setHit((h) => (h + 1) % hits.length)} aria-label="Next match">
            ▼
          </button>
        </div>
      )}
      {cover && stats && (
        <div className="cover-bar" role="toolbar" aria-label="Cover">
          <label>
            Cover:{' '}
            <select className="field" value={pref.side} onChange={(e) => setPref({ side: e.target.value as CoverSide })} data-testid="cover-side" aria-label="Cover side">
              <option value="terms">Terms</option>
              <option value="defs">Definitions</option>
              <option value="keys">Key words</option>
              <option value="both">Both</option>
            </select>
          </label>
          <label>
            Level:{' '}
            <select className="field" value={pref.level} onChange={(e) => setPref({ level: Number(e.target.value) as 1 | 2 | 3 })} data-testid="cover-level" aria-label="Cover level">
              <option value={1}>1 · Key words</option>
              <option value={2}>2 · Key words + auto</option>
              <option value={3}>3 · Everything</option>
            </select>
          </label>
          <label className="check" title="Type the hidden word to reveal it, instead of tapping">
            <input type="checkbox" checked={settings.coverType} onChange={(e) => void repo.setSetting('coverType', e.target.checked)} data-testid="cover-type" /> Type to reveal
          </label>
          <button className="btn btn--small" onClick={() => setRevealAll(true)} data-testid="reveal-all">
            Reveal all
          </button>
          <button
            className="btn btn--small"
            onClick={() => {
              setRevealAll(false);
              setRevealed(new Set());
              setMarks({});
              setRound((r) => r + 1);
            }}
            data-testid="recover-all"
          >
            Re-cover all
          </button>
          <button
            className="btn btn--small"
            onClick={() => {
              const c = nextChip();
              c?.scrollIntoView({ block: 'center', behavior: 'smooth' });
              c?.focus();
            }}
            data-testid="next-uncovered"
          >
            Next uncovered
          </button>
          {!pack?.data.cards.some((c) => greensOf(c).length) && pref.level < 3 && (
            <span className="muted" data-testid="cover-hint">
              No green words yet: select words to hide them, or choose Level 3.
            </span>
          )}
          <span className="grow" data-testid="recite-counts">
            Level {pref.level} · {revealAll ? stats.chips : Math.min(revealed.size, stats.chips)} of {stats.chips} revealed · {missed} marked missed
            {got ? ` · ${got} got it` : ''}
          </span>
          <span data-testid="cover-pct" title="Covered words ÷ body words on this page">
            Covering {stats.words ? Math.round((stats.covered / stats.words) * 100) : 0} % of this page
          </span>
        </div>
      )}
      <div
        className="page-scroll"
        ref={scroller}
        tabIndex={-1}
        style={{ outline: 'none' }}
        onContextMenu={(e) => {
          const m = (e.target as HTMLElement).closest('mark.hl');
          const el = m && defOf(m);
          if (!m || !el || cover) return;
          e.preventDefault();
          const card = pack?.data.cards.find((c) => c.id === el.dataset.defCard);
          if (!card) return;
          openMenu(
            e.clientX,
            e.clientY,
            [
              { label: 'Remove this green word', onClick: () => void unGreenMark(el, m.textContent ?? '') },
              { label: 'Remove all green words in this definition', onClick: () => void repo.editCard(id, card.id, { highlights: [] }) },
            ],
            'Green word',
          );
        }}
        onMouseUp={onSelectUp}
        onTouchEnd={() => window.setTimeout(onSelectUp, 300)}
        onClick={(e) => {
          const m = (e.target as HTMLElement).closest('mark.hl');
          const el = m && defOf(m);
          if (m && el && !cover && !window.getSelection()?.toString()) void unGreenMark(el, m.textContent ?? '');
        }}
      >
        <div className="page-inner" style={{ fontSize: `calc(var(--read-size) * ${zoom / 100})` }}>
          <Reviewer
            key={`${round}-${pref.side}-${pref.level}`}
            side={pref.side}
            level={pref.level}
            revealAll={revealAll}
            greensOf={greensOf}
            onUncover={(k) => setRevealed((s) => (s.delete(k), new Set(s)))}
            pack={pack.data}
            lessons={shownLessons}
            cover={cover}
            revealed={revealed}
            onReveal={(k) => {
              if (!revealed.size) shownLessons.forEach((l) => repo.touchRecite(id, l.id));
              setRevealed((s) => new Set(s).add(k));
            }}
            marks={marks}
            onMark={async (l, ref, ok) => {
              setMarks((m) => ({ ...m, [ref.key]: ok ? 'got' : 'miss' }));
              await repo.markRecite(id, l.id, ref.key, ok, ref.cardId);
              await repo.countStreak(1);
            }}
          />
        </div>
      </div>
      <div className="statusbar">
        <span>
          {pack.data.lessons.length} lesson{pack.data.lessons.length === 1 ? '' : 's'} · {pack.data.cards.length} card{pack.data.cards.length === 1 ? '' : 's'}
        </span>
        <span>{data.item.kind === 'document' ? 'Word document' : data.item.kind === 'flashcards' ? 'Flashcard set' : 'Review pack'}</span>
      </div>
      {bubble && (
        <button
          className="quick-bubble"
          style={{ left: bubble.x, top: bubble.y }}
          onMouseDown={(e) => e.preventDefault()}
          data-testid="doc-hide"
          onClick={() => {
            const sel = window.getSelection();
            const el = defOf(sel?.anchorNode ?? null);
            if (el && sel) void toggleGreen(el, sel.toString());
            sel?.removeAllRanges();
            setBubble(null);
          }}
        >
          Hide this (green)
        </button>
      )}
    </div>
  );
}
