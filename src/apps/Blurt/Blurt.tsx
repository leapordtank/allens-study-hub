import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import { open } from '../../os/wm';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { packStyle } from '../../core/cardinfo';
import { resolveHighlights } from '../../core/highlights';
import { blurtCues, blurtScore, buildFacts, checkBlurt, nextGrade, sortResults, type FactGrade, type FactResult } from '../../core/blurt';
import { Highlight } from '../shared/Markup';
import { PackLessonPicker } from '../shared/Bits';
import { toast } from '../../os/Dialog';
import { chime } from '../../os/sound';

const BADGE: Record<FactGrade, string> = { recalled: '✓', partial: '~', missed: '✗' };
const LABEL: Record<FactGrade, string> = { recalled: 'Recalled', partial: 'Partly recalled', missed: 'Missed' };

export function Blurt(): ReactElement {
  const win = useWin();
  const packs = useLive(repo.allPacks, []);
  const [packId, setPackId] = useState((win.props.packId as string) ?? '');
  const [lessonId, setLessonId] = useState((win.props.lessonId as string) ?? '');
  const [started, setStarted] = useState(!!win.props.lessonId);
  const [text, setText] = useState('');
  const [results, setResults] = useState<FactResult[] | null>(null);
  const [grades, setGrades] = useState<Record<string, FactGrade>>({});
  const [saved, setSaved] = useState<{ gaps: number } | null>(null);
  const [timer, setTimer] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const endRef = useRef(0);
  const leftRef = useRef(0);
  leftRef.current = left;
  const manual = useRef(new Set<string>()); // facts whose grade he changed by hand
  useEffect(() => {
    if (!packs?.length) return;
    const p = packs.find((x) => x.id === packId) ?? packs[0];
    if (p.id !== packId) setPackId(p.id);
    if (!p.data.lessons.some((l) => l.id === lessonId)) setLessonId(p.data.lessons[0]?.id ?? '');
  }, [packs, packId]);
  const pack = packs?.find((p) => p.id === packId);
  const lesson = pack?.data.lessons.find((l) => l.id === lessonId);
  const settings = useSettings();
  const edits = useLive(async () => (packId ? repo.editsFor(packId) : []), [packId]);
  const facts = useMemo(() => {
    if (!pack || !lesson) return [];
    const hl = new Map((edits ?? []).filter((e) => e.highlights !== undefined).map((e) => [e.cardId, e.highlights!]));
    return buildFacts(lesson, pack.data.cards, { style: packStyle(pack.data, settings.studyStyle), hlOf: (c) => resolveHighlights(c, hl.has(c.id) ? { highlights: hl.get(c.id) } : undefined).hl });
  }, [pack, lesson, settings.studyStyle, edits]);
  useEffect(() => {
    if (lesson) win.setTitle(`Blurt - ${lesson.title}`);
  }, [lesson?.title]);
  useEffect(() => {
    if (timer === null) return;
    endRef.current = Date.now() + timer * 60000;
    setLeft(timer * 60);
  }, [timer]);
  useEffect(() => {
    if (timer === null || results) return; // Check pauses the countdown (no chime on the results)
    endRef.current = Date.now() + leftRef.current * 1000; // back to writing: carry on from where it was
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setLeft(s);
      if (!s) {
        window.clearInterval(t);
        chime('focusEnd');
        toast("Time's up. Press Check when you're ready.");
      }
    }, 500);
    return () => window.clearInterval(t);
  }, [timer, results]);

  if (!packs) return <div className="winbody winbody--pad">Loading…</div>;
  if (!packs.length) return <div className="winbody winbody--pad">Import a reviewer first (Study menu → Import files…).</div>;
  if (!started || !pack || !lesson)
    return (
      <div className="winbody winbody--pad">
        <p style={{ marginTop: 0 }}>Pick a lesson. You&apos;ll see only its key terms, then write everything you remember.</p>
        <PackLessonPicker packs={packs} packId={packId} lessonId={lessonId} onPack={(v) => setPackId(v)} onLesson={setLessonId} />
        <div className="row row--end" style={{ marginTop: 10 }}>
          <button className="btn btn--default" disabled={!lesson} onClick={() => setStarted(true)}>
            Start
          </button>
        </div>
      </div>
    );

  const graded = results?.map((r) => ({ ...r, grade: grades[r.fact.id] ?? r.grade })) ?? [];
  const score = blurtScore(graded);

  if (saved)
    return (
      <div className="winbody winbody--pad">
        <p style={{ marginTop: 0 }} data-testid="blurt-saved">
          You recalled {score.recalled} of {score.total} facts ({score.pct}%).
          {saved.gaps > 0 ? ` ${saved.gaps} card${saved.gaps === 1 ? ' is' : 's are'} now due today so you can fill the gaps.` : ' No gaps to fill.'}
        </p>
        <div className="row row--end">
          {saved.gaps > 0 && (
            <button className="btn btn--default" onClick={() => open('learn', { packId: pack.id, scope: 'due', autostart: true })}>
              Learn the gaps
            </button>
          )}
          <button className="btn" onClick={win.close}>
            Close
          </button>
        </div>
      </div>
    );

  if (results)
    return (
      <>
        <div className="winbody" style={{ padding: 4 }}>
          <div className="status-strip">
            <strong data-testid="blurt-score">
              You recalled {score.recalled} of {score.total} facts ({score.pct}%)
            </strong>
            {score.partial ? <span>· part of {score.partial} more</span> : null}
          </div>
          <p className="muted" style={{ margin: '2px 4px 6px' }}>
            The check is only a suggestion. Tap a badge to change it.
          </p>
          <div className="page facts" style={{ padding: '0 10px', flex: 1, overflow: 'auto' }}>
            {graded.map((g) => {
              const hl = new Set(g.matched);
              return (
                <div className="fact" key={g.fact.id}>
                  <button
                    className={`btn fact__badge g-${g.grade}`}
                    onClick={() => (manual.current.add(g.fact.id), setGrades((x) => ({ ...x, [g.fact.id]: nextGrade(g.grade) })))}
                    aria-label={`${LABEL[g.grade]}: ${g.fact.term}. Tap to change.`}
                    data-testid="fact-badge"
                  >
                    {BADGE[g.grade]}
                  </button>
                  <div className="grow">
                    <strong>
                      <Highlight text={g.fact.term} hl={hl} />
                    </strong>
                    <div>
                      <Highlight text={g.fact.def} hl={hl} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="row row--end" style={{ paddingTop: 6 }}>
          <button className="btn" onClick={() => setResults(null)}>
            Back to writing
          </button>
          <button
            className="btn btn--default"
            data-testid="blurt-apply"
            onClick={async () => {
              const gaps = [...new Set(graded.filter((g) => g.grade !== 'recalled').flatMap((g) => g.fact.cardIds))];
              await repo.saveBlurt(pack.id, lesson.id, score.pct, gaps, graded.length);
              setSaved({ gaps: gaps.length });
            }}
          >
            Apply
          </button>
        </div>
      </>
    );

  const cues = blurtCues(lesson, pack.data.cards);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <>
      <div className="winbody" style={{ padding: 4 }}>
        <div className="page" style={{ padding: 12, flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          <h2 style={{ margin: '0 0 6px', fontSize: '1.2em' }}>{lesson.title}</h2>
          <p style={{ margin: '0 0 8px' }}>
            <strong>Key terms:</strong> {cues.join(' · ')}
          </p>
          <p className="muted" style={{ marginTop: 0 }}>
            Write everything you remember about these: definitions, lists, examples, who/what/when. Don&apos;t look at the reviewer.
          </p>
          <textarea className="textarea" style={{ flex: 1, minHeight: 180 }} value={text} onChange={(e) => setText(e.target.value)} aria-label="Everything you remember" autoFocus data-testid="blurt-text" />
        </div>
      </div>
      <div className="row" style={{ paddingTop: 6 }}>
        <span>Timer:</span>
        {[3, 5, 10].map((m) => (
          <button key={m} className="btn btn--small" aria-pressed={timer === m} onClick={() => setTimer(timer === m ? null : m)}>
            {m} min
          </button>
        ))}
        {timer !== null && <span aria-label="Time left">{mm}:{ss}</span>}
        <span className="grow" />
        <button
          className="btn btn--default"
          disabled={!text.trim()}
          data-testid="blurt-check"
          onClick={() => {
            const r = sortResults(checkBlurt(text, facts, pack.data.cards));
            setResults(r);
            // keep the grades he changed by hand when he checks again after going back to writing
            setGrades((old) => Object.fromEntries(r.map((x) => [x.fact.id, manual.current.has(x.fact.id) ? old[x.fact.id] ?? x.grade : x.grade])));
          }}
        >
          Check
        </button>
      </div>
    </>
  );
}
