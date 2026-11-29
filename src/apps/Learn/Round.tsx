import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';
import { useSettings, reducedMotion } from '../shared/hooks';
import type { Card, CardState, PackRecord } from '../../types';
import { localDate } from '../../core/dates';
import { newState } from '../../core/scheduler';
import {
  answer,
  bonusAnswered,
  current,
  isFinished,
  isLightning,
  pickType,
  roundOutcome,
  setStyle,
  type AnswerStyle,
  type Round,
} from '../../core/memorise';
import {
  buildFill,
  buildFlip,
  buildMatch,
  buildMc,
  buildOrder,
  buildTf,
  buildType,
  checkOrder,
  hintMask,
  orderingSources,
  type Question,
} from '../../core/questions';
import { chooseBlank } from '../../core/highlights';
import { accepted, gradeLong, gradeShort } from '../../core/grade';
import { normalize } from '../../core/normalize';
import { stripMarkup } from '../../core/markup';
import { coinsFor, countQuestion, loseHeart, useHint, xpFor, type QType, type Rewards } from '../../core/rewards';
import type { IdeaUnitResult } from '../../core/ideaUnits';
import { chime } from '../../os/sound';
import { msgBox, confirmBox } from '../../os/Dialog';
import { menuFromElement } from '../../os/ContextMenu';
import { open } from '../../os/wm';
import { startHeartsBreak, useTimer, onBreak } from '../../os/timerService';
import { Diff, Progress } from '../shared/Bits';
import { Markup } from '../shared/Markup';
import { cardHighlights } from '../shared/cardHighlights';
import { findPassage } from './explain';
import type { LearnConfig } from './Learn';

export interface RoundResult {
  round: Round;
  xp: number;
  coins: number;
  capped: string[];
  ms: number;
  typeMisses: Record<string, number>;
  times: Record<string, number>;
}

interface Turn {
  cardId: string | null; // null for the ordering bonus
  qtype: QType;
  q: Question;
  lightning: boolean;
  startedAt: number;
  revealOptions: boolean;
  removed: string[]; // options removed by hints
  hintText?: string;
}

interface Fb {
  correct: boolean;
  answer: string;
  expected: string;
  units?: IdeaUnitResult;
  exact: boolean;
  before: Round;
  xp: number;
  lostHeart: 'red' | 'super' | null;
  overridden?: boolean;
  revealed?: boolean;
  timedOut?: boolean;
  qtype: QType;
}

function answerOf(q: Question): string {
  switch (q.type) {
    case 'mc':
    case 'type':
    case 'tf':
    case 'fill':
      return q.answer;
    case 'flip':
      return q.back;
    default:
      return '';
  }
}

