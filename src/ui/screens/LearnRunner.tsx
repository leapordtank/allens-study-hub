// The question/answer loop of Learn mode.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useSettings } from '../hooks';
import type { Card, PackRecord } from '../../types';
import { buildOptions } from '../../core/distractors';
import { accepted, gradeLong, gradeShort, isShortText } from '../../core/grade';
import { normalize } from '../../core/normalize';
import { stripMarkup } from '../../core/markup';
import type { IdeaUnitResult } from '../../core/ideaUnits';
import { answerMc, answerTyped, current, isFinished, skipMc, type Session } from '../../core/learnSession';
import { Diff, ProgressBar } from '../components/Bits';
import { CheckIcon } from '../components/Icons';
import { confirmDialog } from '../components/Toast';
import { Markup } from '../components/Markup';

export interface Feedback {
  correct: boolean;
  answer: string;
  expected: string;
  units?: IdeaUnitResult;
  exact: boolean;
  before: Session;
  overridden?: boolean;
  dontKnow?: boolean;
  mc: boolean;
  options?: string[];
}

function promptClass(s: string): string {
  const n = s.length;
  return n > 260 ? 'prompt prompt--xlong' : n > 140 ? 'prompt prompt--long' : 'prompt';
}

export function Runner({
  pack,
  pool,
  session,
  setSession,
  lessonLabel,
  lessonOf,
  onFinish,
  practice,
}: {
  pack: PackRecord;
  pool: Card[];
  session: Session;
  setSession: (s: Session) => void;
  lessonLabel: string;
  lessonOf: string;
  onFinish: (s: Session, quit: boolean) => void;
  practice: boolean;
}): ReactElement {
  const settings = useSettings();
  const cards = useMemo(() => new Map(pool.map((c) => [c.id, c])), [pool]);
  const [fb, setFb] = useState<Feedback | null>(null);
  const [answer, setAnswer] = useState('');
  const [retype, setRetype] = useState('');
  const [anim, setAnim] = useState('');
  const [turn, setTurn] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const advanceTimer = useRef<number>();
  // while feedback is showing, keep showing the card she just answered (the session has already moved on)
  const sc = fb ? current(fb.before) : current(session);
  const card = sc ? cards.get(sc.cardId)! : null;
  const field = sc?.dir === 'definition' ? 'prompt' : 'term';
  const fresh = useMemo(() => {
    if (!card || !sc || sc.stage !== 'mc') return [];
    return buildOptions(card, pack.data.cards, Math.random, field);
    // a fresh shuffle each time the card comes up
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id, sc?.stage, turn, field]);
  const options = fb?.options ?? fresh;

  // a card with no possible distractors skips its multiple-choice step
  useEffect(() => {
    if (!fb && sc?.stage === 'mc' && card && fresh.length === 0) setSession(skipMc(session));
  }, [fb, sc?.stage, card, fresh.length, session, setSession]);

  useEffect(() => {
    if (sc?.stage === 'typed' && !fb) inputRef.current?.focus();
  }, [sc?.cardId, sc?.stage, fb, turn]);

  useEffect(() => () => window.clearTimeout(advanceTimer.current), []);

  const log = (mode: 'mc' | 'typed', correct: boolean, extra: { override?: boolean; answer?: string } = {}) => {
    if (!card) return;
    repo.addLogs([{ packId: pack.id, cardId: card.id, lessonId: card.lesson, ts: Date.now(), mode, correct, ...extra }]);
  };

  const nextTurn = (s: Session) => {
    window.clearTimeout(advanceTimer.current);
    setFb(null);
    setAnswer('');
    setRetype('');
    setAnim('');
    setTurn((t) => t + 1);
    if (isFinished(s)) onFinish(s, false);
  };

  const pickMc = (opt: string) => {
    if (!card || !sc || fb || sc.stage !== 'mc') return;
    const right = normalize(opt) === normalize(stripMarkup(card[field]));
    log('mc', right, { answer: opt });
    const before = session;
    const after = answerMc(session, right);
    setFb({ correct: right, answer: opt, expected: stripMarkup(card[field]), exact: right, before, mc: true, options });
    setSession(after);
    if (right) {
      setAnim('anim-squash');
      advanceTimer.current = window.setTimeout(() => nextTurn(after), settings.autoAdvanceMs);
    } else setAnim('anim-shake');
  };

  const submitTyped = (dontKnow = false) => {
    if (!card || !sc || fb || sc.stage !== 'typed') return;
    const text = dontKnow ? '' : answer;
    if (!dontKnow && !text.trim()) return;
    let correct = false;
    let exact = false;
    let expected: string;
    let units: IdeaUnitResult | undefined;
    if (sc.dir === 'definition') {
      expected = stripMarkup(card.prompt);
      if (isShortText(card.prompt)) {
        correct = gradeShort(text, { term: card.prompt }).correct;
        exact = normalize(text) === normalize(expected);
      } else {
        units = gradeLong(text, card.prompt);
        correct = units.correct;
      }
    } else {
      const r = gradeShort(text, card);
      expected = r.expected;
      correct = r.correct;
      exact = accepted(card).some((v) => normalize(v) === normalize(text));
    }
    const before = session;
    const after = answerTyped(session, correct);
    log('typed', correct, { answer: text });
    setFb({ correct, answer: text, expected, units, exact, before, dontKnow, mc: false });
    setSession(after);
    if (correct) {
      setAnim('anim-squash');
      if (exact) advanceTimer.current = window.setTimeout(() => nextTurn(after), settings.autoAdvanceMs);
    } else setAnim('anim-shake');
  };

  const override = () => {
    if (!fb || !card) return;
    window.clearTimeout(advanceTimer.current);
    const flipped = !fb.correct;
    const after = answerTyped(fb.before, flipped);
    log('typed', flipped, { override: true, answer: fb.answer });
    setSession(after);
    setFb({ ...fb, correct: flipped, overridden: true, exact: false });
    setAnim(flipped ? 'anim-squash' : '');
  };

  const needRetype = !!fb && !fb.correct && !fb.mc && settings.typeItOnce;
  const retypeOk =
    !needRetype || (fb?.units ? gradeLong(retype, fb.expected).correct : gradeShort(retype, { term: fb?.expected ?? '' }).correct);
  const canContinue = !!fb && retypeOk;

  const quit = useCallback(async () => {
    if (await confirmDialog('Stop this round?', 'Cards you finished are saved. Misses so far still count, so they come back soon.', 'Stop', 'Keep going')) {
      onFinish(session, true);
    }
  }, [onFinish, session]);

  // keyboard: 1–4 options, Enter submit/continue, Esc quit, / = I don't know
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.overlay')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        quit();
        return;
      }
      if (fb) {
        if (e.key === 'Enter' && canContinue) {
          e.preventDefault();
          nextTurn(session);
        }
        return;
      }
      if (sc?.stage === 'mc' && /^[1-4]$/.test(e.key)) {
        const o = options[Number(e.key) - 1];
        if (o) pickMc(o);
      }
      if (sc?.stage === 'typed' && e.key === '/' && !answer) {
        e.preventDefault();
        submitTyped(true);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (!sc || !card) return <p className="muted">Finishing…</p>;
  const prompt = sc.dir === 'definition' ? stripMarkup(card.term) : stripMarkup(card.prompt);
  const showMc = sc.stage === 'mc';
  const answerText = stripMarkup(card[field]);
  return (
    <>
      <div className="learnhead">
        <button className="btn btn--small" onClick={quit}>
          Quit
        </button>
        <ProgressBar value={session.doneCount} max={session.poolSize} label="Cards done" />
        <span className="label" data-testid="done-count">
          {session.doneCount}/{session.poolSize}
        </span>
      </div>
      <article className={`card ${anim}`} key={`${card.id}-${turn}`}>
        <div className="card__band">
          <span>
            {practice ? 'Practice' : 'Learn'} · {lessonLabel}
          </span>
          <span>{showMc ? 'Choose' : sc.dir === 'definition' ? 'Type the meaning' : 'Type the answer'}</span>
        </div>
        {fb?.correct && <CheckIcon className="pop-check anim-pop" />}
        <div className="card__inner">
          <div className="reading" aria-live="polite">
            {sc.dir === 'definition' && (
              <p className="muted" style={{ margin: '0 0 4px' }}>
                What does this mean?
              </p>
            )}
            <p className={promptClass(prompt)} data-testid="prompt">
              {prompt}
            </p>

            {showMc && (
              <div className="options" role="group" aria-label="Choices">
                {options.map((o, i) => {
                  const isAnswer = normalize(o) === normalize(answerText);
                  const cls = fb ? (isAnswer ? ' is-right' : o === fb.answer ? ' is-wrong' : '') : '';
                  return (
                    <button key={o} className={`opt${cls}`} onClick={() => pickMc(o)} disabled={!!fb} data-testid="option">
                      <span className="opt__key">{i + 1}</span>
                      <span>{o}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {!showMc && !fb && (
              <form
                className="typed-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitTyped();
                }}
              >
                <input
                  ref={inputRef}
                  className="input"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder={sc.dir === 'definition' ? 'Type the meaning…' : 'Type the answer…'}
                  aria-label="Your answer"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  data-testid="answer"
                />
                <button className="btn btn--primary" type="submit">
                  Check
                </button>
              </form>
            )}

            {fb && !fb.mc && <TypedFeedback fb={fb} />}
            {fb && fb.mc && !fb.correct && (
              <div className="feedback feedback--wrong" data-testid="feedback-wrong">
                <p className="feedback__title">Not this one. The answer is:</p>
                <p className="answerline">
                  <strong>{fb.expected}</strong>
                </p>
              </div>
            )}
            {needRetype && (
              <label className="field" style={{ marginTop: 12 }}>
                <span>Type the correct answer once to continue</span>
                <input className="input" value={retype} onChange={(e) => setRetype(e.target.value)} autoFocus aria-label="Type the correct answer" />
              </label>
            )}
          </div>
        </div>
        <div className="card__foot">Study Hub · {lessonLabel === 'Exam rehearsal' ? 'all lessons' : `lesson ${lessonOf}`}</div>
      </article>

      <div className="row row--between">
        <div className="row">
          {!showMc && !fb && (
            <button className="btn" onClick={() => submitTyped(true)}>
              I don&apos;t know
            </button>
          )}
          {fb && !fb.mc && !fb.dontKnow && (
            <button className="btn" onClick={override} disabled={fb.overridden}>
              {fb.correct ? 'Actually wrong' : 'I was right'}
            </button>
          )}
        </div>
        {fb && !(fb.correct && fb.exact) && (
          <button className="btn btn--primary" onClick={() => nextTurn(session)} disabled={!canContinue} data-testid="continue">
            Continue
          </button>
        )}
      </div>
      <p className="kbdhint muted">Keys: 1–4 choose · Enter check / continue · / I don&apos;t know · Esc quit</p>
    </>
  );
}

function TypedFeedback({ fb }: { fb: Feedback }): ReactElement {
  if (fb.correct) {
    return (
      <div className="feedback feedback--right" data-testid="feedback-right">
        <p className="feedback__title">{fb.overridden ? 'Marked right' : 'Correct!'}</p>
        {!fb.exact && (
          <p className="answerline">
            Exact answer: <strong>{fb.expected}</strong>
          </p>
        )}
        {fb.units && <Units u={fb.units} />}
      </div>
    );
  }
  return (
    <div className="feedback feedback--wrong" data-testid="feedback-wrong">
      <p className="feedback__title">{fb.overridden ? 'Marked wrong' : fb.dontKnow ? "Here's the answer:" : 'Not quite.'}</p>
      {fb.answer && !fb.units && (
        <>
          <p className="muted" style={{ margin: 0 }}>
            Your answer vs the correct one:
          </p>
          <Diff answer={fb.answer} expected={fb.expected} />
        </>
      )}
      <p className="answerline">
        Correct: <strong>{fb.expected}</strong>
      </p>
      {fb.units && <Units u={fb.units} />}
    </div>
  );
}

function Units({ u }: { u: IdeaUnitResult }): ReactElement {
  return (
    <>
      <p className="muted" style={{ margin: '8px 0 0' }}>
        Idea units ({u.units.filter((x) => x.present).length} of {u.units.length}):
      </p>
      <ul className="units">
        {u.units.map((x, i) => (
          <li key={i}>
            <span className={x.present ? 'ok' : 'no'} aria-label={x.present ? 'present' : 'missing'}>
              {x.present ? '✓' : '✗'}
            </span>
            <span>
              <Markup text={x.text} hl={new Set(x.matched)} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
