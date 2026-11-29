// Tiny original chimes generated at runtime with the Web Audio API (no audio files).
export type Chime = 'right' | 'wrong' | 'focusEnd' | 'breakEnd' | 'done' | 'combo' | 'levelup' | 'quest' | 'goal';

let muted = false;
let volume = 0.6;
let ctx: AudioContext | null = null;

export function setSound(on: boolean, vol: number): void {
  muted = !on;
  volume = Math.max(0, Math.min(1, vol));
}

declare global {
  interface Window {
    __chimes?: Chime[];
  }
}

const NOTES: Record<Chime, [number, number, number][]> = {
  // [frequency Hz, start s, length s]
  right: [
    [880, 0, 0.12],
    [1318, 0.08, 0.18],
  ],
  wrong: [[196, 0, 0.22]],
  focusEnd: [
    [784, 0, 0.25],
    [659, 0.22, 0.25],
    [523, 0.44, 0.4],
  ],
  breakEnd: [
    [523, 0, 0.2],
    [659, 0.18, 0.2],
    [784, 0.36, 0.35],
  ],
  combo: [
    [988, 0, 0.08],
    [1319, 0.06, 0.08],
    [1568, 0.12, 0.14],
  ],
  levelup: [
    [523, 0, 0.12],
    [659, 0.12, 0.12],
    [784, 0.24, 0.12],
    [1046, 0.36, 0.12],
    [1319, 0.48, 0.35],
  ],
  quest: [
    [784, 0, 0.1],
    [1175, 0.1, 0.25],
  ],
  goal: [
    [659, 0, 0.12],
    [880, 0.12, 0.12],
    [1175, 0.24, 0.3],
  ],
  done: [
    [523, 0, 0.12],
    [659, 0.1, 0.12],
    [784, 0.2, 0.12],
    [1046, 0.3, 0.3],
  ],
};

export function chime(kind: Chime): void {
  (window.__chimes ??= []).push(kind);
  if (muted || volume <= 0) return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    const t0 = ctx.currentTime + 0.01;
    for (const [f, start, len] of NOTES[kind]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = kind === 'wrong' ? 'square' : 'sine';
      o.frequency.value = f;
      const peak = (kind === 'wrong' ? 0.05 : 0.12) * volume;
      g.gain.setValueAtTime(0.0001, t0 + start);
      g.gain.exponentialRampToValueAtTime(peak, t0 + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + start);
      o.stop(t0 + start + len + 0.05);
    }
  } catch {
    /* audio not available */
  }
}
