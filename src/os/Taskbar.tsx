import { useEffect, useRef, useState, type ReactElement } from 'react';
import { closeAll, open, openEditor, taskClick, titleOf, useWm } from './wm';
import { APPS } from './appMeta';
import { Icon } from './icons';
import { openMenu, type MenuItem } from './ContextMenu';
import { useTimer, toggleTimer } from './timerService';
import { fmt, isBreak, remaining } from '../core/timer';
import { useLive, useSettings } from '../apps/shared/hooks';
import * as repo from '../db/repo';
import { localDate } from '../core/dates';
import { goalProgress } from '../core/gamify';
import { GoalRing } from '../apps/Trophies/Trophies';

export function studyMenuItems(simple = false): MenuItem[] {
  return [
    { label: 'Today', icon: 'today', onClick: () => open('today') },
    { label: 'My Library', icon: 'library', onClick: () => open('library') },
    { label: 'Learn…', icon: 'learn', onClick: () => open('learn') },
    { label: 'Blurt…', icon: 'blurt', onClick: () => open('blurt') },
    { label: 'Cover…', icon: 'recite', onClick: () => open('library', { pick: 'recite' }) },
    { label: 'Timer', icon: 'timer', onClick: () => open('timer') },
    { label: 'Search', icon: 'search', onClick: () => open('search') },
    ...(simple ? [] : [{ label: 'Shop', icon: 'shop' as const, onClick: () => open('shop') }, { label: 'Trophies', icon: 'trophy' as const, onClick: () => open('trophy') }]),
    { sep: true },
    { label: 'Editor', icon: 'studio', onClick: () => openEditor(), testId: 'menu-newpack' },
    { sep: true },
    { label: 'Import files…', icon: 'import', onClick: () => open('import') },
    { label: 'Recycle Bin', icon: 'binEmpty', onClick: () => open('bin') },
    { label: 'Backup & Sync…', icon: 'backup', onClick: () => open('backup') },
    { label: 'Control Panel', icon: 'control', onClick: () => open('control') },
    { label: 'Help', icon: 'help', onClick: () => open('help') },
    { label: `Changelog (v${__APP_VERSION__})`, icon: 'help', onClick: () => open('changelog'), testId: 'menu-changelog' },
    { sep: true },
    { label: 'Close all windows', onClick: () => closeAll() },
    { sep: true },
    { label: `Study Hub v${__APP_VERSION__} (${__APP_BUILT__})`, disabled: true, onClick: () => undefined },
  ];
}

