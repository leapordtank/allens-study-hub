import { createContext, useContext, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useSettings } from '../apps/shared/hooks';
import { close, focus, minimize, moveResize, setProps, setTitle, titleOf, toggleMax, getWm, type Win } from './wm';
import { APPS } from './appMeta';
import { Icon } from './icons';
import { MaxGlyph, MinGlyph, XGlyph } from './Dialog';
import { openMenu } from './ContextMenu';

export interface WinApi {
  id: string;
  app: string;
  props: Record<string, unknown>;
  active: boolean;
  setTitle: (t: string) => void;
  setProps: (p: Record<string, unknown>) => void;
  close: () => void;
}
const WinCtx = createContext<WinApi | null>(null);
export function useWin(): WinApi {
  const c = useContext(WinCtx);
  if (!c) throw new Error('useWin outside a window');
  return c;
}

export function Window({ win, active, phone, children }: { win: Win; active: boolean; phone: boolean; children: ReactNode }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const max = phone || win.maximized;
  const settings = useSettings();
  const focusMode = !!settings.focus?.[win.app];
  const [peek, setPeek] = useState(false);
  const api: WinApi = {
    id: win.id,
    app: win.app,
    props: win.props,
    active,
    setTitle: (t) => setTitle(win.id, t),
    setProps: (p) => setProps(win.id, p),
    close: () => close(win.id),
  };

  const drag = (e: React.PointerEvent, mode: 'move' | 'r' | 'b' | 'l' | 'rb') => {
    if (max || e.button !== 0) return;
    if (mode === 'move' && (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    focus(win.id);
    const sx = e.clientX;
    const sy = e.clientY;
    const start = { x: win.x, y: win.y, w: win.w, h: win.h };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const vw = window.innerWidth;
    const vh = window.innerHeight - 30;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (mode === 'move') moveResize(win.id, { x: Math.max(-start.w + 80, Math.min(vw - 80, start.x + dx)), y: Math.max(0, Math.min(vh - 24, start.y + dy)) });
      else {
        const r: Partial<Win> = {};
        if (mode === 'r' || mode === 'rb') r.w = Math.max(320, start.w + dx);
        if (mode === 'b' || mode === 'rb') r.h = Math.max(240, start.h + dy);
        if (mode === 'l') {
          const w = Math.max(320, start.w - dx);
          r.w = w;
          r.x = start.x + (start.w - w);
        }
        moveResize(win.id, r);
      }
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const cur = getWm().wins.find((x) => x.id === win.id);
      if (cur) moveResize(win.id, { x: cur.x, y: cur.y, w: cur.w, h: cur.h }, true);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const title = titleOf(win);
  const switcher = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const others = getWm().wins.filter((w) => w.id !== win.id);
    openMenu(
      r.left,
      r.bottom,
      others.length ? others.map((w) => ({ label: titleOf(w), icon: APPS[w.app].icon, onClick: () => focus(w.id) })) : [{ label: 'No other windows', onClick: () => {}, disabled: true }],
      'Open windows',
    );
  };

  return (
    <div
      ref={ref}
      className={`win${active ? ' is-active' : ''}${max ? ' is-max' : ''}${win.minimized ? ' is-min' : ''}${focusMode ? ' is-focus' : ''}${peek ? ' is-peek' : ''}`}
      style={{ left: win.x, top: win.y, width: win.w, height: win.h, zIndex: 100 + win.z }}
      role="dialog"
      aria-label={title}
      data-app={win.app}
      onPointerDown={() => !active && focus(win.id)}
    >
      <div className="titlebar" onPointerDown={(e) => drag(e, 'move')} onDoubleClick={() => !phone && toggleMax(win.id)}>
        {phone && (
          <button className="tbtn" aria-label="Switch window" onClick={switcher}>
            ≡
          </button>
        )}
        <Icon name={APPS[win.app].icon} />
        <span className="titlebar__text">{title}</span>
        <button className="tbtn" aria-label="Minimize" onClick={() => minimize(win.id)}>
          <MinGlyph />
        </button>
        {!phone && (
          <button className="tbtn" aria-label={win.maximized ? 'Restore' : 'Maximize'} onClick={() => toggleMax(win.id)}>
            <MaxGlyph restore={win.maximized} />
          </button>
        )}
        <button className="tbtn" aria-label="Close" onClick={() => close(win.id)} style={{ marginLeft: 2 }}>
          <XGlyph />
        </button>
      </div>
      {focusMode && win.app !== 'learn' && (
        <button className="peek-handle" aria-label={peek ? 'Hide menus' : 'Show menus'} onClick={() => setPeek((x) => !x)} data-testid="peek">
          {peek ? '▴' : '▾'}
        </button>
      )}
      <WinCtx.Provider value={api}>{children}</WinCtx.Provider>
      {!max && (
        <>
          <div className="edge edge--r" onPointerDown={(e) => drag(e, 'r')} />
          <div className="edge edge--b" onPointerDown={(e) => drag(e, 'b')} />
          <div className="edge edge--l" onPointerDown={(e) => drag(e, 'l')} />
          <div className="grip" data-testid="resize-grip" onPointerDown={(e) => drag(e, 'rb')} />
        </>
      )}
    </div>
  );
}
