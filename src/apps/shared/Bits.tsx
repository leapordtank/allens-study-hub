// Small shared widgets for apps.
import type { ReactElement, ReactNode } from 'react';
import { tokens } from '../../core/normalize';
import { fuzzyEq } from '../../core/fuzzy';
import type { PackRecord } from '../../types';

export function Select({ value, onChange, children, label, testId, style }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string; testId?: string; style?: React.CSSProperties }): ReactElement {
  return (
    <span className="selectwrap" style={style}>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} data-testid={testId}>
        {children}
      </select>
    </span>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label: string }): ReactElement {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function MasteryBar({ m }: { m: { new: number; learning: number; mastered: number } }): ReactElement {
  const total = m.new + m.learning + m.mastered || 1;
  return (
    <div>
      <div className="mbar" role="img" aria-label={`${m.mastered} mastered, ${m.learning} learning, ${m.new} new`}>
        <i className="m-mastered" style={{ width: `${(m.mastered / total) * 100}%` }} />
        <i className="m-learning" style={{ width: `${(m.learning / total) * 100}%` }} />
      </div>
      <div className="muted" style={{ marginTop: 2 }}>
        {m.mastered} mastered · {m.learning} learning · {m.new} new
      </div>
    </div>
  );
}

/** Word diff: his answer vs the correct one. */
export function Diff({ answer, expected }: { answer: string; expected: string }): ReactElement {
  const a = answer.trim().split(/\s+/).filter(Boolean);
  const e = expected.trim().split(/\s+/).filter(Boolean);
  const na = a.map((w) => tokens(w).join(''));
  const ne = e.map((w) => tokens(w).join(''));
  const n = a.length;
  const m = e.length;
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = fuzzyEq(na[i], ne[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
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
  return <p style={{ margin: '4px 0' }}>{out}</p>;
}

export function Sparkline({ values }: { values: number[] }): ReactElement | null {
  if (!values.length) return null;
  const w = 90;
  const h = 22;
  const pts = values.slice(-10);
  const step = pts.length > 1 ? w / (pts.length - 1) : 0;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${(h - 2 - (v / 100) * (h - 4)).toFixed(1)}`).join(' ');
  return (
    <svg className="sparkline" viewBox={`-2 0 ${w + 4} ${h}`} role="img" aria-label={`Blurt scores: ${pts.join(', ')} percent`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** Pack + lesson pickers used by Learn / Blurt start screens. */
export function PackLessonPicker({
  packs,
  packId,
  lessonId,
  onPack,
  onLesson,
  allowAll,
}: {
  packs: PackRecord[];
  packId: string;
  lessonId: string;
  onPack: (id: string) => void;
  onLesson: (id: string) => void;
  allowAll?: boolean;
}): ReactElement {
  const pack = packs.find((p) => p.id === packId);
  return (
    <div className="formgrid">
      <label htmlFor="pick-pack">Pack:</label>
      <Select value={packId} onChange={onPack} label="Pack" testId="pick-pack">
        {packs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </Select>
      <label>Lesson:</label>
      <Select value={lessonId} onChange={onLesson} label="Lesson" testId="pick-lesson">
        {allowAll && <option value="">Whole pack</option>}
        {pack?.data.lessons.map((l) => (
          <option key={l.id} value={l.id}>
            {l.title}
          </option>
        ))}
      </Select>
    </div>
  );
}
