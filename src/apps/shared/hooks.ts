import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { dbVersion, getSettings, subscribe } from '../../db/repo';
import type { Settings } from '../../types';
import { DEFAULT_SETTINGS } from '../../types';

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

let cached: Settings = DEFAULT_SETTINGS;
export function useSettings(): Settings {
  const s = useLive(getSettings, []);
  if (s) cached = s;
  return s ?? cached;
}

export function usePhone(): boolean {
  const [p, setP] = useState(() => window.innerWidth < 900);
  useEffect(() => {
    const on = () => setP(window.innerWidth < 900);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return p;
}

export const reducedMotion = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
