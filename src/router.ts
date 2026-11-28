// Tiny hash router (#/today, #/library, #/pack/:id, #/learn/...). Works on GitHub Pages and offline reloads.
import { useEffect, useState } from 'react';

export interface Route {
  parts: string[];
  query: URLSearchParams;
  raw: string;
}

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path, q = ''] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { parts: parts.length ? parts : ['today'], query: new URLSearchParams(q), raw: h };
}

export function useRoute(): Route {
  const [r, setR] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setR(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export function href(...parts: (string | undefined)[]): string {
  return '#/' + parts.filter((p): p is string => !!p).map(encodeURIComponent).join('/');
}

export function go(to: string, replace = false): void {
  const h = to.startsWith('#') ? to : '#' + to;
  if (replace) history.replaceState(null, '', h);
  else location.hash = h;
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'));
}
