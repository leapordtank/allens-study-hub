import { useEffect, type ComponentType, type ReactElement } from 'react';
import { close, cycle, getWm, useWm } from './wm';
import { Window } from './Window';
import { usePhone } from '../apps/shared/hooks';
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
import { Shop } from '../apps/Shop/Shop';
import { ImageViewer } from '../apps/DocumentViewer/ImageViewer';
import { Properties } from '../apps/Library/Properties';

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
  shop: Shop,
  backup: BackupSync,
  image: ImageViewer,
  properties: Properties,
  breaktip: BreakTip,
};

export function WindowManager(): ReactElement {
  const { wins, active } = useWm();
  const phone = usePhone();

  // Alt+F4 / Ctrl+W closes the active window; Ctrl+` cycles windows
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.modal')) return;
      const a = getWm().active;
      if (((e.altKey && e.key === 'F4') || (e.ctrlKey && (e.key === 'w' || e.key === 'W'))) && a) {
        e.preventDefault();
        close(a);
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