export function RoundRunner({
  pack,
  pool,
  initial,
  cfg,
  onDone,
  onQuit,
}: {
  pack: PackRecord;
  pool: Card[];
  initial: Round;
  cfg: LearnConfig;
  onDone: (r: RoundResult) => void;
  onQuit: () => void;
}): ReactElement {
  const settings = useSettings();
  const timer = useTimer();
  const cards = useMemo(() => new Map(pack.data.cards.map((c) => [c.id, c])), [pack]);
  const [round, setRound] = useState(initial);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [fb, setFb] = useState<Fb | null>(null);
  const [typed, setTyped] = useState('');
  const [flash, setFlash] = useState('');
  const [hideOptions, setHideOptions] = useState(cfg.hideOptions);
  const [lightningOn, setLightningOn] = useState(cfg.lightning);
  const [explain, setExplain] = useState(false);
  const [xp, setXp] = useState(0);
  const [, setCoins] = useState(0);
  const xpRef = useRef(0);
  const coinsRef = useRef(0);
  const [stats] = useState<{ typeMisses: Record<string, number>; times: Record<string, number> }>({ typeMisses: {}, times: {} });
  const [matchState, setMatchState] = useState<{ pickedTerm: number | null; done: number[]; wrong: boolean; heartTaken: boolean }>({ pickedTerm: null, done: [], wrong: false, heartTaken: false });
  const [orderPicked, setOrderPicked] = useState<number[]>([]);
  const [firstHint, setFirstHint] = useState(true);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const saved = useRef(false);
  const roundRef = useRef(round);
  roundRef.current = round;
  const inputRef = useRef<HTMLInputElement>(null);
  const advanceT = useRef<number>();
  const states = useRef<Map<string, CardState>>(new Map());
  const orderSrc = useMemo(() => orderingSources(pack.data.lessons), [pack]);
  const edits = useRef(new Map<string, string[]>());
  const flashMode = round.opts.style === 'flash';
  const heartsOn = settings.hearts && !flashMode;

  useEffect(() => {
    repo.getRewards().then(setRewards);
    repo.statesFor(pack.id).then((m) => (states.current = m));
    repo.editsFor(pack.id).then((es) => es.forEach((e) => e.highlights?.length && edits.current.set(e.cardId, e.highlights)));
  }, [pack.id]);

  // save the round when the window closes mid-round (misses already made still count)
  const save = useCallback(async (r: Round) => {
    if (saved.current) return [] as string[];
    saved.current = true;
    const today = localDate();
    const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
    const st: Record<string, CardState | undefined> = {};
    for (const id of Object.keys(r.cards)) st[id] = states.current.get(id);
    const out = roundOutcome(r, st, (id) => newState(pack.id, id, today), today, exam);
    if (out.updates.length) await repo.putStates(out.updates);
    return out.capped;
  }, [pack]);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => void saveRef.current(roundRef.current), []);

  const persistRewards = (r: Rewards) => {
    setRewards(r);
    void repo.putRewards(r);
  };

  // build the next question
  const nextTurn = useCallback(
    (r: Round) => {
      window.clearTimeout(advanceT.current);
      setFb(null);
      setTyped('');
      setFlash('');
      setExplain(false);
      setMatchState({ pickedTerm: null, done: [], wrong: false, heartTaken: false });
      setOrderPicked([]);
      if (isFinished(r)) {
        void (async () => {
          const capped = await save(r);
          chime('done');
          onDone({ round: r, xp: xpRef.current, coins: coinsRef.current, capped, ms: Date.now() - r.startedAt, typeMisses: stats.typeMisses, times: stats.times });
        })();
        return;
      }
      // one ordering bonus per round in Mixed, after a few questions
      if (r.opts.style === 'mixed' && !r.orderUsed && r.qIndex === 3 && orderSrc.length) {
        const src = orderSrc[Math.floor(Math.random() * orderSrc.length)];
        setTurn({ cardId: null, qtype: 'order', q: buildOrder(src), lightning: false, startedAt: Date.now(), revealOptions: true, removed: [] });
        return;
      }
      const rc = current(r)!;
      const card = cards.get(rc.cardId)!;
      const dirAnswer = rc.dir === 'term' ? stripMarkup(card.term) : stripMarkup(card.prompt);
      let qtype = pickType(r, rc, dirAnswer);
      let q: Question | null = null;
      if (qtype === 'type' && rc.dir === 'term' && rc.box >= 2) {
        const hl = edits.current.get(card.id) ?? cardHighlights(pack.data, card);
        const b = chooseBlank(rc.box, hl, card.term);
        if (b.kind === 'def') {
          q = buildFill(card, b.word);
          if (q) qtype = 'fill';
        }
      }
      if (!q) {
        if (qtype === 'mc') q = buildMc(card, pack.data.cards, rc.dir);
        else if (qtype === 'tf') q = buildTf(card, pack.data.cards);
        else if (qtype === 'match') q = buildMatch([card, ...pool.filter((c) => c.id !== card.id)].slice(0, 5));
        else if (qtype === 'flip') q = buildFlip(card, rc.dir);
        if (!q) {
          // no distractors / not enough cards: fall back
          qtype = r.opts.style === 'flash' ? 'flip' : r.opts.style === 'mc' && qtype === 'mc' ? 'flip' : 'type';
          q = qtype === 'flip' ? buildFlip(card, rc.dir) : buildType(card, rc.dir);
        }
        if (qtype === 'type') q = buildType(card, rc.dir);
      }
      const lightning = lightningOn && isLightning(r, rc, qtype, answerOf(q));
      setTurn({ cardId: card.id, qtype, q, lightning, startedAt: Date.now(), revealOptions: !hideOptions, removed: [] });
    },
    [cards, pack, pool, hideOptions, lightningOn, orderSrc, save, onDone, stats],
  );

  useEffect(() => {
    nextTurn(initial);
  }, []);

  useEffect(() => {
    if (turn && (turn.qtype === 'type' || turn.qtype === 'fill') && !fb) inputRef.current?.focus();
  }, [turn, fb]);

  // lightning time-out
  useEffect(() => {
    if (!turn?.lightning || fb) return;
    const t = window.setTimeout(() => finish(false, '', { timedOut: true }), 10000);
    return () => window.clearTimeout(t);
  }, [turn, fb]);

  const card = turn?.cardId ? cards.get(turn.cardId) ?? null : null;

  function finish(correct: boolean, given: string, extra: { revealed?: boolean; timedOut?: boolean; units?: IdeaUnitResult; exact?: boolean; expected?: string } = {}): void {
    if (!turn || fb) return;
    const ms = Date.now() - turn.startedAt;
    const r = roundRef.current;
    const rc = turn.cardId ? r.cards[turn.cardId] : null;
    const firstTry = !!rc && rc.firstTry === null;
    let gained = 0;
    let lost: 'red' | 'super' | null = null;
    let rw = rewards;
    if (rw && !flashMode && turn.qtype !== 'flip') {
      const x = xpFor({ qtype: turn.qtype, correct, ms, lightning: turn.lightning });
      gained = x.xp;
      const c = coinsFor(correct && firstTry);
      rw = { ...rw, xpTotal: rw.xpTotal + gained, coins: rw.coins + c };
      xpRef.current += gained;
      coinsRef.current += c;
      setXp(xpRef.current);
      setCoins(coinsRef.current);
      if (!correct && heartsOn) {
        const h = loseHeart(rw, extra.revealed ? 'reveal' : extra.timedOut ? 'timeout' : 'wrong', Date.now());
        rw = h.rewards;
        lost = h.lost;
        if (h.out) setOutOfHearts(true);
      }
      rw = countQuestion(rw, localDate());
      persistRewards(rw);
    }
    if (!correct) stats.typeMisses[turn.qtype] = (stats.typeMisses[turn.qtype] ?? 0) + 1;
    let next = r;
    if (turn.qtype === 'order') next = bonusAnswered(r, 'order');
    else {
      if (turn.cardId) stats.times[turn.cardId] = (stats.times[turn.cardId] ?? 0) + ms;
      next = answer(r, { qtype: turn.qtype, correct, ms });
    }
    if (turn.cardId)
      void repo.addLogs([{ packId: pack.id, cardId: turn.cardId, lessonId: card?.lesson, ts: Date.now(), app: 'learn', qtype: turn.qtype, correct, ms, answer: given || undefined }]);
    setRound(next);
    const expected = extra.expected ?? answerOf(turn.q);
    setFb({ correct, answer: given, expected, units: extra.units, exact: extra.exact ?? correct, before: r, xp: gained, lostHeart: lost, revealed: extra.revealed, timedOut: extra.timedOut, qtype: turn.qtype });
    if (correct) {
      chime('right');
      setFlash(reducedMotion() ? '' : 'flash-right');
      if (extra.exact ?? true) advanceT.current = window.setTimeout(() => nextTurn(next), settings.autoAdvanceMs);
    } else {
      chime('wrong');
      setFlash(reducedMotion() ? '' : 'flash-wrong shake');
    }
  }

  const submitTyped = () => {
    if (!turn || !card || fb) return;
    const q = turn.q;
    if (q.type === 'fill') {
      const r = gradeShort(typed, { term: q.answer });
      return finish(r.correct, typed, { exact: normalize(typed) === normalize(q.answer) });
    }
    if (q.type !== 'type' || !typed.trim()) return;
    if (q.long) {
      const u = gradeLong(typed, card.prompt);
      return finish(u.correct, typed, { units: u, exact: false });
    }
    if (round.cards[card.id]?.dir === 'definition') {
      const r = gradeShort(typed, { term: card.prompt });
      return finish(r.correct, typed, { exact: normalize(typed) === normalize(stripMarkup(card.prompt)) });
    }
    const r = gradeShort(typed, card);
    finish(r.correct, typed, { exact: accepted(card).some((v) => normalize(v) === normalize(typed)), expected: r.expected });
  };

  const override = () => {
    if (!fb || !turn) return;
    window.clearTimeout(advanceT.current);
    const flipped = !fb.correct;
    const next = answer(fb.before, { qtype: fb.qtype, correct: flipped });
    setRound(next);
    if (rewards && heartsOn) {
      let rw = rewards;
      if (flipped && fb.lostHeart === 'red') rw = { ...rw, hearts: rw.hearts + 1 };
      if (flipped && fb.lostHeart === 'super') rw = { ...rw, superHearts: rw.superHearts + 1 };
      if (!flipped) {
        const h = loseHeart(rw, 'wrong', Date.now());
        rw = h.rewards;
        if (h.out) setOutOfHearts(true);
      }
      persistRewards(rw);
    }
    if (turn.cardId) void repo.addLogs([{ packId: pack.id, cardId: turn.cardId, ts: Date.now(), app: 'learn', qtype: fb.qtype, correct: flipped, override: true, answer: fb.answer }]);
    setFb({ ...fb, correct: flipped, overridden: true, exact: false, lostHeart: null });
  };

  // out of hearts → the round pauses with a classic dialog (practice is never blocked: flashcards stay open)
  useEffect(() => {
    if (!outOfHearts) return;
    void (async () => {
      const r = await msgBox({
        title: 'Out of hearts',
        icon: 'warning',
        text: 'Out of hearts — take a 10-minute break.\nYou can keep studying with Flashcards, the reviewer, Blurt or Recite.',
        buttons: [
          { label: 'Start break timer', value: 'break', primary: true },
          { label: 'Study with Flashcards only', value: 'flash' },
          { label: 'Open reviewer', value: 'reviewer' },
        ],
      });
      if (r.button === 'break') startHeartsBreak();
      if (r.button === 'reviewer') open('document', { id: pack.id });
      setRound((x) => setStyle(x, 'flash'));
      setOutOfHearts(false);
    })();
  }, [outOfHearts]);

  const endRound = async () => {
    if (!(await confirmBox('End round', 'End this round now? Cards you finished are saved, and misses so far still count.', 'End round', 'Keep going'))) return;
    await save(roundRef.current);
    onQuit();
  };

  const gear = (el: HTMLElement) =>
    menuFromElement(
      el,
      [
        ...(
          [
            ['mixed', 'Mixed'],
            ['mc', 'Multiple choice only'],
            ['type', 'Type the answer'],
            ['flash', 'Flashcards only'],
          ] as [AnswerStyle, string][]
        ).map(([v, l]) => ({
          label: `${round.opts.style === v ? '• ' : ''}${l}`,
          testId: `gear-${v}`,
          disabled: v !== 'flash' && heartsOnZero(),
          onClick: () => {
            setRound((x) => setStyle(x, v));
            if (!fb) setTimeout(() => nextTurn(setStyle(roundRef.current, v)), 0);
          },
        })),
        { sep: true },
        { label: `${hideOptions ? '✓ ' : ''}Hide options initially`, onClick: () => setHideOptions((h) => !h) },
        { label: `${lightningOn ? '✓ ' : ''}Lightning rounds`, onClick: () => setLightningOn((h) => !h) },
        { label: `${settings.sound ? '✓ ' : ''}Sounds`, onClick: () => repo.setSetting('sound', !settings.sound) },
        { sep: true },
        { label: 'End round', onClick: endRound, testId: 'gear-end' },
      ],
      'Learn options',
    );
  const heartsOnZero = () => settings.hearts && !!rewards && rewards.hearts <= 0 && rewards.superHearts <= 0;

  // keyboard: 1–4 options, Enter submit/continue, Esc end round
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('.modal, .menu')) return;
      const winEl = document.activeElement?.closest('.win');
      if (winEl && !winEl.querySelector('[data-learn-round]')) return;
      if (fb && e.key === 'Enter') {
        e.preventDefault();
        nextTurn(roundRef.current);
        return;
      }
      if (!turn || fb) return;
      if (turn.q.type === 'mc' && /^[1-4]$/.test(e.key) && turn.revealOptions) {
        const opts = turn.q.options.filter((o) => !turn.removed.includes(o));
        const o = opts[Number(e.key) - 1];
        if (o) finish(normalize(o) === normalize((turn.q as { answer: string }).answer), o);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (!turn) return <div className="winbody winbody--pad">Loading…</div>;
  const rc = turn.cardId ? (fb ? fb.before : round).cards[turn.cardId] : null;
  const q = turn.q;
  const canHint = !fb && (q.type === 'mc' || q.type === 'type' || q.type === 'fill');

  const hint = () => {
    if (!rewards || !canHint) return;
    const h = useHint(rewards, firstHint);
    if (!h.ok) return void msgBox({ title: 'Hint', icon: 'info', text: 'You need 1 coin for a hint. Answer right on the first try to earn coins, or buy hints in the Shop.' });
    setFirstHint(false);
    persistRewards(h.rewards);
    if (q.type === 'mc') {
      const wrong = q.options.filter((o) => normalize(o) !== normalize(q.answer) && !turn.removed.includes(o));
      if (wrong.length) setTurn({ ...turn, removed: [...turn.removed, wrong[Math.floor(Math.random() * wrong.length)]], revealOptions: true });
    } else setTurn({ ...turn, hintText: hintMask(answerOf(q)) });
  };

  const passage = card && explain ? findPassage(pack.data, card) : null;
  const strip = (
    <div className="status-strip" aria-label="Round status" data-testid="status-strip">
      {heartsOn && rewards && (
        <span title="Hearts" data-testid="hearts">
          <span className="sh">❤</span> {rewards.hearts}
          {rewards.superHearts > 0 && <span className="sh-super"> ❤{rewards.superHearts}</span>}
        </span>
      )}
      <span title="XP this round" data-testid="xp">
        ⚡ {xp} XP{turn.lightning && !fb ? ' (2x)' : ''}
      </span>
      {rewards && <span title="Streak">🔥 {rewards.streak}</span>}
      {rewards && (
        <span title="Coins" data-testid="coins">
          <Icon name="shop" /> {rewards.coins}
        </span>
      )}
      <span className="grow" />
      <span data-testid="progress">
        {round.doneCount} / {round.poolSize}
      </span>
      <button className="btn btn--small btn--icon" aria-label="Options" onClick={(e) => gear(e.currentTarget)} data-testid="gear">
        ⚙
      </button>
    </div>
  );

  return (
    <div className="winbody" data-learn-round style={{ padding: 4 }}>
      {strip}
      <Progress value={round.doneCount} max={round.poolSize} label="Cards done" />
      {onBreak(timer.state) && (
        <div className="row" style={{ padding: '4px 2px' }} role="status">
          You&apos;re on a break 🙂 You can keep going if you want.
        </div>
      )}
      {turn.lightning && !fb && (
        <div style={{ marginTop: 4 }} aria-label="Lightning round: 10 seconds">
          <strong>⚡ Lightning round</strong>
          <div className="lightning-bar" style={{ animation: reducedMotion() ? undefined : 'lightning 10s linear forwards' }} />
          <style>{'@keyframes lightning { from { transform: scaleX(1) } to { transform: scaleX(0) } }'}</style>
        </div>
      )}
      <div className={`page qcard ${flash}`} style={{ marginTop: 4, flex: 1, overflow: 'auto' }} data-qtype={turn.qtype} data-card={turn.cardId ?? ''} data-testid="question">
        {rc?.forgotten && <div className="tag-forgotten" data-testid="forgotten">Forgotten</div>}
        <QuestionView
          key={turn.startedAt}
          turn={turn}
          fb={fb}
          typed={typed}
          setTyped={setTyped}
          inputRef={inputRef}
          onSubmit={submitTyped}
          finish={finish}
          revealOptions={() => setTurn({ ...turn, revealOptions: true })}
          matchState={matchState}
          setMatchState={setMatchState}
          orderPicked={orderPicked}
          setOrderPicked={setOrderPicked}
          heartsOn={heartsOn}
          rewards={rewards}
          persistRewards={persistRewards}
        />
        {fb && <Feedback fb={fb} q={q} />}
        {explain && (
          <div className="fb" style={{ borderColor: 'var(--sel)' }} aria-label="Explain">
            <p className="fb__title">From your reviewer{passage ? ` (${passage.lessonTitle})` : ''}:</p>
            {passage ? (
              <>
                <p style={{ margin: '4px 0' }}>
                  <Markup text={passage.text} hl={new Set(normalize(stripMarkup(card!.term).replace(/\([^)]*\)/g, '')).split(' '))} />
                </p>
                <button className="btn btn--small" onClick={() => open('document', { id: pack.id, block: passage.anchor, jump: Date.now() })}>
                  Open in reviewer
                </button>
              </>
            ) : (
              <p style={{ margin: '4px 0' }}>This card isn&apos;t in the reviewer text, so there&apos;s nothing to show.</p>
            )}
          </div>
        )}
      </div>
      <div className="row" style={{ paddingTop: 4 }}>
        {!fb && turn.qtype !== 'order' && turn.qtype !== 'match' && (
          <>
            <button className="btn btn--small" onClick={hint} disabled={!canHint} title="Costs 1 coin">
              Hint
            </button>
            <button className="btn btn--small" onClick={() => finish(false, '', { revealed: true })} data-testid="reveal">
              Reveal
            </button>
          </>
        )}
        {card && (
          <button className="btn btn--small" aria-pressed={explain} onClick={() => setExplain((x) => !x)}>
            Explain
          </button>
        )}
        <span className="grow" />
        {fb && (fb.qtype === 'type' || fb.qtype === 'fill') && !fb.revealed && !fb.timedOut && (
          <button className="btn btn--small" onClick={override} disabled={fb.overridden} data-testid="override">
            {fb.correct ? 'Actually wrong' : 'I was right'}
          </button>
        )}
        {fb && !(fb.correct && fb.exact && !fb.overridden) && (
          <button className="btn btn--default" onClick={() => nextTurn(roundRef.current)} data-testid="continue" autoFocus>
            Continue
          </button>
        )}
      </div>
    </div>
  );
}

