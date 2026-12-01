import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Desktop } from './os/Desktop';
import { WindowManager } from './os/WindowManager';
import { BackupBalloon, Taskbar } from './os/Taskbar';
import { MenuHost } from './os/ContextMenu';
import { DialogHost, ToastHost, msgBox, toast } from './os/Dialog';
import { chime } from './os/sound';
import { open, restoreSession } from './os/wm';
import { startHashRouter } from './os/hashRouter';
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
      // browser Back/Forward move between windows (never out of the app)
      startHashRouter();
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

  // one-time note after the v3 update: Learn waits for Continue now
  useEffect(() => {
    if (ready && s.autoAdvanceNoteSeen === false) {
      toast('New in v3: after each answer, press Continue. See Help → What’s new.', 6000);
    }
  }, [ready, s.autoAdvanceNoteSeen]);

  // optional once-a-day reminder at the time he picked (the only notification besides the timer)
  useEffect(() => {
    if (!s.reminder) return;
    const check = () => {
      const now = new Date();
      const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const day = now.toDateString();
      let last = '';
      try {
        last = localStorage.getItem('sh-reminded') ?? '';
      } catch {
        /* ignore */
      }
      if (hm !== s.reminder || last === day) return;
      try {
        localStorage.setItem('sh-reminded', day);
      } catch {
        /* ignore */
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Study Hub', { body: 'Time for a quick study session 🙂', icon: './icon-192.png' });
      else toast('Time for a quick study session 🙂', 8000);
    };
    const t = window.setInterval(check, 30000);
    check();
    return () => window.clearInterval(t);
  }, [s.reminder]);

  // quests done, achievements and level-ups (healthy gamification: progress, never punishment)
  const simpleRef = useRef(s.simple);
  simpleRef.current = s.simple;
  useEffect(
    () =>
      repo.onGameEvent(async (e) => {
        if (simpleRef.current) return; // Keep it simple: no pop-ups
        for (const q of e.quests) {
          chime('quest');
          toast(`Quest done: ${q.label}  +${q.xp} XP, +${q.coins} coin${q.coins === 1 ? '' : 's'}`);
        }
        if (e.levelUp) {
          chime('levelup');
          await msgBox({ title: 'Level up!', icon: 'trophy', text: `You reached level ${e.levelUp}. Keep it up!` });
        }
        for (const a of e.achievements) {
          chime('quest');
          await msgBox({ title: 'Achievement unlocked', icon: 'trophy', text: `${a.label}
${a.desc}` });
        }
      }),
    [],
  );

  // focus mode on a phone: a swipe up from the bottom edge brings the hidden taskbar back
  useEffect(() => {
    let t: number | undefined;
    const start = (e: TouchEvent) => {
      if (document.documentElement.dataset.taskbar !== 'auto') return;
      if (e.touches[0].clientY < window.innerHeight - 24) return;
      const bar = document.querySelector('.taskbar');
      bar?.classList.add('is-peek');
      window.clearTimeout(t);
      t = window.setTimeout(() => bar?.classList.remove('is-peek'), 4000);
    };
    window.addEventListener('touchstart', start, { passive: true });
    return () => window.removeEventListener('touchstart', start);
  }, []);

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
