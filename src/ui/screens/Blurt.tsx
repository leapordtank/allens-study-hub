import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { href } from '../../router';
import * as repo from '../../db/repo';
import { useLive } from '../hooks';
import { blurtCues, blurtScore, buildFacts, checkBlurt, nextGrade, sortResults, type FactGrade, type FactResult } from '../../core/blurt';
import { Highlight } from '../components/Markup';
import { PageHead } from '../components/Bits';
import { BlurtIcon } from '../components/Icons';
import { Window, toast } from '../components/Toast';

const BADGE: Record<FactGrade, string> = { recalled: '✓', partial: '~', missed: '✗' };
const LABEL: Record<FactGrade, string> = { recalled: 'Recalled', partial: 'Partly recalled', missed: 'Missed' };

export function Blurt({ packId, lessonId }: { packId: string; lessonId: string }): ReactElement {
  const pack = useLive(() => repo.getPack(packId), [packId]);
  const [text, setText] = useState('');
  const [results, setResults] = useState<FactResult[] | null>(null);
  const [grades, setGrades] = useState<Record<string, FactGrade>>({});
  const [saved, setSaved] = useState<{ gaps: number } | null>(null);
  const [timer, setTimer] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const endRef = useRef(0);
  const lesson = pack?.data.lessons.find((l) => l.id === lessonId);
  const facts = useMemo(() => (pack && lesson ? buildFacts(lesson, pack.data.cards) : []), [pack, lesson]);

  useEffect(() => {
    if (timer === null) return;
    endRef.current = Date.now() + timer * 60000;
    setLeft(timer * 60);
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setLeft(s);
      if (!s) {
        window.clearInterval(t);
        navigator.vibrate?.(200);
        toast("Time's up. Press Check when you're ready.");
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [timer]);

  if (!pack) return <p className="muted">Loading…</p>;
  if (!lesson) return <p>That lesson isn&apos;t in this pack anymore.</p>;
  const cues = blurtCues(lesson, pack.data.cards);

  const check = () => {
    const r = sortResults(checkBlurt(text, facts, pack.data.cards));
    setResults(r);
    setGrades(Object.fromEntries(r.map((x) => [x.fact.id, x.grade])));
  };

  const graded = results?.map((r) => ({ ...r, grade: grades[r.fact.id] ?? r.grade })) ?? [];
  const score = blurtScore(graded);

  const apply = async () => {
    const gaps = [...new Set(graded.filter((g) => g.grade !== 'recalled').flatMap((g) => g.fact.cardIds))];
    await repo.saveBlurt(pack.id, lesson.id, score.pct, gaps);
    setSaved({ gaps: gaps.length });
  };

  if (saved) {
    return (
      <>
        <PageHead title="Blurt saved" back={href('today')} sub={lesson.title} />
        <Window title="Done">
          <p style={{ marginTop: 0 }}>
            You recalled {score.recalled} of {score.total} facts ({score.pct}%).
            {saved.gaps > 0 ? ` ${saved.gaps} card${saved.gaps === 1 ? ' is' : 's are'} now due today so you can fill the gaps.` : ' No gaps to fill. 🎉'}
          </p>
          <div className="row row--end">
            <a className="btn" href={href('today')}>
              Back to Today
            </a>
            {saved.gaps > 0 && (
              <a className="btn btn--primary" href={href('learn', pack.id, lesson.id) + '?mode=due&go=1'}>
                Learn the gaps
              </a>
            )}
          </div>
        </Window>
      </>
    );
  }

  if (results) {
    return (
      <>
        <PageHead title="Blurt results" back={href('today')} sub={lesson.title} />
        <section className="panel">
          <p className="bignum" style={{ margin: 0 }} data-testid="blurt-score">
            {score.pct}%
          </p>
          <p style={{ margin: '4px 0 0' }}>
            You recalled {score.recalled} of {score.total} facts
            {score.partial ? `, and part of ${score.partial} more` : ''}.
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            The check is only a suggestion. Tap a badge to change it.
          </p>
        </section>
        <section className="panel">
          <div className="reading" style={{ padding: '0 4px' }}>
            {graded.map((g) => {
              const hl = new Set(g.matched);
              return (
                <div className="fact" key={g.fact.id}>
                  <button
                    className={`fact__badge g-${g.grade}`}
                    onClick={() => setGrades((x) => ({ ...x, [g.fact.id]: nextGrade(g.grade) }))}
                    aria-label={`${LABEL[g.grade]}: ${g.fact.term}. Tap to change.`}
                    data-testid="fact-badge"
                  >
                    {BADGE[g.grade]}
                  </button>
                  <div className="fact__body">
                    <div className="fact__term">
                      <Highlight text={g.fact.term} hl={hl} />
                    </div>
                    <div>
                      <Highlight text={g.fact.def} hl={hl} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <h2 className="sectiontitle" style={{ marginTop: 0 }}>
            What you wrote
          </h2>
          <div className="reading" style={{ whiteSpace: 'pre-wrap' }}>
            {text}
          </div>
        </section>
        <div className="row row--end">
          <button className="btn" onClick={() => setResults(null)}>
            Back to writing
          </button>
          <button className="btn btn--primary" onClick={apply} data-testid="blurt-apply">
            Save &amp; make gaps due
          </button>
        </div>
      </>
    );
  }

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <>
      <PageHead title="Blurt" back={href('today')} sub={pack.title} />
      <article className="card">
        <div className="card__band">
          <span>Blurt · free recall</span>
          {timer !== null && <span aria-label="Time left">{mm}:{ss}</span>}
        </div>
        <div className="card__inner">
          <div className="reading">
            <h2 className="prompt" style={{ fontWeight: 700 }}>
              {lesson.title}
            </h2>
            <ul className="cues" aria-label="Cues">
              {cues.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
            <p className="muted">Write everything you remember about these: definitions, lists, examples, who/what/when. Don&apos;t look at the reviewer.</p>
            <textarea
              className="textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Everything you remember"
              placeholder="Start typing…"
              autoFocus
              data-testid="blurt-text"
            />
          </div>
        </div>
        <div className="card__foot">Study Hub · {facts.length} facts in this lesson</div>
      </article>
      <div className="row row--between">
        <div className="row" role="group" aria-label="Optional timer">
          <BlurtIcon width={28} height={28} />
          {[3, 5, 10].map((m) => (
            <button key={m} className="btn btn--small" aria-pressed={timer === m} onClick={() => setTimer(timer === m ? null : m)}>
              {m} min
            </button>
          ))}
        </div>
        <button className="btn btn--primary" onClick={check} disabled={!text.trim()} data-testid="blurt-check">
          Check
        </button>
      </div>
    </>
  );
}
