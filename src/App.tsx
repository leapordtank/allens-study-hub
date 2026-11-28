import { useEffect, useState, type ReactElement } from 'react';
import { go, href, useRoute } from './router';
import { useLive, useSettings } from './ui/hooks';
import * as repo from './db/repo';
import { BooksIcon, BrandMark, CloseIcon, FloppyIcon, GearIcon, SearchIcon, SunIcon } from './ui/components/Icons';
import { ConfirmHost, ToastHost } from './ui/components/Toast';
import { setPendingFiles } from './ui/data';
import { Today } from './ui/screens/Today';
import { Library } from './ui/screens/Library';
import { ImportScreen } from './ui/screens/Import';
import { PackView } from './ui/screens/PackView';
import { Learn } from './ui/screens/Learn';
import { Blurt } from './ui/screens/Blurt';
import { Recite } from './ui/screens/Recite';
import { Search } from './ui/screens/Search';
import { SettingsScreen } from './ui/screens/Settings';
import type { ThemeName } from './types';

const NAV = [
  { id: 'today', label: 'Today', Icon: SunIcon },
  { id: 'library', label: 'Library', Icon: BooksIcon },
  { id: 'search', label: 'Search', Icon: SearchIcon },
  { id: 'settings', label: 'Settings', Icon: GearIcon },
] as const;

function navSection(first: string): string {
  if (['library', 'pack', 'import'].includes(first)) return 'library';
  if (first === 'search') return 'search';
  if (first === 'settings') return 'settings';
  return 'today';
}

function Nav({ section, className }: { section: string; className: string }): ReactElement {
  return (
    <nav className={className} aria-label="Main">
      {NAV.map(({ id, label, Icon }) => (
        <a key={id} className="navlink" href={href(id)} aria-current={section === id ? 'page' : undefined}>
          <Icon pressed={section === id} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function resolveTheme(t: ThemeName | 'system'): ThemeName {
  if (t !== 'system') return t;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'toon-night' : 'toon';
}

function BackupReminder(): ReactElement | null {
  const s = useSettings();
  const hasProgress = useLive(async () => (await repo.allStates()).length > 0, []);
  const week = 7 * 86400000;
  const now = Date.now();
  const last = Math.max(s.lastBackup ?? 0, s.backupDismissed ?? 0);
  if (!hasProgress || now - last < week) return null;
  return (
    <div className="banner" role="note">
      <FloppyIcon width={30} height={30} />
      <div className="banner__body">
        <strong>Back up your progress.</strong> {s.lastBackup ? 'Your last backup was over a week ago.' : "You haven't made a backup yet."}{' '}
        <a href={href('settings')}>Make a backup</a>
      </div>
      <button className="window__close" aria-label="Dismiss" onClick={() => repo.setSetting('backupDismissed', Date.now())}>
        <CloseIcon width={20} height={20} />
      </button>
    </div>
  );
}

export function App(): ReactElement {
  const route = useRoute();
  const settings = useSettings();
  const [dragging, setDragging] = useState(false);
  const [first, ...rest] = route.parts;

  // theme + decorations on <html>, cached in localStorage for the pre-paint script
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(settings.theme);
      document.documentElement.dataset.deco = settings.decorations ? 'on' : 'off';
      const meta = document.querySelector('meta[name="theme-color"]');
      const band = getComputedStyle(document.documentElement).getPropertyValue('--band').trim();
      if (meta && band) meta.setAttribute('content', band);
    };
    apply();
    try {
      localStorage.setItem('sh-theme', JSON.stringify(settings.theme));
      localStorage.setItem('sh-decorations', JSON.stringify(settings.decorations));
    } catch {
      /* ignore */
    }
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [settings.theme, settings.decorations]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.raw.split('?')[0]]);

  // drag-and-drop anywhere (laptop)
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) {
        setPendingFiles(files);
        if (location.hash.startsWith('#/import')) window.dispatchEvent(new Event('sh-pending-files'));
        else go(href('import'));
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const section = navSection(first);
  const focusMode = first === 'learn' || first === 'blurt';
  let screen: ReactElement;
  switch (first) {
    case 'library':
      screen = <Library />;
      break;
    case 'import':
      screen = <ImportScreen />;
      break;
    case 'pack':
      screen = <PackView id={rest[0]} query={route.query} />;
      break;
    case 'learn':
      screen = <Learn key={route.raw} packId={rest[0]} lessonId={rest[1]} query={route.query} />;
      break;
    case 'blurt':
      screen = <Blurt key={route.raw} packId={rest[0]} lessonId={rest[1]} />;
      break;
    case 'recite':
      screen = <Recite key={route.raw} packId={rest[0]} lessonId={rest[1]} />;
      break;
    case 'search':
      screen = <Search />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    default:
      screen = <Today />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href={href('today')}>
          <BrandMark className="brand__mark" />
          <span className="brand__name">
            Allen&apos;s Study Hub
            <span className="brand__tag">my self-specified study launcher</span>
          </span>
        </a>
        <Nav section={section} className="" />
      </header>
      <main className="content">
        {!focusMode && <BackupReminder />}
        <div className="screen" key={first}>
          {screen}
        </div>
      </main>
      <Nav section={section} className="bottomnav" />
      {dragging && (
        <div className="droptarget">
          <div className="panel">Drop to import</div>
        </div>
      )}
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}
