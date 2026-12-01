// The tray timer: one global, persistent timer (state in IndexedDB, time from Date.now()).
import { useSyncExternalStore } from 'react';
import * as repo from '../db/repo';
import {
  advance,
  begin,
  flowBreak as coreFlowBreak,
  initialTimer,
  isBreak,
  lengthsOf,
  pause as corePause,
  remaining,
  reset as coreReset,
  setPreset as coreSetPreset,
  start as coreStart,
  tick,
  fmt,
  phaseLabel,
  type Lengths,
  type PhaseEvent,
  type PresetId,
  type TimerState,
} from '../core/timer';
import { breakRefill } from '../core/rewards';
import { chime } from './sound';
import { msgBox } from './Dialog';
import { open } from './wm';

let state: TimerState = initialTimer();
let now = Date.now();
let loaded = false;
const subs = new Set<() => void>();
let snapshot = { state, now };
const emit = () => {
  snapshot = { state, now };
  subs.forEach((s) => s());
};

export function useTimer(): { state: TimerState; now: number } {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => snapshot,
  );
}
export const timerState = (): TimerState => state;

async function save(): Promise<void> {
  await repo.putTimer(state);
}

async function handle(events: PhaseEvent[], onReopen: boolean): Promise<void> {
  if (!events.length) return;
  // chime right away (live phase change); the bookkeeping below can take a moment
  const lastEv = events[events.length - 1];
  if (!onReopen) chime(isBreak(lastEv.next) ? 'focusEnd' : 'breakEnd');
  const s = await repo.getSettings();
  for (const e of events) {
    if (e.focusMs > 0) await repo.addFocus(e.focusMs / 60000, state.workingOn);
    // a finished focus block (or a Flowtime stretch of 10+ minutes) counts for the daily quest
    if ((e.ended === 'focus' && e.focusMs >= 0.95 * lengthsOf(state).focus * 60000) || (e.ended === 'flow' && e.focusMs >= 10 * 60000)) await repo.questEvent('focus', 1);
    if (isBreak(e.ended) && state.heartsBreak) {
      await repo.putRewards(breakRefill(await repo.getRewards(), Date.now()));
      state = { ...state, heartsBreak: false };
    }
  }
  const last = events[events.length - 1];
  if (onReopen) {
    const at = new Date(last.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const what = phaseLabel(last.ended).toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
    if (state.running) {
      await msgBox({ title: 'Timer', icon: 'info', text: `${what} ended at ${at} while Study Hub was closed. The ${phaseLabel(state.phase).toLowerCase()} is running.` });
    } else {
      const r = await msgBox({
        title: 'Timer',
        icon: 'question',
        text: `${what} ended at ${at} — start ${isBreak(state.phase) ? 'your break' : 'the next focus block'}?`,
        buttons: [
          { label: 'Start', value: 'start', primary: true },
          { label: 'Later', value: 'later' },
        ],
      });
      if (r.button === 'start') startTimer();
    }
    return;
  }
  if (s.vibrate) navigator.vibrate?.(isBreak(last.next) ? [200, 100, 200] : [300]);
  if (s.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification('Study Hub', { body: isBreak(last.next) ? 'Focus done. Time for a break.' : 'Break over. Ready to focus?', icon: './icon-192.png' });
    } catch {
      /* some browsers only allow notifications from the service worker */
    }
  }
  if (isBreak(last.next)) open('breaktip');
}

function updateTitle(): void {
  const base = 'Study Hub';
  if (state.phase === 'idle' || (!state.running && state.startedAt === null)) {
    document.title = base;
    return;
  }
  const sym = state.running ? '▶' : '❚❚';
  const label = isBreak(state.phase) ? 'Break' : state.phase === 'flow' ? 'Flow' : 'Focus';
  document.title = `${sym} ${fmt(remaining(state, now))} ${label} — ${base}`;
}

async function loop(): Promise<void> {
  now = Date.now();
  const r = tick(state, now, await autoOpts());
  if (r.events.length) {
    state = r.state;
    await save();
    await handle(r.events, false);
  }
  updateTitle();
  emit();
}

let autoCache = { autoBreaks: true, autoFocus: false };
async function autoOpts(): Promise<{ autoBreaks: boolean; autoFocus: boolean }> {
  return autoCache;
}
export function setAutoOpts(a: { autoBreaks: boolean; autoFocus: boolean }): void {
  autoCache = a;
}

export async function initTimer(): Promise<void> {
  if (loaded) return;
  loaded = true;
  const s = await repo.getSettings();
  autoCache = { autoBreaks: s.autoBreaks, autoFocus: s.autoFocus };
  state = await repo.getTimer();
  now = Date.now();
  const r = tick(state, now, autoCache);
  state = r.state;
  if (r.events.length) {
    await save();
    await handle(r.events, true);
  }
  emit();
  updateTitle();
  window.setInterval(() => void loop(), 500);
}

async function maybeAskNotify(): Promise<void> {
  const s = await repo.getSettings();
  // only when he ticked "System notification" (Start never pops a browser prompt by itself)
  if (!s.notify || s.notifyAsked || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  await repo.setSetting('notifyAsked', true);
  try {
    const p = await Notification.requestPermission();
    await repo.setSetting('notify', p === 'granted');
  } catch {
    /* ignore */
  }
}

function commit(next: TimerState): void {
  state = next;
  now = Date.now();
  void save();
  updateTitle();
  emit();
}

export function startTimer(): void {
  void maybeAskNotify();
  commit(coreStart(state, Date.now()));
}
export function pauseTimer(): void {
  commit(corePause(state, Date.now()));
}
export function toggleTimer(): void {
  if (state.running) pauseTimer();
  else startTimer();
}
export async function skipTimer(): Promise<void> {
  if (state.phase === 'idle') return;
  const r = advance(state, Date.now(), autoCache);
  commit(r.state);
  await handle([r.event], false);
}
export function resetTimer(): void {
  commit(coreReset(state));
}
export async function flowBreak(): Promise<void> {
  const r = coreFlowBreak(state, Date.now());
  commit(r.state);
  await handle([r.event], false);
}
export function choosePreset(p: PresetId, custom?: Lengths): void {
  commit(coreSetPreset(state, p, custom));
}
export function setWorkingOn(v: string | undefined): void {
  commit({ ...state, workingOn: v || undefined });
}
/** "Out of hearts" → start a break of the current preset's short-break length. */
export function startHeartsBreak(): void {
  const mins = lengthsOf(state).short;
  commit({ ...begin(state, state.preset === 'flow' ? 'flowbreak' : 'short', Date.now(), mins * 60000), heartsBreak: true });
  open('breaktip');
}
export const onBreak = (s: TimerState): boolean => isBreak(s.phase) && (s.running || s.startedAt !== null);