function QuestionView({
  turn,
  fb,
  typed,
  setTyped,
  inputRef,
  onSubmit,
  finish,
  revealOptions,
  matchState,
  setMatchState,
  orderPicked,
  setOrderPicked,
  heartsOn,
  rewards,
  persistRewards,
}: {
  turn: Turn;
  fb: Fb | null;
  typed: string;
  setTyped: (s: string) => void;
  inputRef: React.RefObject<HTMLInputElement>;
  onSubmit: () => void;
  finish: (correct: boolean, given: string, extra?: { revealed?: boolean; timedOut?: boolean; exact?: boolean; expected?: string }) => void;
  revealOptions: () => void;
  matchState: { pickedTerm: number | null; done: number[]; wrong: boolean; heartTaken: boolean };
  setMatchState: (s: { pickedTerm: number | null; done: number[]; wrong: boolean; heartTaken: boolean }) => void;
  orderPicked: number[];
  setOrderPicked: (p: number[]) => void;
  heartsOn: boolean;
  rewards: Rewards | null;
  persistRewards: (r: Rewards) => void;
}): ReactElement {
  const q = turn.q;
  const [flipped, setFlipped] = useState(false);
  const [shake, setShake] = useState(-1);
  const blankify = (s: string) =>
    s.split('____').map((part, i, arr) => (
      <span key={i}>
        {part}
        {i < arr.length - 1 && <span className="blank" aria-label="blank" />}
      </span>
    ));
  switch (q.type) {
    case 'mc': {
      const opts = q.options.filter((o) => !turn.removed.includes(o));
      return (
        <>
          <p className={`prompt${q.prompt.length > 160 ? ' prompt--long' : ''}`} data-testid="prompt">
            {blankify(q.prompt)}
          </p>
          {!turn.revealOptions && !fb ? (
            <button className="btn" onClick={revealOptions} data-testid="show-options">
              Show options
            </button>
          ) : (
            <div className="opts" role="group" aria-label="Choices">
              {opts.map((o, i) => {
                const right = normalize(o) === normalize(q.answer);
                const cls = fb ? (right ? ' is-right' : o === fb.answer ? ' is-wrong' : '') : '';
                return (
                  <button key={o} className={`opt${cls}`} disabled={!!fb} onClick={() => finish(right, o)} data-testid="option">
                    <span className="opt__key">{i + 1}</span>
                    <span>{o}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      );
    }
    case 'tf':
      return (
        <>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            True or false?
          </p>
          <p className="prompt" data-testid="prompt">
            {blankify(q.prompt)}
          </p>
          <p className="prompt" style={{ fontWeight: 700 }} data-testid="tf-shown">
            → {q.shown}
          </p>
          <div className="row">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                className={`opt${fb ? (v === q.truth ? ' is-right' : fb.answer === String(v) ? ' is-wrong' : '') : ''}`}
                style={{ flex: 1 }}
                disabled={!!fb}
                onClick={() => finish(v === q.truth, String(v), { expected: q.truth ? 'True' : `False. The answer is ${q.answer}` })}
                data-testid={v ? 'tf-true' : 'tf-false'}
              >
                {v ? 'True' : 'False'}
              </button>
            ))}
          </div>
        </>
      );
    case 'type':
    case 'fill':
      return (
        <>
          {q.type === 'fill' && (
            <p className="muted" style={{ margin: '0 0 6px' }}>
              Fill in the missing word. Hint: <strong>{q.hint}</strong>
            </p>
          )}
          <p className={`prompt${q.prompt.length > 160 ? ' prompt--long' : ''}`} data-testid="prompt">
            {blankify(q.prompt)}
          </p>
          {turn.hintText && (
            <p style={{ fontFamily: 'monospace', letterSpacing: 2 }} aria-label="Hint">
              {turn.hintText}
            </p>
          )}
          {!fb && (
            <form
              className="row"
              style={{ flexWrap: 'nowrap' }}
              onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
              }}
            >
              <input
                ref={inputRef}
                className="field field--read grow"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={q.type === 'type' && q.long ? 'Type the meaning…' : 'Type the answer…'}
                aria-label="Your answer"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                data-testid="answer"
              />
              <button className="btn btn--default" type="submit">
                Check
              </button>
            </form>
          )}
        </>
      );
    case 'flip':
      return (
        <>
          <button className="flip" onClick={() => setFlipped((f) => !f)} data-testid="flip" aria-label={flipped ? 'Card back' : 'Card front. Tap to flip.'}>
            <span className="prompt" style={{ margin: 0 }}>
              {flipped ? <strong>{q.back}</strong> : blankify(q.front)}
            </span>
          </button>
          {!flipped && <p className="muted">Say the answer in your head, then tap the card to flip it.</p>}
          {flipped && !fb && (
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn btn--default" onClick={() => finish(true, 'got it')} data-testid="flip-got">
                I got it
              </button>
              <button className="btn" onClick={() => finish(false, 'missed', { expected: q.back })} data-testid="flip-missed">
                I missed it
              </button>
            </div>
          )}
        </>
      );
    case 'match': {
      const { pickedTerm, done } = matchState;
      const pick = (pi: number) => {
        if (fb || pickedTerm === null || done.includes(pi)) return;
        if (pi === pickedTerm) {
          const nd = [...done, pi];
          setMatchState({ ...matchState, pickedTerm: null, done: nd });
          if (nd.length === q.pairs.length) finish(!matchState.wrong, 'match');
        } else {
          setShake(pi);
          setTimeout(() => setShake(-1), 320);
          let heartTaken = matchState.heartTaken;
          if (heartsOn && rewards && !heartTaken) {
            persistRewards(loseHeart(rewards, 'match', Date.now()).rewards);
            heartTaken = true;
          }
          setMatchState({ ...matchState, wrong: true, heartTaken, pickedTerm: null });
        }
      };
      return (
        <>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            Match the pairs: tap a term, then its meaning.
          </p>
          <div className="matchgrid">
            <div className="opts">
              {q.pairs.map((p, i) => (
                <button
                  key={i}
                  className={`opt${pickedTerm === i ? ' is-picked' : ''}${done.includes(i) ? ' is-done' : ''}`}
                  disabled={done.includes(i) || !!fb}
                  onClick={() => setMatchState({ ...matchState, pickedTerm: i })}
                  data-testid="match-term"
                  data-card={p.cardId}
                >
                  {p.term}
                </button>
              ))}
            </div>
            <div className="opts">
              {q.order.map((pi) => (
                <button
                  key={pi}
                  className={`opt${done.includes(pi) ? ' is-done' : ''}${shake === pi ? ' shake' : ''}`}
                  disabled={done.includes(pi) || !!fb}
                  onClick={() => pick(pi)}
                  title={q.pairs[pi].full}
                  data-testid="match-prompt"
                  data-card={q.pairs[pi].cardId}
                >
                  {q.pairs[pi].prompt}
                </button>
              ))}
            </div>
          </div>
        </>
      );
    }
    case 'order':
      return (
        <>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            Put these in order: tap them from first to last.
          </p>
          <p className="prompt" style={{ fontWeight: 700 }}>
            {q.heading}
          </p>
          <ol style={{ margin: '0 0 8px', paddingLeft: 22 }}>
            {orderPicked.map((i) => (
              <li key={i}>{q.items[i]}</li>
            ))}
          </ol>
          <div className="opts">
            {q.shuffled
              .filter((i) => !orderPicked.includes(i))
              .map((i) => (
                <button
                  key={i}
                  className="opt"
                  disabled={!!fb}
                  onClick={() => {
                    const p = [...orderPicked, i];
                    setOrderPicked(p);
                    if (p.length === q.items.length) finish(checkOrder(q, p), 'order', { expected: q.items.map((t, k) => `${k + 1}. ${t}`).join('  ') });
                  }}
                >
                  {q.items[i]}
                </button>
              ))}
          </div>
          {orderPicked.length > 0 && !fb && (
            <button className="btn btn--small" onClick={() => setOrderPicked([])} style={{ marginTop: 6 }}>
              Start over
            </button>
          )}
        </>
      );
  }
}

function Feedback({ fb, q }: { fb: Fb; q: Question }): ReactElement {
  if (fb.correct)
    return (
      <div className="fb fb--right" data-testid="feedback-right" role="status">
        <p className="fb__title">
          {fb.overridden ? 'Marked right' : 'Correct!'} {fb.xp ? `+${fb.xp} XP` : ''}
        </p>
        {!fb.exact && fb.expected && (
          <p style={{ margin: 0 }}>
            Exact answer: <strong>{fb.expected}</strong>
          </p>
        )}
        {fb.units && <Units u={fb.units} />}
      </div>
    );
  const typedQ = q.type === 'type' || q.type === 'fill';
  return (
    <div className="fb fb--wrong" data-testid="feedback-wrong" role="status">
      <p className="fb__title">
        {fb.overridden ? 'Marked wrong' : fb.revealed ? 'Here’s the answer:' : fb.timedOut ? 'Time’s up!' : 'Not quite.'}
        {fb.lostHeart === 'red' ? ' −1 ❤' : fb.lostHeart === 'super' ? ' −1 Super Heart' : ''}
      </p>
      {typedQ && fb.answer && !fb.units && (
        <>
          <p className="muted" style={{ margin: 0 }}>
            Your answer vs the correct one:
          </p>
          <Diff answer={fb.answer} expected={fb.expected} />
        </>
      )}
      {q.type !== 'match' && (
        <p style={{ margin: '2px 0' }}>
          Correct: <strong>{fb.expected}</strong>
        </p>
      )}
      {fb.units && <Units u={fb.units} />}
      <p className="muted" style={{ margin: '4px 0 0' }}>
        {q.type === 'order' ? '' : 'This card will come back later in the round.'}
      </p>
    </div>
  );
}

function Units({ u }: { u: IdeaUnitResult }): ReactElement {
  return (
    <>
      <p className="muted" style={{ margin: '6px 0 0' }}>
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
