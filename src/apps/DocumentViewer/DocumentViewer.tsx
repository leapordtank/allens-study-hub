import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { Reviewer, type DefMark } from '../shared/Reviewer';
import { menuFromElement, type MenuItem } from '../../os/ContextMenu';
import { downloadBlob } from '../../db/backup';
import { blockText } from '../../core/blocks';
import { normalize } from '../../core/normalize';
import { exportItem, openProperties } from '../Library/actions';
import { Icon } from '../../os/icons';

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
  const scroller = useRef<HTMLDivElement>(null);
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
    if (pack) win.setTitle(`${cover ? 'Recite: ' : ''}${pack.title}`);
  }, [pack?.title, cover]);

  // scroll to a lesson / block (search results, Explain → Open in reviewer)
  useEffect(() => {
    if (!pack) return;
    const target = win.props.block as string | undefined;
    const lesson = win.props.lessonId as string | undefined;
    const el = target ? document.getElementById(target) : lesson ? document.getElementById(`lesson-${lesson}`) : null;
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
    document.querySelectorAll('.is-find').forEach((e) => e.classList.remove('is-find', 'is-target'));
    const el = hits[hit] ? document.getElementById(hits[hit]) : null;
    if (el && scroller.current?.contains(el)) {
      el.classList.add('is-find', 'is-target');
      el.scrollIntoView({ block: 'center' });
    }
  }, [hits, hit]);

  if (!data) return <div className="winbody winbody--pad">Loading…</div>;
  if (!pack || !data.item) return <div className="winbody winbody--pad">This document was deleted or isn&apos;t on this device.</div>;
  const lessons = lessonFilter && cover ? pack.data.lessons.filter((l) => l.id === lessonFilter) : pack.data.lessons;
  const shownLessons = lessons.length ? lessons : pack.data.lessons;

  const studyMenu = (): MenuItem[] => [
    { label: 'Learn', icon: 'learn', onClick: () => open('learn', { packId: id }) },
    { label: 'Blurt', icon: 'blurt', onClick: () => open('blurt', { packId: id }) },
    { label: 'Recite (cover mode)', icon: 'recite', onClick: () => setCover(true) },
    { label: 'Edit cards', icon: 'flashcards', onClick: () => open('cardeditor', { packId: id }) },
    { label: 'Edit in Pack Studio', icon: 'studio', onClick: () => open('studio', { id }) },
  ];
  const lessonMenu = (): MenuItem[] =>
    pack.data.lessons.map((l) => ({
      label: l.title,
      onClick: () => {
        const el = document.getElementById(`lesson-${l.id}`);
        if (el && scroller.current?.contains(el)) el.scrollIntoView({ block: 'start' });
        else win.setProps({ lessonId: l.id, jump: Date.now() });
      },
    }));
  const openOriginal = () => data.file && downloadBlob(data.file.name, data.file.blob);
  const onKey = (e: React.KeyboardEvent) => {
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
                { label: `${cover ? '✓ ' : ''}Cover mode`, onClick: () => setCover((c) => !c) },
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
          <Icon name="recite" /> Cover mode
        </button>
        <button className="btn btn--small" onClick={() => open('studio', { id })} data-testid="doc-edit">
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
      {cover && (
        <div className="row" style={{ padding: '0 2px 4px' }} role="toolbar" aria-label="Recite">
          <span className="grow" data-testid="recite-counts">
            {revealed.size} revealed · {got} got it · {missed} missed
          </span>
          <button
            className="btn btn--small"
            onClick={() => {
              setRevealed(new Set());
              setMarks({});
              setRound((r) => r + 1);
            }}
          >
            Reset covers
          </button>
        </div>
      )}
      <div className="page-scroll" ref={scroller}>
        <div className="page-inner" style={{ fontSize: `calc(var(--read-size) * ${zoom / 100})` }}>
          <Reviewer
            key={round}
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
          {pack.data.lessons.length} lesson{pack.data.lessons.length === 1 ? '' : 's'} · {pack.data.cards.length} cards
        </span>
        <span>{data.item.kind === 'document' ? 'Word document' : data.item.kind === 'flashcards' ? 'Flashcard set' : 'Review pack'}</span>
      </div>
    </div>
  );
}
