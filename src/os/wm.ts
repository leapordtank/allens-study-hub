// Window manager store: open windows, positions, z-order, minimized/maximized. Persisted to IndexedDB.
import { useSyncExternalStore } from 'react';
import * as repo from '../db/repo';
import type { WinState } from '../db/schema';
import { APPS, type AppId } from './appMeta';
import { uuid } from '../core/ids';

export interface Win extends WinState {
  app: AppId;
  title?: string;
}

interface State {
  wins: Win[];
  active: string | null;
}

let state: State = { wins: [], active: null };
const subs = new Set<() => void>();
let sizes: Record<string, { w: number; h: number; x: number; y: number }> = {};
let saveTimer: number | undefined;

function emit(persist = true): void {
  subs.forEach((s) => s());
  if (persist) {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      repo.putSession(state.wins.map(({ title: _t, ...w }) => w)).catch(() => {});
    }, 250);
  }
}
function set(next: Partial<State>, persist = true): void {
  state = { ...state, ...next };
  emit(persist);
}

export function useWm(): State {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
  );
}
export const getWm = (): State => state;

export const isPhone = (): boolean => typeof window !== 'undefined' && window.innerWidth < 900;

const topZ = () => state.wins.reduce((m, w) => Math.max(m, w.z), 0);

/** The Editor: bring the one that is open to the front instead of piling up windows; none open = a new one. */
export function openEditor(props: Record<string, unknown> = {}): string {
  const ed = state.wins.filter((w) => w.app === 'quickadd').sort((a, b) => b.z - a.z)[0];
  if (!ed || props.id) return open('quickadd', props);
  set({ wins: state.wins.map((w) => (w.id === ed.id ? { ...w, minimized: false, z: topZ() + 1 } : w)), active: ed.id });
  return ed.id;
}

export function open(app: AppId, props: Record<string, unknown> = {}): string {
  const meta = APPS[app];
  const key = meta.key?.(props);
  if (key) {
    const existing = state.wins.find((w) => APPS[w.app].key?.(w.props) === key);
    if (existing) {
      set({
        wins: state.wins.map((w) => (w.id === existing.id ? { ...w, props: { ...w.props, ...props }, minimized: false, z: topZ() + 1 } : w)),
        active: existing.id,
      });
      return existing.id;
    }
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight - 30;
  const saved = sizes[app];
  const w = Math.min(saved?.w ?? meta.w, vw - 8);
  const h = Math.min(saved?.h ?? meta.h, vh - 8);
  const visible = state.wins.filter((x) => !x.minimized).length;
  let x = saved?.x ?? Math.max(4, Math.round((vw - w) / 2) - 60);
  let y = saved?.y ?? Math.max(4, Math.round((vh - h) / 2) - 40);
  x += (visible % 6) * 24;
  y += (visible % 6) * 24;
  x = Math.max(0, Math.min(x, vw - w));
  y = Math.max(0, Math.min(y, vh - h));
  const win: Win = { id: 'w-' + uuid(), app, props, x, y, w, h, z: topZ() + 1, minimized: false, maximized: false };
  set({ wins: [...state.wins, win], active: win.id });
  return win.id;
}

export function close(id: string): void {
  const wins = state.wins.filter((w) => w.id !== id);
  const next = [...wins].filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0];
  set({ wins, active: state.active === id ? next?.id ?? null : state.active });
}

export function closeAll(): void {
  set({ wins: [], active: null });
}

export function focus(id: string): void {
  const w = state.wins.find((x) => x.id === id);
  if (!w) return;
  if (state.active === id && w.z === topZ() && !w.minimized) return;
  set({ wins: state.wins.map((x) => (x.id === id ? { ...x, minimized: false, z: topZ() + 1 } : x)), active: id });
}

/** Show the desktop: every window goes to the taskbar (nothing is closed). */
export function minimizeAll(): void {
  set({ wins: state.wins.map((x) => ({ ...x, minimized: true })), active: null });
}

/** Listen to window changes (the address bar follows the front window). */
export function subscribe(cb: () => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}

export function minimize(id: string): void {
  const wins = state.wins.map((x) => (x.id === id ? { ...x, minimized: true } : x));
  const next = wins.filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0];
  set({ wins, active: next?.id ?? null });
}

/** Taskbar click: focus, or minimize when it is already the active window. */
export function taskClick(id: string): void {
  const w = state.wins.find((x) => x.id === id);
  if (!w) return;
  if (state.active === id && !w.minimized) minimize(id);
  else focus(id);
}

export function toggleMax(id: string): void {
  set({ wins: state.wins.map((x) => (x.id === id ? { ...x, maximized: !x.maximized } : x)) });
}

export function setTitle(id: string, title: string): void {
  const w = state.wins.find((x) => x.id === id);
  if (!w || w.title === title) return;
  set({ wins: state.wins.map((x) => (x.id === id ? { ...x, title } : x)) }, false);
}

export function setProps(id: string, props: Record<string, unknown>): void {
  set({ wins: state.wins.map((x) => (x.id === id ? { ...x, props: { ...x.props, ...props } } : x)) });
}

export function moveResize(id: string, r: Partial<Pick<Win, 'x' | 'y' | 'w' | 'h'>>, persist = false): void {
  set({ wins: state.wins.map((x) => (x.id === id ? { ...x, ...r } : x)) }, persist);
  if (persist) {
    const w = state.wins.find((x) => x.id === id);
    if (w) {
      sizes = { ...sizes, [w.app]: { w: w.w, h: w.h, x: w.x, y: w.y } };
      repo.putWinSize(w.app, sizes[w.app]).catch(() => {});
    }
  }
}

/** Ctrl+` cycles through windows. */
export function cycle(): void {
  const list = [...state.wins].sort((a, b) => a.z - b.z);
  if (!list.length) return;
  const i = list.findIndex((w) => w.id === state.active);
  focus(list[(i + 1) % list.length].id);
}

export function titleOf(w: Win): string {
  return w.title ?? APPS[w.app].title;
}

export async function restoreSession(): Promise<void> {
  sizes = await repo.getWinSizes().catch(() => ({}));
  const saved = (await repo.getSession().catch(() => [])) as Win[];
  const wins = saved.filter((w) => w.app in APPS);
  // a clean start: Today is the launcher; every other window waits on the taskbar (none are closed)
  const today = wins.find((w) => w.app === 'today');
  const top = wins.reduce((m, w) => Math.max(m, w.z), 0);
  const tidy = wins.map((w) => (w === today ? { ...w, minimized: false, z: top + 1 } : { ...w, minimized: true }));
  set({ wins: tidy, active: today?.id ?? null }, false);
  if (!today) open('today');
}
