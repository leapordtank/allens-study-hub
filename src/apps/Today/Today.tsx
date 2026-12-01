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
import { goalProgress, levelInfo } from '../../core/gamify';
import { GhostRace, GoalRing, QuestList } from '../Trophies/Trophies';
import { mastery } from '../../core/scheduler';
import { learnableCards } from '../../core/exclude';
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
  const goal = rewards ? goalProgress(rewards, today, s.goalXp) : { xp: 0, pct: 0, over: 0 };
  const plan = buildPlan({ packs: data.packs, today, newPerDay: s.newPerDay, mcFirst: s.answerStyle !== 'type', logsToday: data.logsToday });
  const nearest = plan.packs[0]?.packId ?? data.packs[0]?.pack.id;
  return (
    <>
      <div className="winbody" style={{ padding: 4, gap: 6 }}>
        {data.packs.length === 0 && (
          <div className="page" style={{ padding: 12 }}>
            <p className="row" style={{ marginTop: 0 }}>
              <Icon name="info" size={32} /> Welcome to Study Hub. Make your own reviewer, or import a Word file, .reviewpack.json or Quizlet .tsv.
            </p>
            <div className="row">
              <button className="btn btn--default" onClick={() => open('quickadd')} data-testid="today-make">
                Make my own reviewer
              </button>
              <button className="btn" onClick={() => open('import')}>
                Import files…
              </button>
            </div>
          </div>
        )}
        {data.packs.length > 0 && plan.allDone && (
          <div className="page" style={{ padding: 10 }} data-testid="all-done">
            <strong>Done for today ✓</strong>
            {plan.nextReview ? ` — next review ${prettyDate(plan.nextReview, today)}.` : ''}
          </div>
        )}
        {data.packs.length > 0 && (
          <button className="btn btn--default study-now" onClick={() => open('learn', { packId: nearest, scope: plan.allDone ? 'weakest' : 'pack', autostart: true })} data-testid="study-now">
            <Icon name="learn" /> Study now
            <span className="muted"> {plan.allDone ? 'Weakest cards' : 'Due cards first, then new ones'}</span>
          </button>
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
            <MasteryMap pack={data.packs.find((x) => x.pack.id === pp.packId)!} />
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
        {data.packs.length > 0 && (plan.allDone || plan.packs.every((pp) => !pp.items.some((i) => !i.done))) && (
          <fieldset className="group" style={{ margin: 0 }} data-testid="extra-practice">
            <legend>Extra practice (study as much as you want)</legend>
            <p className="muted" style={{ margin: '0 0 4px' }}>
              Early practice never hurts your schedule: a card only moves up once enough time has passed.
            </p>
            <div className="row">
              <button className="btn btn--small" onClick={() => open('learn', { packId: nearest, scope: 'endless', autostart: true })} data-testid="extra-endless">
                <Icon name="learn" /> Endless
              </button>
              <button className="btn btn--small" onClick={() => open('learn', { packId: nearest, scope: 'weakest', autostart: true })} data-testid="extra-weakest">
                Weakest 20
              </button>
              <button className="btn btn--small" onClick={() => open('learn', { packId: nearest, speed: true })}>
                Speed run
              </button>
            </div>
          </fieldset>
        )}
        {rewards && data.packs.length > 0 && (
          <fieldset className="group" style={{ margin: 0 }}>
            <legend>Goals</legend>
            <div className="row" style={{ marginBottom: 4 }}>
              <GoalRing pct={goal.pct} size={30} />
              <span className="grow">
                Daily goal: {goal.xp} / {s.goalXp} XP{goal.over ? ` (+${goal.over}%)` : ''}
                {s.simple ? '' : ` · Level ${levelInfo(rewards.xpTotal).level}`}
              </span>
              {!s.simple && (
                <button className="btn btn--small" onClick={() => open('trophy')}>
                  <Icon name="trophy" /> Trophies
                </button>
              )}
            </div>
            {!s.simple && (
              <>
                <QuestList r={rewards} />
                <div style={{ marginTop: 6 }}>
                  <GhostRace r={rewards} />
                </div>
              </>
            )}
          </fieldset>
        )}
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
        {!s.simple && <span><Icon name="shop" /> {rewards?.coins ?? 0}</span>}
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

/** Mastery map: each lesson is a row of squares, one per card, coloured by box. Tap a lesson → its weakest cards. */
function MasteryMap({ pack }: { pack: PlanPackInput }): ReactElement {
  const cards = learnableCards(pack.pack.data);
  return (
    <div style={{ marginTop: 6 }} data-testid="mastery-map">
      {pack.pack.data.lessons.map((l) => {
        const cs = cards.filter((c) => c.lesson === l.id);
        if (!cs.length) return null;
        return (
          <button
            key={l.id}
            className="btn btn--flat"
            style={{ display: 'flex', width: '100%', gap: 6, alignItems: 'center', justifyContent: 'flex-start', padding: '2px 0', minHeight: 24, whiteSpace: 'normal', textAlign: 'left' }}
            onClick={() => open('learn', { packId: pack.pack.id, scope: 'weakest', lessonId: l.id, autostart: true })}
            title={`${l.title}: tap to practise its weakest cards`}
          >
            <span style={{ width: 120, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title}</span>
            <span className="mastery-map" aria-label={`${l.title} mastery`}>
              {cs.map((c) => {
                const box = pack.states.get(c.id)?.box ?? 0;
                return <i key={c.id} className={`box-${box}`} title={`${mastery(box)}`} />;
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}
