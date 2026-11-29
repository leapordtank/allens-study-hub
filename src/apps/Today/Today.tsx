import { useEffect, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { buildPlan, type PlanItem, type PlanPackInput } from '../../core/plan';
import { addDays, daysBetween, localDate, prettyDate } from '../../core/dates';
import { Icon, type IconName } from '../../os/icons';
import { MasteryBar } from '../shared/Bits';
import { repairDay } from '../../core/rewards';
import { alertBox, confirmBox } from '../../os/Dialog';

const ICON: Record<PlanItem['kind'], IconName> = { blurt: 'blurt', learn: 'learn', new: 'learn', read: 'recite', recite: 'recite' };

function startItem(i: PlanItem): void {
  switch (i.kind) {
    case 'blurt':
      return void open('blurt', { packId: i.packId, lessonId: i.lessonId });
    case 'learn':
      return void open('learn', { packId: i.packId, lessonId: i.lessonId, scope: 'lesson', autostart: true });
    case 'new':
      return void open('learn', { packId: i.packId, lessonId: i.lessonId, scope: 'lesson', autostart: true });
    case 'read':
    case 'recite':
      return void open('document', { id: i.packId, lessonId: i.lessonId, cover: true });
  }
}

async function loadPlan(): Promise<{ packs: PlanPackInput[]; focusToday: number; logsToday: Awaited<ReturnType<typeof repo.logsSince>> }> {
  const packs = await repo.allPacks();
  const out: PlanPackInput[] = [];
  for (const pack of packs) out.push({ pack, states: await repo.statesFor(pack.id), lessonStates: await repo.lessonStatesFor(pack.id) });
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const logsToday = await repo.logsSince(start.getTime());
  const focusToday = (await repo.focusSince(localDate())).reduce((a, f) => a + f.minutes, 0);
  return { packs: out, logsToday, focusToday };
}

export function Today(): ReactElement {
  const win = useWin();
  const s = useSettings();
  const data = useLive(loadPlan, []);
  const rewards = useLive(() => repo.getRewards(), []);
  const [history, setHistory] = useState(false);
  const today = localDate();
  useEffect(() => {
    win.setTitle(`Today — ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}`);
  }, []);
  if (!data) return <div className="winbody winbody--pad">Loading…</div>;
  const plan = buildPlan({ packs: data.packs, today, newPerDay: s.newPerDay, mcFirst: s.answerStyle !== 'type', logsToday: data.logsToday });
  return (
    <>
      <div className="winbody" style={{ padding: 4, gap: 6 }}>
        {data.packs.length === 0 && (
          <div className="page" style={{ padding: 12 }}>
            <p className="row" style={{ marginTop: 0 }}>
              <Icon name="info" size={32} /> Welcome to Study Hub. Import a .reviewpack.json, .docx or Quizlet .tsv to start.
            </p>
            <button className="btn btn--default" onClick={() => open('import')}>
              Import files…
            </button>
          </div>
        )}
        {data.packs.length > 0 && plan.allDone && (
          <div className="page" style={{ padding: 10 }} data-testid="all-done">
            <strong>Done for today ✓</strong>
            {plan.nextReview ? ` — next review ${prettyDate(plan.nextReview, today)}.` : ''}
          </div>
        )}
        {plan.packs.map((pp) => (
          <fieldset className="group" key={pp.packId} style={{ margin: 0 }}>
            <legend>{pp.title}</legend>
            {pp.examIn !== undefined && (
              <p style={{ margin: '0 0 4px' }}>
                <strong>{pp.examIn === 0 ? 'Exam today' : pp.examIn === 1 ? 'Exam tomorrow' : `Exam in ${pp.examIn} days`}</strong>
              </p>
            )}
            <MasteryBar m={pp.mastery} />
            {pp.examTomorrow && (
              <p className="row" style={{ margin: '6px 0' }}>
                <Icon name="warning" /> Exam tomorrow: do the full relearning pass tonight, sleep, then a 15-min top-up in the morning. No all-nighter.
              </p>
            )}
            {pp.examToday && <p style={{ margin: '6px 0' }}>Exam today: a quick top-up of what you missed recently, then go. You&apos;ve got this.</p>}
            <div className="listview" style={{ marginTop: 6 }} role="list" aria-label={`Plan for ${pp.title}`}>
              {pp.items.length === 0 && <div style={{ padding: 6 }}>Nothing due in this pack today.</div>}
              {pp.items.map((i) => (
                <div key={i.key} role="listitem" className="row" style={{ padding: '4px 6px', borderBottom: '1px solid var(--rule)', flexWrap: 'nowrap' }}>
                  <Icon name={ICON[i.kind]} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ textDecoration: i.done ? 'line-through' : undefined }}>{i.kind === 'blurt' ? 'Blurt: write what you remember' : i.label}</div>
                    <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {i.lessonTitle}
                      {!i.done && i.minutes ? ` · ~${i.minutes} min` : ''}
                    </div>
                  </div>
                  {i.done ? (
                    <span style={{ color: 'var(--success)', fontWeight: 'bold' }} aria-label="Done">
                      ✓
                    </span>
                  ) : (
                    <button className="btn btn--small" onClick={() => startItem(i)} aria-label={`Start ${i.label} for ${i.lessonTitle}`} data-testid={`start-${i.kind}`}>
                      Start
                    </button>
                  )}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        {history && rewards && <StreakHistory days={rewards.streakDays} frozen={rewards.frozenDays} repairs={rewards.repairs} />}
      </div>
      <div className="statusbar" style={{ alignItems: 'center' }}>
        <span>
          🔥 {rewards?.streak ?? 0}-day streak{' '}
          <button className="btn btn--small" onClick={() => setHistory((h) => !h)} aria-pressed={history} style={{ marginLeft: 4 }}>
            History
          </button>
        </span>
        <span>
          Focus today: {Math.round(data.focusToday)} / {s.dailyGoal} min
        </span>
        <span><Icon name="shop" /> {rewards?.coins ?? 0}</span>
      </div>
    </>
  );
}

function StreakHistory({ days, frozen, repairs }: { days: string[]; frozen: string[]; repairs: number }): ReactElement {
  const today = localDate();
  const set = new Set(days);
  const fz = new Set(frozen);
  const cells = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  return (
    <fieldset className="group" style={{ margin: 0 }}>
      <legend>Streak history (last 4 weeks)</legend>
      <div className="calendar" role="grid" aria-label="Streak calendar">
        {cells.map((d) => {
          const age = daysBetween(d, today);
          const canRepair = !set.has(d) && age >= 1 && age <= 7;
          return (
            <button
              key={d}
              className={`btn${set.has(d) ? (fz.has(d) ? ' frozen' : ' on') : ''}`}
              title={set.has(d) ? (fz.has(d) ? `${d} (freeze)` : `${d} studied`) : canRepair ? `${d}: tap to repair` : d}
              onClick={async () => {
                if (!canRepair) return;
                if (!(await confirmBox('Repair streak', `Use a Streak Repair on ${prettyDate(d)}? You have ${repairs}.`, 'Repair', 'Cancel'))) return;
                const r = repairDay(await repo.getRewards(), d, today);
                if (!r.ok) return alertBox('Repair streak', r.reason ?? "Can't repair that day.", 'info');
                await repo.putRewards(r.rewards);
              }}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="muted" style={{ margin: '4px 0 0' }}>
        A day counts after 10 questions. Missed a day in the last week? Tap it to repair it (Shop → Streak Repair). Freezes cover one missed day automatically.
      </p>
    </fieldset>
  );
}
