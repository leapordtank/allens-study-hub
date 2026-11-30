import { useEffect, type ComponentType, type ReactElement } from 'react';
import { close, cycle, getWm, useWm } from './wm';
import { Window } from './Window';
import { usePhone, useSettings } from '../apps/shared/hooks';
import * as repo from '../db/repo';
import type { AppId } from './appMeta';
import { Today } from '../apps/Today/Today';
import { Library } from '../apps/Library/Library';
import { DocumentViewer } from '../apps/DocumentViewer/DocumentViewer';
import { Learn } from '../apps/Learn/Learn';
import { Blurt } from '../apps/Blurt/Blurt';
import { TimerApp, BreakTip } from '../apps/Timer/Timer';
import { CardEditor } from '../apps/CardEditor/CardEditor';
import { Search } from '../apps/Search/Search';
import { ControlPanel, BackupSync } from '../apps/ControlPanel/ControlPanel';
import { RecycleBin } from '../apps/RecycleBin/RecycleBin';
import { Importer } from '../apps/Importer/Importer';
import { Help } from '../apps/Help/Help';
import { Changelog } from '../apps/Changelog/Changelog';
import { Shop } from '../apps/Shop/Shop';
import { ImageViewer } from '../apps/DocumentViewer/ImageViewer';
import { Properties } from '../apps/Library/Properties';
import { PackStudio } from '../apps/PackStudio/PackStudio';
import { QuickAdd } from '../apps/QuickAdd/QuickAdd';
import { Trophies } from '../apps/Trophies/Trophies';

const REGISTRY: Record<AppId, ComponentType> = {
  today: Today,
  library: Library,
  document: DocumentViewer,
  learn: Learn,
  blurt: Blurt,
  timer: TimerApp,
  cardeditor: CardEditor,
  search: Search,
  control: ControlPanel,
  bin: RecycleBin,
  import: Importer,
  help: Help,
  changelog: Changelog,
  shop: Shop,
  backup: BackupSync,
  image: ImageViewer,
  properties: Properties,
  breaktip: BreakTip,
  studio: PackStudio,
  quickadd: QuickAdd,
  trophy: Trophies,
};

export function WindowManager(): ReactElement {
  const { wins, active } = useWm();
  const phone = usePhone();
  const settings = useSettings();
  // the taskbar auto-hides while the active window is in focus mode
  const activeApp = wins.find((w) => w.id === active && !w.minimized)?.app;
  useEffect(() => {
    const auto = !!(activeApp && settings.focus?.[activeApp]);
    if (auto) document.documentElement.dataset.taskbar = 'auto';
    else delete document.documentElement.dataset.taskbar;
  }, [activeApp, settings.focus]);

  // Alt+F4 / Ctrl+W closes the active window; Ctrl+` cycles windows
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.modal')) return;
      const a = getWm().active;
      if (((e.altKey && e.key === 'F4') || (e.ctrlKey && (e.key === 'w' || e.key === 'W'))) && a) {
        e.preventDefault();
        close(a);
      }
      // Ctrl+. toggles focus mode for the active window's app
      if (e.ctrlKey && e.key === '.' && a) {
        e.preventDefault();
        const app = getWm().wins.find((w) => w.id === a)?.app;
        if (app) void repo.getSettings().then((s) => repo.setSetting('focus', { ...(s.focus ?? {}), [app]: !s.focus?.[app] }));
      }
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        cycle();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <>
      {wins.map((w) => {
        const C = REGISTRY[w.app];
        return (
          <Window key={w.id} win={w} active={active === w.id} phone={phone}>
            <C />
          </Window>
        );
      })}
    </>
  );
}
