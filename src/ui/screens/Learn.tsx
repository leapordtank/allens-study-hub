import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { go, href } from '../../router';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../hooks';
import type { AnswerWith, Card, CardState, PackRecord } from '../../types';
import { localDate, prettyDate } from '../../core/dates';
import { isDue, newState } from '../../core/scheduler';
import { stripMarkup } from '../../core/markup';
import { hardest, sessionOutcome, startSession, type Session, type SessionCard } from '../../core/learnSession';
import { PageHead } from '../components/Bits';
import { StarBuddy } from '../components/Icons';
import { Window } from '../components/Toast';
import { Runner } from './LearnRunner';

interface Props {
  packId: string;
  lessonId: string;
  query: URLSearchParams;
}

type Mode = 'auto' | 'due' | 'new' | 'practice';

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Which cards go into this session. */
function choosePool(pack: PackRecord, lessonId: string, states: Map<string, CardState>, mode: Mode, newCap: number, n?: number): Card[] {
  const today = localDate();
  const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
  const cards = pack.data.cards.filter((c) => lessonId === 'all' || c.lesson === lessonId);
  const due = shuffle(cards.filter((c) => states.has(c.id) && isDue(states.get(c.id)!, today, exam)));
  const fresh = cards.filter((c) => (states.get(c.id)?.box ?? 0) === 0 && !due.includes(c));
  if (mode === 'practice') return lessonId === 'all' ? shuffle(cards) : cards;
  if (mode === 'due') return due;
  const cap = n ?? newCap;
  if (mode === 'new') return fresh.slice(0, cap);
  const pool = [...due, ...fresh.slice(0, cap)];
  return lessonId === 'all' ? shuffle(pool) : pool;
}

