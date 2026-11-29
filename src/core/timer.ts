// Focus timer (R13): presets, Flowtime, custom. Time is computed from timestamps, so it never drifts
// and survives reloads, sleep and restarts.

export type PresetId = 'research' | 'short' | 'classic' | 'deep' | 'flow' | 'custom';
export type Phase = 'idle' | 'focus' | 'short' | 'long' | 'flow' | 'flowbreak';

export interface Lengths {
  focus: number; // minutes
  short: number;
  long: number;
  every: number; // long break every N focus blocks
}

export const PRESETS: Record<Exclude<PresetId, 'custom' | 'flow'>, Lengths & { name: string; desc: string }> = {
  research: { name: 'Research 24/6', focus: 24, short: 6, long: 20, every: 4, desc: 'Best-supported fixed schedule (Biwer et al. 2023).' },
  short: { name: 'Short 12/3', focus: 12, short: 3, long: 15, every: 4, desc: 'For tired days or hard material (Biwer et al. 2023).' },
  classic: { name: 'Classic 25/5', focus: 25, short: 5, long: 15, every: 4, desc: 'The classic Pomodoro.' },
  deep: { name: 'Deep 50/10', focus: 50, short: 10, long: 30, every: 2, desc: 'Long focus blocks for big tasks.' },
};
export const FLOW_DESC = 'Work until focus fades, then press Break. The break scales with your work (Smits et al. 2025).';
export const CUSTOM_DESC = 'Your own lengths.';

export const DEFAULT_CUSTOM: Lengths = { focus: 30, short: 5, long: 15, every: 4 };

export interface TimerState {
  preset: PresetId;
  custom: Lengths;
  phase: Phase;
  running: boolean;
  startedAt: number | null; // phase start (shifted forward by pauses)
  durationMs: number; // 0 for open-ended flow
  pausedAt: number | null;
  cycle: number; // completed focus blocks in this set
  workingOn?: string; // "packId|lessonId"
  lastEnded?: { phase: Phase; at: number } | null;
  heartsBreak?: boolean; // break started from the "Out of hearts" dialog
}

export function initialTimer(): TimerState {
  return { preset: 'research', custom: DEFAULT_CUSTOM, phase: 'idle', running: false, startedAt: null, durationMs: 0, pausedAt: null, cycle: 0, lastEnded: null };
}

export function lengthsOf(s: Pick<TimerState, 'preset' | 'custom'>): Lengths {
  if (s.preset === 'custom') return clampCustom(s.custom);
  if (s.preset === 'flow') return { focus: 0, short: 5, long: 15, every: 4 };
  return PRESETS[s.preset];
}

export function clampCustom(c: Lengths): Lengths {
  const cl = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));
  return { focus: cl(c.focus, 1, 120), short: cl(c.short, 1, 30), long: cl(c.long, 5, 60), every: cl(c.every, 2, 8) };
}

/** Flowtime break: under 25 min → 5; 25–50 → 8; 50–90 → 10; over 90 → 15 (minutes). */
export function flowBreakMinutes(workMs: number): number {
  const m = workMs / 60000;
  if (m < 25) return 5;
  if (m <= 50) return 8;
  if (m <= 90) return 10;
  return 15;
}

export function elapsed(s: TimerState, now: number): number {
  if (s.startedAt === null) return 0;
  return Math.max(0, (s.pausedAt ?? now) - s.startedAt);
}

export function remaining(s: TimerState, now: number): number {
  if (s.phase === 'idle') return lengthsOf(s).focus * 60000;
  if (s.phase === 'flow') return elapsed(s, now); // stopwatch counts up
  return Math.max(0, s.durationMs - elapsed(s, now));
}

function phaseMs(s: TimerState, phase: Phase): number {
  const L = lengthsOf(s);
  if (phase === 'focus') return L.focus * 60000;
  if (phase === 'short') return L.short * 60000;
  if (phase === 'long') return L.long * 60000;
  return 0;
}

export function begin(s: TimerState, phase: Phase, now: number, durationMs?: number): TimerState {
  return { ...s, phase, running: true, startedAt: now, pausedAt: null, durationMs: durationMs ?? phaseMs(s, phase) };
}

/** Start (from idle), or resume after a pause. */
export function start(s: TimerState, now: number): TimerState {
  if (s.phase === 'idle') return begin(s, s.preset === 'flow' ? 'flow' : 'focus', now);
  if (!s.running && s.pausedAt !== null && s.startedAt !== null) {
    return { ...s, running: true, startedAt: s.startedAt + (now - s.pausedAt), pausedAt: null };
  }
  if (!s.running && s.startedAt === null) return begin(s, s.phase, now); // waiting at a phase boundary
  return s;
}

