// Classic pop-up menus: right-click / long-press context menus, menu-bar drop-downs, the Study menu.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { Icon, type IconName } from './icons';

export type MenuItem =
  | { sep: true }
  | { label: string; onClick: () => void; disabled?: boolean; keys?: string; icon?: IconName; testId?: string };

interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
  label: string;
  anchorBottom?: boolean;
  band?: string;
}

let menu: MenuState | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function openMenu(x: number, y: number, items: MenuItem[], label = 'Menu', anchorBottom = false, band?: string): void {
  menu = { x, y, items, label, anchorBottom, band };
  emit();
}
export function closeMenu(): void {
  if (!menu) return;
  menu = null;
  emit();
}
export function menuFromElement(el: HTMLElement, items: MenuItem[], label: string): void {
  const r = el.getBoundingClientRect();
  openMenu(r.left, r.bottom, items, label);
}

/** Long-press (phone) or right-click (laptop) opens a context menu. */
export function useLongPress(onMenu: (x: number, y: number) => void): {
  onContextMenu: (e: React.MouseEvent) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onTouchMove: () => void;
} {
  const t = useRef<number>();
  return {
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      onMenu(e.clientX, e.clientY);
    },
    onTouchStart: (e) => {
      const touch = e.touches[0];
      window.clearTimeout(t.current);
      t.current = window.setTimeout(() => onMenu(touch.clientX, touch.clientY), 550);
    },
    onTouchEnd: () => window.clearTimeout(t.current),
    onTouchMove: () => window.clearTimeout(t.current),
  };
}

export function MenuHost(): ReactElement | null {
  const m = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => menu,
  );
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!m || !ref.current) return setPos(null);
    const r = ref.current.getBoundingClientRect();
    const left = Math.max(0, Math.min(m.x, window.innerWidth - r.width - 2));
    let top = m.anchorBottom ? m.y - r.height : m.y;
    if (top + r.height > window.innerHeight - 2) top = Math.max(0, window.innerHeight - r.height - 2);
    setPos({ left, top: Math.max(0, top) });
    ref.current.querySelector<HTMLElement>('.menu__item:not(:disabled)')?.focus();
  }, [m]);
  useEffect(() => {
    if (!m) return;
    const down = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeMenu();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('.menu__item:not(:disabled)') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    setTimeout(() => {
      window.addEventListener('mousedown', down);
      window.addEventListener('touchstart', down);
    }, 0);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('touchstart', down);
      window.removeEventListener('keydown', key);
    };
  }, [m]);
  if (!m) return null;
  return (
    <div
      ref={ref}
      className={m.band ? 'menu startmenu' : 'menu'}
      role="menu"
      aria-label={m.label}
      style={pos ? { left: pos.left, top: pos.top } : { left: m.x, top: m.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {m.band && <div className="startmenu__band" aria-hidden>{m.band}</div>}
      <div className="startmenu__items">
      {m.items.map((it, i) =>
        'sep' in it ? (
          <div key={i} className="menu__sep" role="separator" />
        ) : (
          <button
            key={i}
            className="menu__item"
            role="menuitem"
            disabled={it.disabled}
            data-testid={it.testId}
            onClick={() => {
              closeMenu();
              it.onClick();
            }}
          >
            {it.icon ? <Icon name={it.icon} /> : <span style={{ width: 16 }} />}
            <span>{it.label}</span>
            {it.keys && <span className="menu__key">{it.keys}</span>}
          </button>
        ),
      )}
      </div>
    </div>
  );
}