export function Learn({ packId, lessonId, query }: Props): ReactElement {
  const settings = useSettings();
  const pack = useLive(() => repo.getPack(packId), [packId]);
  const [states, setStates] = useState<Map<string, CardState>>();
  const [answerWith, setAnswerWith] = useState<AnswerWith | null>(null);
  const [mcFirst, setMcFirst] = useState<boolean | null>(null);
  const [lesson, setLesson] = useState(lessonId);
  const [activeSize, setActiveSize] = useState(7);
  const [session, setSession] = useState<Session | null>(null);
  const [pool, setPool] = useState<Card[]>([]);
  const [summary, setSummary] = useState<{ ms: number; hard: SessionCard[]; next?: string; practice: boolean } | null>(null);
  const [newLeft, setNewLeft] = useState<number | null>(null);
  const mode = (query.get('mode') as Mode) || 'auto';
  const autoGo = query.get('go') === '1';
  const [practice, setPractice] = useState(mode === 'practice');

  useEffect(() => {
    repo.statesFor(packId).then(setStates);
    repo.allStates().then((all) => {
      const today = localDate();
      setNewLeft(all.filter((s) => s.introduced === today).length);
    });
  }, [packId]);

  const aw = answerWith ?? settings.answerWith;
  const mc = mcFirst ?? settings.mcFirst;
  const newCap = Math.max(0, settings.newPerDay - (newLeft ?? 0));

  const begin = useCallback(
    (forcePractice = false) => {
      if (!pack || !states) return;
      const pr = forcePractice || practice;
      const n = query.get('n') ? Number(query.get('n')) : undefined;
      const p = choosePool(pack, lesson, states, pr ? 'practice' : mode === 'practice' ? 'auto' : mode, newCap, n);
      if (!p.length) return;
      setPractice(pr);
      setPool(p);
      const termOnly = new Set(p.filter((c) => c.kind === 'Q').map((c) => c.id));
      const st: Record<string, CardState | undefined> = {};
      p.forEach((c) => (st[c.id] = states.get(c.id)));
      setSession(startSession(p.map((c) => c.id), st, { mcFirst: mc, activeSize, answerWith: aw, termOnly }));
    },
    [pack, states, practice, lesson, mode, newCap, query, mc, activeSize, aw],
  );

  const started = useRef(false);
  useEffect(() => {
    if (autoGo && !started.current && pack && states && newLeft !== null) {
      started.current = true;
      begin();
    }
  }, [autoGo, pack, states, newLeft, begin]);

  if (!pack || !states || newLeft === null) return <p className="muted">Loading…</p>;
  const lessons = pack.data.lessons;
  const lessonIdx = lessons.findIndex((l) => l.id === lesson);
  const lessonTitle = lesson === 'all' ? 'All lessons (exam rehearsal)' : lessons[lessonIdx]?.title ?? '';

  const finish = async (s: Session, quit: boolean) => {
    const today = localDate();
    const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
    if (!practice) {
      const st: Record<string, CardState | undefined> = {};
      pool.forEach((c) => (st[c.id] = states.get(c.id)));
      const { updates } = sessionOutcome(s, st, (id) => newState(pack.id, id, today), today, exam);
      if (updates.length) await repo.putStates(updates);
      const next = updates
        .map((u) => u.due)
        .filter((d) => d > today)
        .sort()[0];
      if (!quit) setSummary({ ms: Date.now() - s.startedAt, hard: hardest(s), next, practice });
    } else if (!quit) setSummary({ ms: Date.now() - s.startedAt, hard: hardest(s), practice });
    if (quit) go(href('today'));
  };

  if (summary) {
    const mins = Math.max(1, Math.round(summary.ms / 60000));
    return <Summary pack={pack} lessonTitle={lessonTitle} mins={mins} total={pool.length} hard={summary.hard} next={summary.next} practice={summary.practice} />;
  }

  if (!session) {
    const preview = choosePool(pack, lesson, states, practice ? 'practice' : mode === 'practice' ? 'auto' : mode, newCap, query.get('n') ? Number(query.get('n')) : undefined);
    return (
      <>
        <PageHead title="Learn" back={href('pack', pack.id)} sub={pack.title} />
        <Window title="Set up this round">
          <label className="field">
            <span className="label">Lesson</span>
            <select className="select" value={lesson} onChange={(e) => setLesson(e.target.value)}>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
              <option value="all">All lessons (exam rehearsal)</option>
            </select>
          </label>
          <div className="field">
            <span className="label">Answer with</span>
            <div className="seg" role="group" aria-label="Answer with">
              {(['term', 'definition', 'both'] as const).map((v) => (
                <button key={v} aria-pressed={aw === v} onClick={() => setAnswerWith(v)}>
                  {v === 'term' ? 'Term' : v === 'definition' ? 'Definition' : 'Both'}
                </button>
              ))}
            </div>
          </div>
          <label className="check">
            <input type="checkbox" checked={mc} onChange={(e) => setMcFirst(e.target.checked)} /> Start with multiple choice
          </label>
          <label className="field">
            <span className="label">Cards this round</span>
            <select className="select" value={activeSize} onChange={(e) => setActiveSize(Number(e.target.value))}>
              {[5, 7, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {preview.length ? (
            <p className="muted">
              {preview.length} card{preview.length === 1 ? '' : 's'} ready
              {practice ? ' (practice: your schedule is not changed)' : ''}.
            </p>
          ) : (
            <p>Nothing due here right now ✓. You can practise anyway; it won&apos;t change your schedule.</p>
          )}
          <div className="row row--end">
            {!preview.length && (
              <button className="btn" onClick={() => begin(true)}>
                Practise anyway
              </button>
            )}
            <button className="btn btn--primary" disabled={!preview.length} onClick={() => begin()}>
              Start
            </button>
          </div>
        </Window>
      </>
    );
  }

  return (
    <Runner
      key={pool.map((c) => c.id).join()}
      pack={pack}
      pool={pool}
      session={session}
      setSession={setSession}
      lessonLabel={lesson === 'all' ? 'Exam rehearsal' : `Lesson ${lessonIdx + 1}`}
      lessonOf={`${lessonIdx + 1} of ${lessons.length}`}
      onFinish={finish}
      practice={practice}
    />
  );
}

function Summary({
  pack,
  lessonTitle,
  mins,
  total,
  hard,
  next,
  practice,
}: {
  pack: PackRecord;
  lessonTitle: string;
  mins: number;
  total: number;
  hard: SessionCard[];
  next?: string;
  practice: boolean;
}): ReactElement {
  const [open, setOpen] = useState<string | null>(null);
  const cards = new Map(pack.data.cards.map((c) => [c.id, c]));
  const today = localDate();
  return (
    <>
      <section className="card">
        <div className="card__band">
          <span>Round complete</span>
          <span>{lessonTitle}</span>
        </div>
        <div className="card__inner" style={{ textAlign: 'center', padding: 14 }}>
          <StarBuddy className="summary-star anim-hop" />
          <h1 className="pagetitle" style={{ margin: '8px 0' }}>
            Nice work!
          </h1>
          <div className="statgrid" style={{ textAlign: 'left' }}>
            <div className="stat">
              <div className="stat__num">{total}</div>
              <div className="label">cards</div>
            </div>
            <div className="stat">
              <div className="stat__num">{mins} min</div>
              <div className="label">total time</div>
            </div>
            <div className="stat">
              <div className="stat__num">{practice ? '—' : next ? prettyDate(next, today) : '—'}</div>
              <div className="label">next review</div>
            </div>
          </div>
        </div>
        <div className="card__foot">Study Hub · {pack.title}</div>
      </section>
      {hard.length > 0 && (
        <section className="panel">
          <h2 className="sectiontitle" style={{ marginTop: 0 }}>
            Needed the most tries
          </h2>
          <ul className="cardlist">
            {hard.map((h) => {
              const c = cards.get(h.cardId);
              if (!c) return null;
              return (
                <li key={h.cardId}>
                  <button className="cardrow" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                    <div className="cardrow__body">
                      <div className="cardrow__term">{stripMarkup(c.term)}</div>
                      {open === c.id ? <div>{stripMarkup(c.prompt)}</div> : <div className="cardrow__prompt muted">{stripMarkup(c.prompt)}</div>}
                    </div>
                    <span className="cardrow__meta muted">
                      {h.misses} miss{h.misses === 1 ? '' : 'es'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="row row--end">
        <a className="btn" href={href('pack', pack.id)}>
          Open pack
        </a>
        <a className="btn btn--primary" href={href('today')}>
          Back to Today
        </a>
      </div>
    </>
  );
}
