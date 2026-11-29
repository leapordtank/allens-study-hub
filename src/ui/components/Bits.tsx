// Small shared pieces: progress bars, mastery bar, diff, sparkline, focus timer, page header.
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { BackIcon, ClockIcon, Coin } from './Icons';
import { tokens } from '../../core/normalize';
import { fuzzyEq } from '../../core/fuzzy';

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }): ReactElement {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <i className="p-done" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function MasteryBar({ m }: { m: { new: number; learning: number; mastered: number } }): ReactElement {
  const total = m.new + m.learning + m.mastered || 1;
  return (
    <div>
      <div className="progress" role="img" aria-label={`${m.mastered} mastered, ${m.learning} learning, ${m.new} new`}>
        <i className="p-mastered" style={{ width: `${(m.mastered / total) * 100}%` }} />
        <i className="p-learning" style={{ width: `${(m.learning / total) * 100}%` }} />
      </div>
      <div className="legend muted">
        <span>
          <Coin level="mastered" /> {m.mastered} mastered
        </span>
        <span>
          <Coin level="learning" /> {m.learning} learning
        </span>
        <span>
          <Coin level="new" /> {m.new} new
        </span>
      </div>
    </div>
  );
}

/** Word diff: her answer vs the correct one. */
export function Diff({ answer, expected }: { answer: string; expected: string }): ReactElement {
  const a = answer.trim().split(/\s+/).filter(Boolean);
  const e = expected.trim().split(/\s+/).filter(Boolean);
  const na = a.map((w) => tokens(w).join(''));
  const ne = e.map((w) => tokens(w).join(''));
  // LCS on fuzzy-equal words
  const n = a.length;
  const m = e.length;
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = fuzzyEq(na[i], ne[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: ReactNode[] = [];
  let i = 0;
  let j = 0;
  let k = 0;
  while (i < n || j < m) {
    if (i < n && j < m && fuzzyEq(na[i], ne[j])) {
      out.push(<span key={k++}>{e[j]} </span>);
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      out.push(
        <span key={k++}>
          <span className="diff-ins">{e[j]}</span>{' '}
        </span>,
      );
      j++;
    } else {
      out.push(
        <span key={k++}>
          <span className="diff-del">{a[i]}</span>{' '}
        </span>,
      );
      i++;
    }
  }
  return (
    <p className="answerline" aria-label="Difference between your answer and the correct answer">
      {out}
    </p>
  );
}

export function Sparkline({ values }: { values: number[] }): ReactElement | null {
  if (!values.length) return null;
  const w = 90;
  const h = 26;
  const pts = values.slice(-10);
  const step = pts.length > 1 ? w / (pts.length - 1) : 0;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${(h - 3 - (v / 100) * (h - 6)).toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg className="sparkline" viewBox={`-3 0 ${w + 6} ${h}`} role="img" aria-label={`Blurt scores: ${pts.join(', ')} percent`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={(pts.length - 1) * step} cy={h - 3 - (last / 100) * (h - 6)} r="3" fill="currentColor" />
    </svg>
  );
}

export function PageHead({ title, back, sub, children }: { title: ReactNode; back?: string; sub?: ReactNode; children?: ReactNode }): ReactElement {
  return (
    <header className="pagehead">
      {back && (
        <a className="btn btn--ghost" href={back} aria-label="Back">
          <BackIcon />
        </a>
      )}
      <div className="grow">
        <h1 className={`pagetitle${typeof title === 'string' && title.length > 24 ? ' pagetitle--long' : ''}`}>{title}</h1>
        {sub && <p className="subtitle">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

function beep(): void {
  try {
    navigator.vibrate?.([180, 80, 180]);
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 1);
  } catch {
    /* no sound available */
  }
}

/** Optional 25/5 focus timer with fixed breaks (R13). */
export function FocusTimer({ focusMin, breakMin }: { focusMin: number; breakMin: number }): ReactElement {
  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [left, setLeft] = useState(focusMin * 60);
  const [running, setRunning] = useState(false);
  const end = useRef(0);
  useEffect(() => {
    if (!running) setLeft((phase === 'focus' ? focusMin : breakMin) * 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMin, breakMin]);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((end.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        beep();
        const next = phase === 'focus' ? 'break' : 'focus';
        setPhase(next);
        const secs = (next === 'focus' ? focusMin : breakMin) * 60;
        end.current = Date.now() + secs * 1000;
        setLeft(secs);
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [running, phase, focusMin, breakMin]);
  const start = () => {
    end.current = Date.now() + left * 1000;
    setRunning(true);
  };
  const reset = () => {
    setRunning(false);
    setPhase('focus');
    setLeft(focusMin * 60);
  };
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className="timer">
      <ClockIcon />
      <div>
        <div className="timer__clock" aria-live="off">
          {mm}:{ss}
        </div>
        <div className="label muted">{phase === 'focus' ? `Focus ${focusMin} min` : `Break ${breakMin} min, stand up and stretch`}</div>
      </div>
      <div className="row" style={{ marginLeft: 'auto' }}>
        {running ? (
          <button className="btn btn--small" onClick={() => setRunning(false)}>
            Pause
          </button>
        ) : (
          <button className="btn btn--small btn--primary" onClick={start}>
            {left === (phase === 'focus' ? focusMin : breakMin) * 60 ? 'Start' : 'Resume'}
          </button>
        )}
        <button className="btn btn--small" onClick={reset}>
          Reset
        </button>
      </div>
    </div>
  );
}
