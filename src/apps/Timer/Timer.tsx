import { useMemo, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { choosePreset, flowBreak, resetTimer, setWorkingOn, skipTimer, toggleTimer, useTimer } from '../../os/timerService';
import { BREAK_TIPS, CUSTOM_DESC, FLOW_DESC, PRESETS, fmt, isBreak, lengthsOf, phaseLabel, remaining, type Lengths, type PresetId } from '../../core/timer';
import { Progress, Select } from '../shared/Bits';
import { addDays, localDate } from '../../core/dates';

export function TimerApp(): ReactElement {
  const { state, now } = useTimer();
  const s = useSettings();
  const [tab, setTab] = useState<'timer' | 'stats' | 'options'>('timer');
  const packs = useLive(repo.allPacks, []) ?? [];
  const L = lengthsOf(state);
  const total = state.phase === 'flow' || state.phase === 'idle' ? 0 : state.durationMs;
  const rem = remaining(state, now);
  const live = state.phase !== 'idle';
  const running = state.running;
  const desc = state.preset === 'flow' ? FLOW_DESC : state.preset === 'custom' ? CUSTOM_DESC : PRESETS[state.preset].desc;
  const dots = state.preset === 'flow' ? [] : Array.from({ length: L.every }, (_, i) => i < state.cycle % L.every || (state.phase === 'long' && i < L.every));
  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'SELECT') {
          e.preventDefault();
          toggleTimer();
        }
      }}
      data-testid="timer-app"
    >
      <div className="tabs" role="tablist">
        {(['timer', 'stats', 'options'] as const).map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'timer' ? 'Timer' : t === 'stats' ? 'Stats' : 'Options'}
          </button>
        ))}
      </div>
      <div className="winbody tabpanel" role="tabpanel">
        {tab === 'timer' && (
          <div className="stack">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 44, fontWeight: 'bold', fontVariantNumeric: 'tabular-nums' }} data-testid="timer-readout" aria-live="off">
                {fmt(state.phase === 'idle' ? L.focus * 60000 : rem)}
              </div>
              <div style={{ fontWeight: 'bold', color: isBreak(state.phase) ? 'var(--success)' : undefined }} data-testid="timer-phase">
                {phaseLabel(state.phase)}
                {live && !running ? ' (paused)' : ''}
              </div>
            </div>
            {total > 0 && <Progress value={total - rem} max={total} label="Phase progress" />}
            {dots.length > 0 && (
              <div style={{ textAlign: 'center', letterSpacing: 4 }} aria-label={`Cycle ${state.cycle % L.every} of ${L.every}`}>
                {dots.map((d) => (d ? '●' : '○')).join(' ')}
              </div>
            )}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn btn--default" onClick={toggleTimer} data-testid="timer-start">
                {running ? 'Pause' : live ? 'Start' : 'Start'}
              </button>
              {state.phase === 'flow' ? (
                <button className="btn" onClick={() => flowBreak()} data-testid="timer-break">
                  Break
                </button>
              ) : (
                <button className="btn" onClick={() => skipTimer()} disabled={!live} data-testid="timer-skip">
                  Skip
                </button>
              )}
              <button className="btn" onClick={resetTimer} data-testid="timer-reset">
                Reset
              </button>
            </div>
            <div className="formgrid">
              <label>Preset:</label>
              <Select value={state.preset} onChange={(v) => choosePreset(v as PresetId)} label="Preset" testId="timer-preset">
                {Object.entries(PRESETS).map(([k, p]) => (
                  <option key={k} value={k}>
                    {p.name}
                  </option>
                ))}
                <option value="flow">Flowtime</option>
                <option value="custom">Custom</option>
              </Select>
              <label>Working on:</label>
              <Select value={state.workingOn ?? ''} onChange={(v) => setWorkingOn(v)} label="Working on">
                <option value="">(nothing chosen)</option>
                {packs.map((p) => [
                  <option key={p.id} value={`${p.id}|`}>
                    {p.title}
                  </option>,
                  ...p.data.lessons.map((l) => (
                    <option key={`${p.id}|${l.id}`} value={`${p.id}|${l.id}`}>
                      {'  '}
                      {l.title}
                    </option>
                  )),
                ])}
              </Select>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              {desc}
            </p>
            {state.preset === 'custom' && <CustomForm value={state.custom} />}
          </div>
        )}
        {tab === 'stats' && <FocusStats goal={s.dailyGoal} />}
        {tab === 'options' && (
          <div className="stack">
            <label className="check">
              <input type="checkbox" checked={s.autoBreaks} onChange={(e) => repo.setSetting('autoBreaks', e.target.checked)} /> Auto-start breaks
            </label>
            <label className="check">
              <input type="checkbox" checked={s.autoFocus} onChange={(e) => repo.setSetting('autoFocus', e.target.checked)} /> Auto-start next focus
            </label>
            <label className="check">
              <input type="checkbox" checked={s.sound} onChange={(e) => repo.setSetting('sound', e.target.checked)} /> Chime when a phase ends
            </label>
            <label className="check">
              <input type="checkbox" checked={s.vibrate} onChange={(e) => repo.setSetting('vibrate', e.target.checked)} /> Vibrate (phones)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={s.notify}
                onChange={async (e) => {
                  if (e.target.checked && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
                    const p = await Notification.requestPermission().catch(() => 'denied');
                    await repo.setSetting('notifyAsked', true);
                    return repo.setSetting('notify', p === 'granted');
                  }
                  repo.setSetting('notify', e.target.checked);
                }}
              />{' '}
              System notification
            </label>
            <div className="row">
              <label htmlFor="goal">Daily focus goal (min):</label>
              <input id="goal" className="field" type="number" min={10} max={600} step={10} value={s.dailyGoal} onChange={(e) => repo.setSetting('dailyGoal', Math.max(10, Number(e.target.value) || 100))} style={{ width: 80 }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CustomForm({ value }: { value: Lengths }): ReactElement {
  const [v, setV] = useState(value);
  const f = (k: keyof Lengths, label: string, min: number, max: number) => (
    <>
      <label htmlFor={`c-${k}`}>{label}</label>
      <input id={`c-${k}`} className="field" type="number" min={min} max={max} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} style={{ width: 70 }} data-testid={`custom-${k}`} />
    </>
  );
  return (
    <fieldset className="group">
      <legend>Custom</legend>
      <div className="formgrid">
        {f('focus', 'Focus (1–120 min):', 1, 120)}
        {f('short', 'Short break (1–30):', 1, 30)}
        {f('long', 'Long break (5–60):', 5, 60)}
        {f('every', 'Long break every (2–8):', 2, 8)}
      </div>
      <div className="row row--end" style={{ marginTop: 6 }}>
        <button className="btn btn--small" onClick={() => choosePreset('custom', v)} data-testid="custom-apply">
          Apply
        </button>
      </div>
    </fieldset>
  );
}

function FocusStats({ goal }: { goal: number }): ReactElement {
  const today = localDate();
  const logs = useLive(() => repo.focusSince(addDays(today, -6)), []) ?? [];
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), [today]);
  const per = days.map((d) => logs.filter((l) => l.date === d).reduce((a, l) => a + l.minutes, 0));
  const max = Math.max(goal, ...per, 1);
  const bySubject = new Map<string, number>();
  logs.filter((l) => l.date === today).forEach((l) => bySubject.set(l.subject ?? 'Not chosen', (bySubject.get(l.subject ?? 'Not chosen') ?? 0) + l.minutes));
  return (
    <div className="stack">
      <p style={{ margin: 0 }}>
        Today: <strong>{Math.round(per[6])}</strong> of {goal} focus minutes
      </p>
      <div className="bars" aria-label="Focus minutes, last 7 days">
        {days.map((d, i) => (
          <div key={d} title={`${d}: ${Math.round(per[i])} min`}>
            <i style={{ height: `${(per[i] / max) * 60}px` }} />
            <span>{new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
          </div>
        ))}
      </div>
      <div>
        <strong>Today by subject</strong>
        {bySubject.size === 0 ? (
          <p className="muted" style={{ margin: '2px 0' }}>
            No focus time logged yet.
          </p>
        ) : (
          <ul style={{ margin: '2px 0', paddingLeft: 18 }}>
            {[...bySubject].map(([k, v]) => (
              <li key={k}>
                {k}: {Math.round(v)} min
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function BreakTip(): ReactElement {
  const win = useWin();
  const { state, now } = useTimer();
  const [tip] = useState(() => BREAK_TIPS[Math.floor(Date.now() / 60000) % BREAK_TIPS.length]);
  return (
    <div className="winbody winbody--pad">
      <p style={{ marginTop: 0, fontSize: '1.15em' }}>
        <strong>Break time 🙂</strong> {isBreak(state.phase) ? fmt(remaining(state, now)) : ''}
      </p>
      <p>{tip}</p>
      <p className="muted">If you can, give your eyes a rest from your phone too. Breaks away from screens usually leave you more refreshed.</p>
      <div className="row row--end">
        <button className="btn btn--default" onClick={win.close}>
          OK
        </button>
      </div>
    </div>
  );
}
