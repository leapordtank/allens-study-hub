import type { ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { ACHIEVEMENTS, QUEST_POOL, ghostRace, goalProgress, levelInfo } from '../../core/gamify';
import { localDate } from '../../core/dates';
import { Icon } from '../../os/icons';
import { Progress } from '../shared/Bits';
import type { Rewards } from '../../core/rewards';

export function QuestList({ r }: { r: Rewards }): ReactElement {
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} data-testid="quests">
      {r.quests.list.map((q) => {
        const def = QUEST_POOL.find((d) => d.id === q.id);
        if (!def) return null;
        return (
          <li key={q.id} className="row" style={{ padding: '3px 0', flexWrap: 'nowrap' }}>
            <span style={{ color: q.done ? 'var(--success)' : undefined, fontWeight: 'bold', width: 16 }}>{q.done ? '✓' : '○'}</span>
            <span className="grow" style={{ textDecoration: q.done ? 'line-through' : undefined }}>
              {def.label}
            </span>
            <span className="muted">
              {q.progress}/{def.target} · +{def.xp} XP
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function GhostRace({ r }: { r: Rewards }): ReactElement {
  const g = ghostRace(r, localDate());
  const max = Math.max(g.thisWeek, g.lastWeek, 1);
  return (
    <div data-testid="ghost">
      <div className="ghost">
        <span>This week</span>
        <i style={{ width: `${(g.thisWeek / max) * 100}%` }} />
        <span>{g.thisWeek} XP</span>
        <span>Last week</span>
        <i className="past" style={{ width: `${(g.lastWeek / max) * 100}%` }} />
        <span>{g.lastWeek} XP</span>
      </div>
      <p style={{ margin: '4px 0 0' }}>
        {g.diff > 0 ? `You're ${g.diff} XP ahead of last-week you.` : g.diff < 0 ? `${-g.diff} XP to catch last-week you.` : 'Neck and neck with last-week you.'}
      </p>
    </div>
  );
}

/** Daily goal ring (SVG). */
export function GoalRing({ pct, size = 18, label }: { pct: number; size?: number; label?: string }): ReactElement {
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `Daily goal ${pct}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--shadow)" strokeWidth="3" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={pct >= 100 ? 'var(--success)' : 'var(--progress)'}
        strokeWidth="3"
        strokeDasharray={`${(Math.min(100, pct) / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

export function Trophies(): ReactElement {
  const s = useSettings();
  const r = useLive(() => repo.getRewards(), []);
  if (!r) return <div className="winbody winbody--pad">Loading…</div>;
  const lv = levelInfo(r.xpTotal);
  const goal = goalProgress(r, localDate(), s.goalXp);
  return (
    <div className="winbody winbody--pad stack">
      <fieldset className="group" style={{ margin: 0 }}>
        <legend>Level</legend>
        <div className="row">
          <Icon name="trophy" size={32} />
          <div className="grow">
            <strong style={{ fontSize: 18 }} data-testid="level">
              Level {lv.level}
            </strong>
            <div className="muted">
              {lv.into} / {lv.need} XP to level {lv.level + 1} · {r.xpTotal} XP total
            </div>
            <Progress value={lv.into} max={lv.need} label="Level progress" />
          </div>
        </div>
      </fieldset>
      <fieldset className="group" style={{ margin: 0 }}>
        <legend>Today</legend>
        <div className="row">
          <GoalRing pct={goal.pct} size={34} />
          <span>
            Daily goal: {goal.xp} / {s.goalXp} XP{goal.over ? ` (+${goal.over}%)` : ''}
          </span>
        </div>
        <QuestList r={r} />
      </fieldset>
      <fieldset className="group" style={{ margin: 0 }}>
        <legend>Ghost race</legend>
        <GhostRace r={r} />
      </fieldset>
      <fieldset className="group" style={{ margin: 0 }}>
        <legend>Achievements</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
          {ACHIEVEMENTS.map((a) => {
            const on = r.achievements[a.id];
            return (
              <div key={a.id} className="row" style={{ flexWrap: 'nowrap', opacity: on ? 1 : 0.45 }} title={a.desc} data-testid={`ach-${a.id}`}>
                <Icon name="trophy" size={24} />
                <div>
                  <strong>{a.label}</strong>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {on ? `Earned ${on}` : a.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
