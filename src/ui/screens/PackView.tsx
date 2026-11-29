import { useEffect, useState, type ReactElement } from 'react';
import { go, href } from '../../router';
import * as repo from '../../db/repo';
import { useLive } from '../hooks';
import type { Card, CardState, LessonState, PackRecord } from '../../types';
import { isDue, mastery } from '../../core/scheduler';
import { localDate, prettyDate } from '../../core/dates';
import { normalize } from '../../core/normalize';
import { stripMarkup } from '../../core/markup';
import { slugify } from '../../core/ids';
import { downloadBlob } from '../../db/backup';
import { Reviewer } from '../components/Block';
import { PageHead, Sparkline } from '../components/Bits';
import { BlurtIcon, Coin, LearnIcon, ReciteIcon } from '../components/Icons';
import { Dialog, confirmDialog, toast } from '../components/Toast';

type Tab = 'reviewer' | 'cards' | 'stats';

export function PackView({ id, query }: { id: string; query: URLSearchParams }): ReactElement {
  const data = useLive(async () => {
    const pack = await repo.getPack(id);
    if (!pack) return null;
    return { pack, states: await repo.statesFor(id), lessons: await repo.lessonStatesFor(id) };
  }, [id]);
  const [tab, setTab] = useState<Tab>((query.get('tab') as Tab) || 'reviewer');
  const [lesson, setLesson] = useState<string>(query.get('lesson') ?? '');
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const t = query.get('tab') as Tab | null;
    if (t) setTab(t);
  }, [query]);

  // jump to a search hit
  useEffect(() => {
    const l = query.get('lesson');
    const b = query.get('block');
    if (!data?.pack || tab !== 'reviewer' || !l) return;
    const el = document.getElementById(b !== null ? `blk-${l}-${b}` : `lesson-${l}`);
    if (el) {
      el.scrollIntoView({ block: 'start' });
      el.classList.add('is-target');
      const t = window.setTimeout(() => el.classList.remove('is-target'), 2500);
      return () => window.clearTimeout(t);
    }
  }, [data?.pack, tab, query]);

  if (data === undefined) return <p className="muted">Loading…</p>;
  if (data === null)
    return (
      <>
        <PageHead title="Pack not found" back={href('library')} />
        <p>This pack was deleted or hasn&apos;t been imported on this device.</p>
      </>
    );
  const { pack, states, lessons } = data;
  const cur = lesson || pack.data.lessons[0]?.id;
  const today = localDate();
  const examIn = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
  return (
    <>
      <PageHead title={pack.title} back={href('library')} sub={[pack.subject, examIn ? `Exam ${prettyDate(examIn, today)}` : ''].filter(Boolean).join(' · ') || undefined}>
        <button className="btn btn--small" onClick={() => setMenu(true)} aria-haspopup="dialog">
          Pack menu
        </button>
      </PageHead>

      <section className="panel">
        <label className="field" style={{ marginBottom: 10 }}>
          <span className="label">Lesson</span>
          <select
            className="select"
            value={cur}
            onChange={(e) => {
              setLesson(e.target.value);
              if (tab === 'reviewer') document.getElementById(`lesson-${e.target.value}`)?.scrollIntoView({ block: 'start' });
            }}
            aria-label="Jump to lesson"
          >
            {pack.data.lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </label>
        <div className="trio">
          <a className="btn btn--primary" href={href('learn', pack.id, cur)}>
            <LearnIcon /> Learn
          </a>
          <a className="btn" href={href('blurt', pack.id, cur)}>
            <BlurtIcon /> Blurt
          </a>
          <a className="btn" href={href('recite', pack.id, cur)}>
            <ReciteIcon /> Recite
          </a>
        </div>
      </section>

      <div className="tabs" role="tablist">
        {(['reviewer', 'cards', 'stats'] as const).map((t) => (
          <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'reviewer' ? 'Reviewer' : t === 'cards' ? 'Cards' : 'Stats'}
          </button>
        ))}
      </div>

      {tab === 'reviewer' && <Reviewer pack={pack.data} lessons={pack.data.lessons} />}
      {tab === 'cards' && <CardsTab pack={pack} states={states} focus={query.get('card') ?? undefined} />}
      {tab === 'stats' && <StatsTab pack={pack} states={states} lessons={lessons} />}
      {menu && <PackMenu pack={pack} onClose={() => setMenu(false)} />}
    </>
  );
}

