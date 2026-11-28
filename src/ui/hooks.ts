import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { dbVersion, getSettings, subscribe } from '../db/repo';
import type { Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';

/** Re-run an async loader whenever the database changes. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[]): T | undefined {
  const v = useSyncExternalStore(subscribe, dbVersion);
  const [data, setData] = useState<T>();
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    let alive = true;
    ref.current().then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, ...deps]);
  return data;
}

export function useSettings(): Settings {
  return useLive(getSettings, []) ?? DEFAULT_SETTINGS;
}

export function useToast(): [string | null, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number>();
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 3200);
  }, []);
  return [msg, show];
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
