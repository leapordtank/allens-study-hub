import type { ReactElement } from 'react';
import { href } from '../../router';
import { useLive, useSettings } from '../hooks';
import { loadPlanInputs } from '../data';
import { buildPlan, streak, type PlanItem } from '../../core/plan';
import { localDate, prettyDate } from '../../core/dates';
import { BlurtIcon, BrandMark, CheckIcon, FlameIcon, FolderIcon, LearnIcon, ReciteIcon } from '../components/Icons';
import { FocusTimer, MasteryBar } from '../components/Bits';

const ICON = { blurt: BlurtIcon, learn: LearnIcon, new: LearnIcon, read: ReciteIcon, recite: ReciteIcon } as const;

function startHref(i: PlanItem): string {
  switch (i.kind) {
    case 'blurt':
      return href('blurt', i.packId, i.lessonId);
    case 'learn':
      return href('learn', i.packId, i.lessonId) + '?mode=due&go=1';
    case 'new':
      return href('learn', i.packId, i.lessonId) + `?mode=new&n=${i.count}&go=1`;
    case 'read':
    case 'recite':
      return href('recite', i.packId, i.lessonId);
  }
}

function examChip(examIn?: number): ReactElement | null {
  if (examIn === undefined) return null;
  const t = examIn === 0 ? 'Exam today' : examIn === 1 ? 'Exam tomorrow' : `Exam in ${examIn} days`;
  return <span className="chip chip--deadline">{t}</span>;
}

export function Today(): ReactElement {
  const settings = useSettings();
  const data = useLive(loadPlanInputs, []);
  const today = localDate();
  const now = new Date();
  if (!data) return <p className="muted">Loading…</p>;
  const plan = buildPlan({ packs: data.packs, today, newPerDay: settings.newPerDay, mcFirst: settings.mcFirst, logsToday: data.logsToday });
  const st = streak(data.studyDates, today);
  return (
    <>
      <div className="dayhead">
        <div className="daynum" aria-hidden>
          {now.getDate()}
        </div>
        <div className="grow">
          <div className="dayname">{now.toLocaleDateString('en-US', { weekday: 'long' })}, {now.toLocaleDateString('en-US', { month: 'long' })}</div>
          <h1 className="pagetitle">Today</h1>
        </div>
        {st > 0 && (
          <span className="streak" title="Days in a row you studied">
            <FlameIcon /> {st}-day streak
          </span>
        )}
      </div>

      {data.packs.length === 0 && (
        <section className="panel empty">
          <BrandMark />
          <h2 className="sectiontitle">Welcome to Study Hub</h2>
          <p>Import a .reviewpack.json, .docx or Quizlet .tsv to start.</p>
          <a className="btn btn--primary" href={href('import')}>
            <FolderIcon /> Import a file
          </a>
        </section>
      )}

      {data.packs.length > 0 && plan.allDone && (
        <section className="panel">
          <div className="row">
            <CheckIcon className="donecheck" />
            <div className="grow">
              <h2 className="sectiontitle" style={{ margin: 0 }}>
                You&apos;re done for today ✓
              </h2>
              <p style={{ margin: '4px 0 0' }}>{plan.nextReview ? `Next review: ${prettyDate(plan.nextReview, today)}.` : 'Nice work.'}</p>
            </div>
          </div>
        </section>
      )}

      {plan.packs.map((pp) => (
        <section className="panel" key={pp.packId} aria-label={pp.title}>
          <div className="planpack__head">
            <h2 className="planpack__title">
              <a href={href('pack', pp.packId)} style={{ textDecoration: 'none' }}>
                {pp.title}
              </a>
            </h2>
            {examChip(pp.examIn)}
          </div>
          <MasteryBar m={pp.mastery} />
          {pp.examTomorrow && (
            <div className="banner" style={{ marginTop: 12, marginBottom: 0 }}>
              <div className="banner__body">
                <strong>Exam tomorrow:</strong> do the full relearning pass tonight, sleep, then a 15-min top-up in the morning. No all-nighter.
              </div>
            </div>
          )}
          {pp.examToday && (
            <div className="banner" style={{ marginTop: 12, marginBottom: 0 }}>
              <div className="banner__body">
                <strong>Exam today:</strong> a quick top-up of the cards you missed recently, then go. You&apos;ve got this.
              </div>
            </div>
          )}
          {pp.items.length > 0 ? (
            <ul className="planlist">
              {pp.items.map((i) => {
                const Icon = ICON[i.kind];
                return (
                  <li key={i.key} className={`planitem${i.done ? ' is-done' : ''}`}>
                    <Icon className="planitem__icon" />
                    <div className="planitem__text">
                      <div className="planitem__label">{i.kind === 'blurt' ? 'Blurt: write what you remember' : i.label}</div>
                      <div className="planitem__lesson">
                        {i.lessonTitle}
                        {!i.done && i.minutes > 0 && ` · ~${i.minutes} min`}
                      </div>
                    </div>
                    {i.done ? (
                      <CheckIcon className="donecheck" aria-label="Done" role="img" />
                    ) : (
                      <a className="btn btn--primary btn--small" href={startHref(i)} aria-label={`Start ${i.label} for ${i.lessonTitle}`}>
                        Start
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted" style={{ marginBottom: 0 }}>
              Nothing due in this pack today.
            </p>
          )}
        </section>
      ))}

      {data.packs.length > 0 && (
        <section className="panel">
          <FocusTimer focusMin={settings.focusMin} breakMin={settings.breakMin} />
        </section>
      )}
    </>
  );
}