export function pause(s: TimerState, now: number): TimerState {
  if (!s.running) return s;
  return { ...s, running: false, pausedAt: now };
}

export function reset(s: TimerState): TimerState {
  return { ...initialTimer(), preset: s.preset, custom: s.custom, workingOn: s.workingOn };
}

export function setPreset(s: TimerState, preset: PresetId, custom?: Lengths): TimerState {
  return reset({ ...s, preset, custom: custom ? clampCustom(custom) : s.custom });
}

/** What comes after `phase`, and the new cycle count. */
export function nextPhase(s: TimerState): { phase: Phase; cycle: number } {
  const L = lengthsOf(s);
  if (s.phase === 'focus') {
    const cycle = s.cycle + 1;
    return { phase: cycle % L.every === 0 ? 'long' : 'short', cycle };
  }
  if (s.phase === 'flow') return { phase: 'flowbreak', cycle: s.cycle + 1 };
  if (s.phase === 'long') return { phase: s.preset === 'flow' ? 'flow' : 'focus', cycle: 0 };
  return { phase: s.preset === 'flow' ? 'flow' : 'focus', cycle: s.cycle };
}

export const isBreak = (p: Phase): boolean => p === 'short' || p === 'long' || p === 'flowbreak';

export interface PhaseEvent {
  ended: Phase;
  at: number; // when it ended
  focusMs: number; // focus time completed in this phase (for the focus log)
  next: Phase;
}

export interface AutoOpts {
  autoBreaks: boolean;
  autoFocus: boolean;
}

/** Move to the next phase. In Flowtime, "Break" ends the stopwatch and sets the break from the work time. */
export function advance(s: TimerState, now: number, auto: AutoOpts, endedAt = now): { state: TimerState; event: PhaseEvent } {
  const { phase, cycle } = nextPhase(s);
  const focusMs = s.phase === 'focus' ? Math.min(elapsed(s, endedAt), s.durationMs) : s.phase === 'flow' ? elapsed(s, endedAt) : 0;
  const event: PhaseEvent = { ended: s.phase, at: endedAt, focusMs, next: phase };
  let durationMs = phaseMs(s, phase);
  if (phase === 'flowbreak') durationMs = flowBreakMinutes(focusMs) * 60000;
  const autoStart = isBreak(phase) ? auto.autoBreaks || s.phase === 'flow' : auto.autoFocus;
  const base: TimerState = { ...s, cycle, lastEnded: { phase: s.phase, at: endedAt } };
  const state = autoStart
    ? { ...base, phase, running: true, startedAt: endedAt, pausedAt: null, durationMs }
    : { ...base, phase, running: false, startedAt: null, pausedAt: null, durationMs };
  return { state, event };
}

/** Skip: end the current phase now (focus time done so far still counts). */
export function skip(s: TimerState, now: number, auto: AutoOpts): { state: TimerState; event: PhaseEvent | null } {
  if (s.phase === 'idle') return { state: s, event: null };
  const { state, event } = advance(s, now, auto);
  return { state, event };
}

/** Catch up with the clock: end every timed phase whose time has run out (also while the app was closed). */
export function tick(s: TimerState, now: number, auto: AutoOpts): { state: TimerState; events: PhaseEvent[] } {
  const events: PhaseEvent[] = [];
  let cur = s;
  for (let guard = 0; guard < 50; guard++) {
    if (!cur.running || cur.startedAt === null || cur.phase === 'flow' || cur.phase === 'idle') break;
    const endAt = cur.startedAt + cur.durationMs;
    if (now < endAt) break;
    const r = advance(cur, now, auto, endAt);
    events.push(r.event);
    cur = r.state;
  }
  return { state: cur, events };
}

/** Explicit Break press in Flowtime. */
export function flowBreak(s: TimerState, now: number): { state: TimerState; event: PhaseEvent } {
  return advance(s, now, { autoBreaks: true, autoFocus: false });
}

export function fmt(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(t / 60);
  const sec = t % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function phaseLabel(p: Phase): string {
  return { idle: 'READY', focus: 'FOCUS', short: 'SHORT BREAK', long: 'LONG BREAK', flow: 'FLOW', flowbreak: 'BREAK' }[p];
}

export const BREAK_TIPS = [
  'Stand up and stretch for a minute.',
  'Drink some water.',
  'Look out the window at something far away.',
  'Walk around the room.',
];
export const SCREEN_NOTE = 'If you can, give your eyes a rest from your phone too. Breaks away from screens tend to refresh you more.';