function CardsTab({ pack, states, focus }: { pack: PackRecord; states: Map<string, CardState>; focus?: string }): ReactElement {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Card | null>(null);
  useEffect(() => {
    if (focus) {
      const c = pack.data.cards.find((x) => x.id === focus);
      if (c) setEdit(c);
    }
  }, [focus, pack]);
  const nq = normalize(q);
  const list = pack.data.cards.filter((c) => !nq || normalize(`${c.term} ${c.prompt} ${(c.alts ?? []).join(' ')}`).includes(nq));
  const lessonTitle = new Map(pack.data.lessons.map((l) => [l.id, l.title]));
  const today = localDate();
  return (
    <>
      <input className="input" type="search" placeholder="Search cards…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cards" />
      <p className="muted">
        {list.length} card{list.length === 1 ? '' : 's'}. Tap a card to fix its answer if grading is too strict.
      </p>
      <section className="panel" style={{ padding: '4px 10px' }}>
        {list.length === 0 && <p>No cards here yet. Import a Quizlet .tsv into this pack to add some.</p>}
        <ul className="cardlist">
          {list.map((c) => {
            const s = states.get(c.id);
            const box = s?.box ?? 0;
            return (
              <li key={c.id}>
                <button className="cardrow" onClick={() => setEdit(c)}>
                  <Coin level={mastery(box)} />
                  <div className="cardrow__body">
                    <div className="cardrow__term">{stripMarkup(c.term)}</div>
                    <div className="cardrow__prompt">{stripMarkup(c.prompt)}</div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {lessonTitle.get(c.lesson)}
                    </div>
                  </div>
                  <div className="cardrow__meta muted">
                    Box {box}
                    <br />
                    {box === 0 ? 'new' : `due ${prettyDate(s!.due, today)}`}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {edit && <EditCard pack={pack} card={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function EditCard({ pack, card, onClose }: { pack: PackRecord; card: Card; onClose: () => void }): ReactElement {
  const [term, setTerm] = useState(card.term);
  const [prompt, setPrompt] = useState(card.prompt);
  const [alts, setAlts] = useState((card.alts ?? []).join('; '));
  const save = async () => {
    await repo.updateCard(pack.id, card.id, {
      term: term.trim() || card.term,
      prompt: prompt.trim() || card.prompt,
      alts: alts
        .split(';')
        .map((a) => a.trim())
        .filter(Boolean),
    });
    toast('Card saved.');
    onClose();
  };
  return (
    <Dialog title="Edit card" onClose={onClose}>
      <label className="field">
        <span className="label">Answer (term)</span>
        <input className="input" value={term} onChange={(e) => setTerm(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">{card.kind === 'Q' ? 'Question' : 'Definition'}</span>
        <textarea className="textarea" style={{ minHeight: 110 }} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Also accept (separate with ;)</span>
        <input className="input" value={alts} onChange={(e) => setAlts(e.target.value)} placeholder="e.g. KKK; Katipunan" />
      </label>
      <p className="muted">Editing keeps your progress on this card.</p>
      <div className="row row--end">
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn--primary" onClick={save}>
          Save
        </button>
      </div>
    </Dialog>
  );
}

function StatsTab({ pack, states, lessons }: { pack: PackRecord; states: Map<string, CardState>; lessons: Map<string, LessonState> }): ReactElement {
  const today = localDate();
  const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
  const hardest = [...pack.data.cards]
    .map((c) => ({ c, s: states.get(c.id) }))
    .filter((x) => (x.s?.lapses ?? 0) > 0)
    .sort((a, b) => (b.s!.lapses ?? 0) - (a.s!.lapses ?? 0))
    .slice(0, 8);
  return (
    <>
      {pack.data.lessons.map((l) => {
        const cards = pack.data.cards.filter((c) => c.lesson === l.id);
        const mastered = cards.filter((c) => (states.get(c.id)?.box ?? 0) >= 3).length;
        const due = cards.filter((c) => states.has(c.id) && isDue(states.get(c.id)!, today, exam)).length;
        const last = cards
          .map((c) => states.get(c.id)?.lastReviewed)
          .filter((x): x is string => !!x)
          .sort()
          .pop();
        const ls = lessons.get(l.id);
        return (
          <section className="panel" key={l.id}>
            <h3 className="planpack__title" style={{ marginBottom: 8 }}>
              {l.title}
            </h3>
            <div className="statgrid">
              <div className="stat">
                <div className="stat__num">{cards.length ? Math.round((mastered / cards.length) * 100) : 0}%</div>
                <div className="label">mastered</div>
              </div>
              <div className="stat">
                <div className="stat__num">{due}</div>
                <div className="label">cards due</div>
              </div>
              <div className="stat">
                <div className="row" style={{ gap: 6 }}>
                  <div className="stat__num">{ls?.blurtHistory.length ? `${ls.blurtHistory[ls.blurtHistory.length - 1].pct}%` : '—'}</div>
                  <Sparkline values={(ls?.blurtHistory ?? []).map((h) => h.pct)} />
                </div>
                <div className="label">blurt</div>
              </div>
              <div className="stat">
                <div className="stat__num" style={{ fontSize: '1.1rem' }}>
                  {last ? prettyDate(last, today) : 'not yet'}
                </div>
                <div className="label">last studied</div>
              </div>
            </div>
          </section>
        );
      })}
      <section className="panel">
        <h3 className="sectiontitle" style={{ marginTop: 0 }}>
          Hardest cards
        </h3>
        {hardest.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No misses yet.
          </p>
        ) : (
          <ul className="cardlist">
            {hardest.map(({ c, s }) => (
              <li key={c.id} className="cardrow" style={{ cursor: 'default' }}>
                <div className="cardrow__body">
                  <div className="cardrow__term">{stripMarkup(c.term)}</div>
                  <div className="cardrow__prompt">{stripMarkup(c.prompt)}</div>
                </div>
                <span className="cardrow__meta muted">
                  {s!.lapses} lapse{s!.lapses === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function PackMenu({ pack, onClose }: { pack: PackRecord; onClose: () => void }): ReactElement {
  const [title, setTitle] = useState(pack.title);
  const [exam, setExam] = useState(pack.examDate ?? '');
  const save = async () => {
    await repo.updatePack(pack.id, { title: title.trim() || pack.title, examDate: exam || undefined });
    toast('Saved.');
    onClose();
  };
  const exportPack = () => {
    downloadBlob(`${slugify(pack.title)}.reviewpack.json`, new Blob([JSON.stringify(pack.data)], { type: 'application/json' }));
  };
  const del = async () => {
    if (await confirmDialog('Delete this pack?', `"${pack.title}" and all its progress will be removed from this device. This can't be undone.`, 'Delete', 'Keep it')) {
      await repo.deletePack(pack.id);
      toast('Pack deleted.');
      go(href('library'));
    }
  };
  return (
    <Dialog title="Pack menu" onClose={onClose}>
      <label className="field">
        <span className="label">Name</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span className="label">Exam date (optional)</span>
        <div className="row">
          <input className="input grow" type="date" value={exam} onChange={(e) => setExam(e.target.value)} aria-label="Exam date" />
          {exam && (
            <button className="btn btn--small" onClick={() => setExam('')}>
              Clear
            </button>
          )}
        </div>
      </label>
      <p className="muted">With an exam date, reviews are squeezed so everything gets relearned the day before.</p>
      <div className="row row--end" style={{ marginBottom: 16 }}>
        <button className="btn btn--primary" onClick={save}>
          Save
        </button>
      </div>
      <div className="row row--between">
        <button className="btn" onClick={exportPack}>
          Export this pack
        </button>
        <button className="btn" onClick={del}>
          Delete pack
        </button>
      </div>
    </Dialog>
  );
}
