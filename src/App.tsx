import { useEffect, useState, type ReactElement } from 'react';
import { Desktop } from './os/Desktop';
import { WindowManager } from './os/WindowManager';
import { BackupBalloon, Taskbar } from './os/Taskbar';
import { MenuHost } from './os/ContextMenu';
import { DialogHost, ToastHost } from './os/Dialog';
import { open, restoreSession } from './os/wm';
import { initTimer, setAutoOpts } from './os/timerService';
import { setSound } from './os/sound';
import { useSettings } from './apps/shared/hooks';
import { setPendingFiles } from './apps/shared/pending';
import * as repo from './db/repo';

export function applyMode(theme: 'system' | 'light' | 'dark'): void {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1f4d' : '#0a246a');
}

export function App(): ReactElement {
  const s = useSettings();
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    (async () => {
      await repo.autoPurge().catch(() => 0);
      await restoreSession();
      await initTimer();
      setReady(true);
      // deep links from file handlers / share target: #/open/<itemId> or #/open/shared
      const m = location.hash.match(/^#\/open\/(.+)$/);
      if (m) {
        const id = decodeURIComponent(m[1]);
        history.replaceState(null, '', '#/');
        if (id === 'shared') open('import', { shared: true });
        else open('document', { id });
      }
      // "Open with → Study Hub" (Chromium file handlers)
      const lq = (window as unknown as { launchQueue?: { setConsumer: (f: (p: { files: FileSystemFileHandle[] }) => void) => void } }).launchQueue;
      lq?.setConsumer(async (params) => {
        if (!params.files?.length) return;
        const files = await Promise.all(params.files.map((h) => h.getFile()));
        setPendingFiles(files);
        open('import', { pending: Date.now() });
      });
    })();
  }, []);

  useEffect(() => {
    applyMode(s.theme);
    try {
      localStorage.setItem('sh-theme', JSON.stringify(s.theme));
    } catch {
      /* ignore */
    }
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyMode(s.theme);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [s.theme]);

  useEffect(() => {
    setSound(s.sound, s.volume);
    setAutoOpts({ autoBreaks: s.autoBreaks, autoFocus: s.autoFocus });
    document.documentElement.style.setProperty('--read-size', `${s.readingSize}px`);
  }, [s.sound, s.volume, s.autoBreaks, s.autoFocus, s.readingSize]);

  // drag-and-drop files anywhere (desktop or Library) on a laptop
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
      const folder = (e.target as HTMLElement).closest<HTMLElement>('[data-folder-id]')?.dataset.folderId;
      if (files.length) {
        setPendingFiles(files);
        open('import', { pending: Date.now(), folderId: folder });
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

  return (
    <>
      <Desktop />
      {ready && <WindowManager />}
      <Taskbar />
      <BackupBalloon />
      <MenuHost />
      <DialogHost />
      <ToastHost />
      {dragging && (
        <div className="droptarget">
          <div className="win is-active msgbox" style={{ minHeight: 0 }}>
            <div className="titlebar">Import</div>
            <div className="msgbox__body">Drop files to import them</div>
          </div>
        </div>
      )}
    </>
  );
}