function StudyButton(): ReactElement {
  const simple = useSettings().simple;
  const ref = useRef<HTMLButtonElement>(null);
  const simpleRef = useRef(simple);
  simpleRef.current = simple;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) openMenu(r.left, r.top, studyMenuItems(simpleRef.current), 'Study menu', true, 'Study Hub');
  };
  // the Windows / Command key on its own (or Ctrl+Esc) opens the Study menu, like a start menu
  useEffect(() => {
    let alone = false;
    const down = (e: KeyboardEvent) => {
      alone = e.key === 'Meta' && !e.repeat;
      if (e.ctrlKey && e.key === 'Escape') {
        e.preventDefault();
        show();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Meta' && alone) {
        alone = false;
        show();
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);
  return (
    <button
      ref={ref}
      className="btn startbtn"
      aria-haspopup="menu"
      onClick={show}
    >
      <Icon name="study" />
      <span className="startbtn__name">Allen&apos;s Study Hub</span>{" "}
      <span className="startbtn__ver">v{__APP_VERSION__}</span>
    </button>
  );
}

function Clock(): ReactElement {
  const [t, setT] = useState(new Date());
  useEffect(() => {
    const i = window.setInterval(() => setT(new Date()), 10000);
    return () => window.clearInterval(i);
  }, []);
  return (
    <span className="tray__btn tray__clock" data-testid="tray-clock" title={t.toLocaleDateString()}>
      {t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
    </span>
  );
}

function TrayTimer(): ReactElement {
  const { state, now } = useTimer();
  const live = state.phase !== 'idle' && (state.running || state.startedAt !== null);
  return (
    <button
      className="tray__btn"
      data-testid="tray-timer"
      aria-label={live ? `Timer ${fmt(remaining(state, now))}${isBreak(state.phase) ? ' break' : ' focus'}` : 'Open timer'}
      onClick={() => open('timer')}
      onDoubleClick={() => toggleTimer()}
    >
      {live ? (
        <>
          <span className={`dot ${isBreak(state.phase) ? 'dot--break' : 'dot--focus'}`} aria-hidden />
          {fmt(remaining(state, now))}
          {!state.running && ' ❚❚'}
        </>
      ) : (
        <Icon name="timer" />
      )}
    </button>
  );
}

function TrayGoal(): ReactElement | null {
  const s = useSettings();
  const r = useLive(() => repo.getRewards(), []);
  if (!r) return null;
  const g = goalProgress(r, localDate(), s.goalXp);
  return (
    <button className="tray__btn" onClick={() => open('trophy')} title={`Daily goal: ${g.xp} / ${s.goalXp} XP`} aria-label={`Daily goal ${g.pct}%`} data-testid="tray-goal">
      <GoalRing pct={g.pct} size={18} />
    </button>
  );
}

export function Taskbar(): ReactElement {
  const { wins, active } = useWm();
  const s = useSettings();
  const rewards = useLive(() => repo.getRewards(), []);
  const dark = document.documentElement.dataset.mode === 'dark';
  return (
    <div className="taskbar" role="toolbar" aria-label="Taskbar">
      <StudyButton />
      <div className="tasks">
        {[...wins]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((w) => (
            <button
              key={w.id}
              className={`btn taskbtn${active === w.id && !w.minimized ? ' is-active' : ''}`}
              onClick={() => taskClick(w.id)}
              title={titleOf(w)}
              data-testid={`task-${w.app}`}
            >
              <Icon name={APPS[w.app].icon} />
              <span>{titleOf(w)}</span>
            </button>
          ))}
      </div>
      <div className="tray">
        <TrayTimer />
        <TrayGoal />
        {s.hearts && !s.simple && rewards && (
          <span className="tray__btn tray__hearts" role="button" tabIndex={0} title={`${rewards.hearts} heart${rewards.hearts === 1 ? '' : 's'}: +1 every 10 minutes (max 15). Click for the Shop.`} onClick={() => open('shop')} onKeyDown={(e) => e.key === 'Enter' && open('shop')} data-testid="tray-hearts">
            <Icon name="heart" /> {rewards.hearts}
            {rewards.superHearts > 0 && <span style={{ color: 'var(--super-heart)' }}>+{rewards.superHearts}</span>}
          </span>
        )}
        <button className="tray__btn" aria-label={s.sound ? 'Sound on' : 'Sound off'} onClick={() => repo.setSetting('sound', !s.sound)}>
          <Icon name={s.sound ? 'soundOn' : 'soundOff'} />
        </button>
        <button
          className="tray__btn"
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          data-testid="tray-mode"
          onClick={() => repo.setSetting('theme', dark ? 'light' : 'dark')}
        >
          <Icon name={dark ? 'sun' : 'moon'} />
        </button>
        <Clock />
      </div>
    </div>
  );
}

/** Weekly backup reminder balloon. */
export function BackupBalloon(): ReactElement | null {
  const s = useSettings();
  // like a tray balloon, it fades after a while so it never sits on top of a window's buttons
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(false), 12000);
    return () => window.clearTimeout(t);
  }, []);
  const has = useLive(async () => (await repo.allStates()).length > 0, []);
  const last = Math.max(s.lastBackup ?? 0, s.backupDismissed ?? 0);
  if (!shown || !has || Date.now() - last < 7 * 86400000) return null;
  return (
    <div className="balloon" role="status">
      <button className="btn btn--small balloon__close" aria-label="Dismiss" onClick={() => repo.setSetting('backupDismissed', Date.now())}>
        ×
      </button>
      <strong>Back up your progress</strong>
      <div style={{ margin: '4px 0 6px' }}>{s.lastBackup ? "It's been 7 days since your last backup." : "You haven't made a backup yet."}</div>
      <button
        className="btn btn--small"
        onClick={() => {
          repo.setSetting('backupDismissed', Date.now());
          open('backup');
        }}
      >
        Open Backup &amp; Sync
      </button>
      <span className="sr-only">{localDate()}</span>
    </div>
  );
}
