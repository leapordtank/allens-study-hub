// Browser Back/Forward move between the windows he used, instead of leaving the app.
// The address shows the front window: #/learn/<packId>, #/document/<id>, #/editor/<id>, #/library, …
import { APPS, type AppId } from './appMeta';
import { focus, getWm, minimizeAll, open, subscribe } from './wm';

const ALIAS: Partial<Record<AppId, string>> = { quickadd: 'editor', document: 'doc' };
const BACK: Record<string, AppId> = { editor: 'quickadd', doc: 'document' };

function keyOf(props: Record<string, unknown>): string | undefined {
  const v = props.id ?? props.packId;
  return typeof v === 'string' ? v : undefined;
}

/** The address for the front window ('#/' = the desktop). */
export function hashFor(): string {
  const st = getWm();
  const w = st.wins.find((x) => x.id === st.active && !x.minimized);
  if (!w) return '#/';
  const id = keyOf(w.props);
  return `#/${ALIAS[w.app] ?? w.app}${id ? `/${encodeURIComponent(id)}` : ''}`;
}

/** Parse "#/learn/abc" → { app: 'learn', id: 'abc' }. */
export function parseHash(h: string): { app: AppId; id?: string } | null {
  const m = h.match(/^#\/([a-z]+)(?:\/(.+))?$/);
  if (!m) return null;
  const app = (BACK[m[1]] ?? m[1]) as AppId;
  if (!(app in APPS) || app === ('open' as AppId)) return null;
  return { app, id: m[2] ? decodeURIComponent(m[2]) : undefined };
}

let applying = false;

function show(h: string): void {
  const r = parseHash(h);
  applying = true;
  try {
    if (!r) {
      minimizeAll(); // "#/" = the desktop
      return;
    }
    const st = getWm();
    const w = st.wins.find((x) => x.app === r.app && (r.id === undefined || keyOf(x.props) === r.id));
    if (w) focus(w.id);
    else if (r.app === 'learn') open('learn', r.id ? { packId: r.id } : {});
    else open(r.app, r.id ? { id: r.id } : {});
  } finally {
    applying = false;
  }
}

export function startHashRouter(): void {
  // one in-app entry under the current one, so the first Back shows the desktop instead of leaving
  history.replaceState(null, '', '#/');
  const first = hashFor();
  if (first !== '#/') history.pushState(null, '', first);
  let last = first;
  let lastIds = new Set(getWm().wins.map((w) => w.id));
  subscribe(() => {
    const ids = new Set(getWm().wins.map((w) => w.id));
    const closed = [...lastIds].some((id) => !ids.has(id));
    lastIds = ids;
    const h = hashFor();
    if (applying || h === last) return;
    last = h;
    // closing a window replaces the entry (Back never reopens what he closed)
    if (closed) history.replaceState(null, '', h);
    else history.pushState(null, '', h);
  });
  window.addEventListener('popstate', () => {
    last = location.hash || '#/';
    show(last);
  });
}
