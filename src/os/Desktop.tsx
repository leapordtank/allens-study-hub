import { useEffect, useRef, useState, type ReactElement } from 'react';
import { open, openEditor, closeAll } from './wm';
import { Icon, KIND_ICON, type IconName } from './icons';
import { openMenu, useLongPress } from './ContextMenu';
import * as repo from '../db/repo';
import { useLive, usePhone, useSettings } from '../apps/shared/hooks';
import { openItem } from '../apps/shared/open';
import type { AppId } from './appMeta';

interface DIcon {
  id: string;
  label: string;
  icon: IconName;
  run: () => void;
  pinnedItemId?: string;
}

const GRID_X = 88;
const GRID_Y = 86;

function DesktopIcon({
  d,
  pos,
  selected,
  phone,
  onSelect,
  onMove,
}: {
  d: DIcon;
  pos: { x: number; y: number };
  selected: boolean;
  phone: boolean;
  onSelect: () => void;
  onMove: (x: number, y: number) => void;
}): ReactElement {
  const lp = useLongPress((x, y) => {
    onSelect();
    openMenu(
      x,
      y,
      [
        { label: 'Open', onClick: d.run },
        ...(d.pinnedItemId ? [{ label: 'Unpin from desktop', onClick: () => repo.updateItem(d.pinnedItemId!, { pinned: false }) }] : []),
      ],
      d.label,
    );
  });
  const dragging = useRef(false);
  const pointerDown = (e: React.PointerEvent) => {
    if (phone || e.button !== 0) return;
    onSelect();
    const sx = e.clientX;
    const sy = e.clientY;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    dragging.current = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 4) dragging.current = true;
      if (dragging.current) el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.style.transform = '';
      if (dragging.current) {
        const x = Math.max(0, Math.round((pos.x + ev.clientX - sx - 8) / GRID_X)) * GRID_X + 8;
        const y = Math.max(0, Math.round((pos.y + ev.clientY - sy - 8) / GRID_Y)) * GRID_Y + 8;
        onMove(x, y);
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  return (
    <button
      className={`dicon${selected ? ' is-sel' : ''}`}
      style={phone ? undefined : { left: pos.x, top: pos.y }}
      onPointerDown={pointerDown}
      onClick={() => (phone ? d.run() : onSelect())}
      onDoubleClick={() => !phone && d.run()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault(); // no extra click afterwards (it would select the icon again and pull focus back)
        d.run();
      }}
      aria-label={d.label}
      data-testid={`desk-${d.id}`}
      {...lp}
    >
      <Icon name={d.icon} size={32} />
      <span className="dicon__label">{d.label}</span>
    </button>
  );
}

export function Desktop(): ReactElement {
  const phone = usePhone();
  const s = useSettings();
  const binFull = useLive(async () => (await repo.binItems()).length > 0, []);
  const pinned = useLive(async () => (await repo.liveItems()).filter((i) => i.pinned), []);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    repo.getIconPositions().then(setPositions);
  }, []);

  const app = (id: AppId, label: string, icon: IconName, props: Record<string, unknown> = {}): DIcon => ({ id, label, icon, run: () => open(id, props) });
  const icons: DIcon[] = [
    app('today', 'Today', 'today'),
    app('library', 'My Library', 'library'),
    app('learn', 'Learn', 'learn'),
    { id: 'cover', label: 'Cover', icon: 'recite', run: () => open('library', { pick: 'recite' }) },
    { id: 'quickadd', label: 'Editor', icon: 'studio', run: () => openEditor() },
    app('timer', 'Timer', 'timer'),
    // the extras only show when Keep it simple is off
    ...(s.simple
      ? []
      : [app('import', 'Import', 'import'), app('bin', 'Recycle Bin', binFull ? 'binFull' : 'binEmpty')]),
    ...(pinned ?? []).map((it) => ({ id: 'pin-' + it.id, label: it.name, icon: KIND_ICON[it.kind], run: () => openItem(it), pinnedItemId: it.id })),
  ];
  const perCol = Math.max(1, Math.floor((window.innerHeight - 40) / GRID_Y));
  const posOf = (id: string, i: number) => positions[id] ?? { x: 8 + Math.floor(i / perCol) * GRID_X, y: 8 + (i % perCol) * GRID_Y };

  return (
    <div
      className="desktop"
      onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}
      onContextMenu={(e) => {
        if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('icons')) return;
        e.preventDefault();
        openMenu(e.clientX, e.clientY, [
          {
            label: 'Arrange icons',
            onClick: () => {
              setPositions({});
              repo.putIconPositions({});
            },
          },
          { sep: true },
          { label: 'Import files…', icon: 'import', onClick: () => open('import') },
          { label: 'Control Panel', icon: 'control', onClick: () => open('control') },
          { label: 'Close all windows', onClick: () => closeAll() },
        ]);
      }}
    >
      <div className={`icons${s.iconSize === 'small' ? ' icons--small' : ''}`} onPointerDown={(e) => e.target === e.currentTarget && setSel(null)}>
        {icons.map((d, i) => (
          <DesktopIcon
            key={d.id}
            d={d}
            pos={posOf(d.id, i)}
            selected={sel === d.id}
            phone={phone}
            onSelect={() => setSel(d.id)}
            onMove={(x, y) => {
              const next = { ...positions, [d.id]: { x, y } };
              icons.forEach((o, k) => {
                if (!next[o.id]) next[o.id] = posOf(o.id, k);
              });
              setPositions(next);
              repo.putIconPositions(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}
