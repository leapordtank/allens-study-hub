import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';
import { useSettings, reducedMotion, usePhone } from '../shared/hooks';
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
  roundProgress,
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
import { blankAll, chooseBlank, resolveHighlights } from '../../core/highlights';
import {
  blankHints,
  blankPassageText,
  buildDefFlip,
  buildDefMatch,
  buildDefMc,
  buildDefTf,
  buildDefType,
  buildPassage,
  askedBlanks,
  chooseBlanks,
  gradeBlanks,
  type Blank,
  type DefQuestion,
} from '../../core/defcards';
import { addXp, comboMult, pastBedtime } from '../../core/gamify';
import { defOnly, packStyle, styleFor } from '../../core/cardinfo';
import { isDue } from '../../core/scheduler';
import { accepted, gradeLong, gradeShort } from '../../core/grade';
import { normalize } from '../../core/normalize';
import { stripMarkup } from '../../core/markup';
import { coinsFor, countQuestion, loseHeart, useHint, xpFor, type QType, type Rewards } from '../../core/rewards';
import type { IdeaUnitResult } from '../../core/ideaUnits';
import { chime } from '../../os/sound';
import { msgBox, confirmBox, toast } from '../../os/Dialog';
import { menuFromElement } from '../../os/ContextMenu';
import { open } from '../../os/wm';
import { startHeartsBreak, useTimer, onBreak } from '../../os/timerService';
import { Diff, Progress } from '../shared/Bits';
import { Markup } from '../shared/Markup';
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
  q: Question | DefQuestion;
  lightning: boolean;
  startedAt: number;
  revealOptions: boolean;
  removed: string[]; // options removed by hints
  hintText?: string;
  /** definition style: the blanks this question hides */
  blanks?: Blank[];
  /** the green words were picked by the app (the card has none of its own) */
  autoPicked?: boolean;
  early: boolean;
}

const DEF_TYPES = ['dmc', 'dtype', 'dtf', 'dflip', 'dmatch'];
export const isDefQ = (q: Question | DefQuestion): q is DefQuestion => DEF_TYPES.includes(q.type);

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
  perBlank?: boolean[];
}

function answerOf(q: Question | DefQuestion): string {
  switch (q.type) {
    case 'dmc':
      return q.answer;
    case 'dtf':
      return q.passage.blanks[0]?.answer ?? '';
    case 'dtype':
    case 'dflip':
      return q.passage.blanks.map((b) => b.answer).join(' · ');
    case 'dmatch':
      return '';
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
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const timer = useTimer();
  const phone = usePhone(); // the status strip is tight on phones: Read aloud lives in the ⚙ menu there
  // when a planned break starts during a round, pause it (once per break)
  const [paused, setPaused] = useState(false);
  const breakNow = onBreak(timer.state);
  const wasBreak = useRef(breakNow);
  useEffect(() => {
    if (breakNow && !wasBreak.current) setPaused(true);
    if (!breakNow) setPaused(false);
    wasBreak.current = breakNow;
  }, [breakNow]);
  // read the question aloud (Web Speech, works offline with the device's voices)
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const speak = () => {
    if (!canSpeak) return;
    const el = roundEl.current?.querySelector<HTMLElement>('.qcard');
    const text = (el?.innerText ?? '').replace(/_{2,}/g, ' blank ').replace(/\[(\d+)\]/g, ' $1 ').replace(/\s+/g, ' ').trim();
    if (!text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /\b(ang|ng|mga|sa|ay|na)\b/i.test(text) ? 'fil-PH' : 'en-US';
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  };
  useEffect(() => () => void (canSpeak && window.speechSynthesis.cancel()), []);
  const cards = useMemo(() => new Map(pack.data.cards.map((c) => [c.id, c])), [pack]);
  const [round, setRound] = useState(initial);
  const [rewards, setRewards] = useState<Rewards | null>(null);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [fb, setFb] = useState<Fb | null>(null);
  const [typed, setTyped] = useState('');
  const [typedMulti, setTypedMulti] = useState<string[]>([]);
  const [combo, setCombo] = useState(0);
  const comboRef = useRef(0);
  const mcStepRef = useRef<{ options: string[]; answer: string } | null>(null);
  const typedRight = useRef(0);
  const focus = !!settings.focus?.learn;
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
  // Keep it simple: no hearts, so studying is never blocked
  const heartsOn = settings.hearts && !settings.simple && !flashMode;

  useEffect(() => {
    repo.getRewards().then((r) => {
      setRewards(r);
      if (xpAtStart.current === null) xpAtStart.current = r.xpTotal;
    });
    repo.statesFor(pack.id).then((m) => (states.current = m));
    repo.editsFor(pack.id).then((es) => es.forEach((e) => e.highlights !== undefined && edits.current.set(e.cardId, e.highlights)));
  }, [pack.id]);

  // save the round when the window closes mid-round (misses already made still count)
  const save = useCallback(async (r: Round) => {
    if (saved.current) return [] as string[];
    saved.current = true;
    const today = localDate();
    const exam = pack.examDate && pack.examDate >= today ? pack.examDate : undefined;
    const st: Record<string, CardState | undefined> = {};
    for (const id of Object.keys(r.cards)) st[id] = states.current.get(id);
    const out = roundOutcome(r, st, (id) => newState(pack.id, id, today), today, exam, {
      fsrs: settingsRef.current.scheduler === 'boxes' ? undefined : { retention: settingsRef.current.retention ?? 0.9 },
      cram: !!cfg.cram,
    });
    if (out.updates.length) await repo.putStates(out.updates);
    newlyMastered.current = out.updates.filter((u) => u.box >= 3 && (st[u.cardId]?.box ?? 0) < 3).length;
    return out.capped;
  }, [pack]);
  const newlyMastered = useRef(0);
  const xpAtStart = useRef<number | null>(null);

  const style = packStyle(pack.data, settings.studyStyle);
  const hideAll = settings.hideAllGreen;
  /** own green words, else default ones; `auto` = nothing of his, so the app picks key words */
  const hlInfo = useCallback(
    (c: Card): { hl: string[]; auto: boolean } => {
      // one resolver for every screen: an explicit [] ("remove all green words") is respected, never auto-picked
      const e = edits.current.get(c.id);
      return resolveHighlights(c, e !== undefined ? { highlights: e } : undefined);
    },
    [],
  );
  const hlOf = useCallback((c: Card): string[] => hlInfo(c).hl, [hlInfo]);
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
      setTypedMulti([]);
      setFlash('');
      setExplain(false);
      setMatchState({ pickedTerm: null, done: [], wrong: false, heartTaken: false });
      setOrderPicked([]);
      if (isFinished(r)) {
        void (async () => {
          const capped = await save(r);
          chime('done');
          const all = Object.values(r.cards);
          await repo.recordRound({
            packId: pack.id,
            typedRight: typedRight.current,
            perfect: all.length > 0 && all.every((c) => c.misses === 0),
            newlyMastered: newlyMastered.current,
            xpBefore: xpAtStart.current ?? 0,
          });
          onDone({ round: r, xp: xpRef.current, coins: coinsRef.current, capped, ms: Date.now() - r.startedAt, typeMisses: stats.typeMisses, times: stats.times });
        })();
        return;
      }
      // one ordering bonus per round in Mixed, after a few questions
      if (r.opts.style === 'mixed' && !r.orderUsed && r.qIndex === 3 && orderSrc.length) {
        const src = orderSrc[Math.floor(Math.random() * orderSrc.length)];
        setTurn({ cardId: null, qtype: 'order', q: buildOrder(src), lightning: false, startedAt: Date.now(), revealOptions: true, removed: [], early: false });
        return;
      }
      const rc = current(r)!;
      const card = cards.get(rc.cardId)!;
      const st0 = states.current.get(card.id);
      const early = !!st0 && st0.box > 0 && !isDue(st0, localDate(), pack.examDate && pack.examDate >= localDate() ? pack.examDate : undefined);
      const dirAnswer = rc.dir === 'term' ? stripMarkup(card.term) : stripMarkup(card.prompt);
      let qtype = pickType(r, rc, dirAnswer);

      // Definition (Gizmo) style: the card as one passage with its green words blanked
      const onlyDef = defOnly(card, styleFor(style, (st0?.seen ?? 0) + rc.tries));
      // a Question card is never a passage: its term is the answer and would show as the label
      const info = card.kind !== 'Q' && (cfg.cardStyle === 'definition' || onlyDef) && (rc.dir === 'term' || onlyDef) ? hlInfo(card) : { hl: [] as string[], auto: false };
      const hl = info.hl;
      if (hl.length && qtype !== 'order') {
        const chosen = chooseBlanks(hl, rc.box, (st0?.seen ?? 0) + rc.tries, { all: hideAll });
        const passage = buildPassage(card, hl, chosen, { hideTerm: onlyDef });
        const dopts = { hideAll, hideTerm: onlyDef, multi: settings.mcMulti };
        let dq: DefQuestion | null = null;
        if (qtype === 'mc') dq = buildDefMc(card, passage, pack.data.cards, hlOf, Math.random, dopts);
        else if (qtype === 'tf') dq = buildDefTf(card, passage, pack.data.cards, hlOf, Math.random, dopts);
        else if (qtype === 'match') dq = buildDefMatch([card, ...pool.filter((c) => c.id !== card.id)], hlOf, Math.random, dopts);
        else if (qtype === 'flip') dq = buildDefFlip(card, passage);
        if (!dq) {
          qtype = r.opts.style === 'flash' || (r.opts.style === 'mc' && qtype === 'mc') ? 'flip' : 'type';
          dq = qtype === 'flip' ? buildDefFlip(card, passage) : buildDefType(passage);
        }
        if (qtype === 'type') dq = buildDefType(passage);
        const blanks = dq.type === 'dmatch' ? undefined : askedBlanks(dq.passage.blanks);
        const lightning = lightningOn && isLightning(r, rc, qtype, answerOf(dq));
        setTypedMulti(blanks ? blanks.map(() => '') : []);
        setTurn({ cardId: card.id, qtype, q: dq, lightning, startedAt: Date.now(), revealOptions: !hideOptions, removed: [], blanks, early, autoPicked: info.auto });
        return;
      }

      let q: Question | null = null;
      if (qtype === 'type' && rc.dir === 'term' && rc.box >= 2) {
        const hl = hlOf(card);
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
      setTurn({ cardId: card.id, qtype, q, lightning, startedAt: Date.now(), revealOptions: !hideOptions, removed: [], early });
    },
    [cards, pack, pool, hideOptions, lightningOn, orderSrc, save, onDone, stats, cfg.cardStyle, hlOf, hlInfo, style, hideAll, settings.mcMulti],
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

  function finish(
    correct: boolean,
    given: string,
    extra: { revealed?: boolean; timedOut?: boolean; units?: IdeaUnitResult; exact?: boolean; expected?: string } = {},
    perBlank?: boolean[],
  ): void {
    if (!turn || fb) return;
    const ms = Date.now() - turn.startedAt;
    const r = roundRef.current;
    const rc = turn.cardId ? r.cards[turn.cardId] : null;
    const firstTry = !!rc && rc.firstTry === null;
    let gained = 0;
    let lost: 'red' | 'super' | null = null;
    let rw = rewards;
    // combo meter: consecutive right answers raise the multiplier; a miss resets it
    const prevMult = comboMult(comboRef.current);
    comboRef.current = correct ? comboRef.current + 1 : 0;
    setCombo(comboRef.current);
    if (correct && comboMult(comboRef.current) > prevMult) chime('combo');
    if (correct && (turn.qtype === 'type' || turn.qtype === 'fill')) typedRight.current++;
    if (rw && !flashMode && turn.qtype !== 'flip') {
      const x = xpFor({ qtype: turn.qtype, correct, ms, lightning: turn.lightning, combo: comboMult(comboRef.current) });
      gained = x.xp;
      const c = coinsFor(correct && firstTry);
      rw = addXp({ ...rw, coins: rw.coins + c, totalCorrect: rw.totalCorrect + (correct ? 1 : 0) }, gained, localDate());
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
      void repo.addLogs([{ packId: pack.id, cardId: turn.cardId, lessonId: card?.lesson, ts: Date.now(), app: 'learn', qtype: turn.qtype, correct, ms, answer: given || undefined, ...(turn.early ? { early: true } : {}) }]);
    setRound(next);
    const expected = extra.expected ?? answerOf(turn.q);
    setFb({ correct, answer: given, expected, units: extra.units, exact: extra.exact ?? correct, before: r, xp: gained, lostHeart: lost, revealed: extra.revealed, timedOut: extra.timedOut, qtype: turn.qtype, perBlank });
    if (correct) {
      chime('right');
      setFlash(reducedMotion() ? '' : 'flash-right');
      // Continue by default (reading the feedback is where learning happens); auto-advance is opt-in
      if ((extra.exact ?? true) && settings.autoAdvanceMs > 0) advanceT.current = window.setTimeout(() => nextTurn(next), settings.autoAdvanceMs);
    } else {
      chime('wrong');
      setFlash(reducedMotion() ? '' : 'flash-wrong shake');
    }
  }

  const submitTyped = (values?: string[]) => {
    if (!turn || !card || fb) return;
    const q = turn.q;
    if (q.type === 'dtype') {
      const vals = values ?? typedMulti;
      if (vals.every((t) => !t.trim())) return;
      const ok = gradeBlanks(vals, q.passage.blanks);
      const exact = q.passage.blanks.every((b, i) => normalize(vals[i] ?? '') === normalize(b.answer));
      return finish(
        ok.every(Boolean),
        vals.join(' · '),
        { exact, expected: q.passage.blanks.map((b) => `[${b.n}] ${b.answer}`).join('   ') },
        ok,
      );
    }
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
        text: 'Out of hearts — take a 10-minute break.\nYou can keep studying with Flashcards, the reviewer, Blurt or Cover.',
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

  const roundEl = useRef<HTMLDivElement>(null);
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
        { label: `${focus ? '✓ ' : ''}Focus mode (F)`, onClick: toggleFocus, testId: 'gear-focus' },
        { label: `${hideOptions ? '✓ ' : ''}Hide options initially`, onClick: () => setHideOptions((h) => !h) },
        { label: `${lightningOn ? '✓ ' : ''}Lightning rounds`, onClick: () => setLightningOn((h) => !h) },
        { label: `${settings.sound ? '✓ ' : ''}Sounds`, onClick: () => repo.setSetting('sound', !settings.sound) },
        { sep: true },
        ...(canSpeak ? [{ label: 'Read the question aloud', onClick: speak, testId: 'gear-speak' }] : []),
        { label: 'End round', onClick: endRound, testId: 'gear-end' },
      ],
      'Learn options',
    );
  const heartsOnZero = () => settings.hearts && !settings.simple && !!rewards && rewards.hearts <= 0 && rewards.superHearts <= 0;
  const toggleFocus = () => {
    const on = !settings.focus?.learn;
    void repo.setSetting('focus', { ...(settings.focus ?? {}), learn: on });
    // phones: Learn goes truly full-screen
    if (window.innerWidth < 900 && document.fullscreenEnabled) {
      if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    }
  };

  // keyboard: 1–4 options, Enter submit/continue, Esc end round
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // a key already handled (the feedback box, a button) must not act twice
      if (e.defaultPrevented || document.querySelector('.modal, .menu')) return;
      // only the window he is working in: never another Learn window, never another app
      const mine = roundEl.current?.closest('.win');
      const activeWin = document.querySelector('.win.is-active') ?? document.activeElement?.closest('.win');
      if (mine && activeWin && activeWin !== mine) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(e.target as HTMLElement)?.isContentEditable;
      if (e.key === 'Escape' && !typing) {
        e.preventDefault();
        void endRound();
        return;
      }
      if (fb && (e.key === 'Enter' || (e.key === ' ' && !typing))) {
        e.preventDefault();
        nextTurn(roundRef.current);
        return;
      }
      if (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return; // the button's own click does it
      if ((e.key === 'f' || e.key === 'F') && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleFocus();
        return;
      }
      if (!turn || fb) return;
      if ((turn.q.type === 'mc' || turn.q.type === 'dmc') && /^[1-4]$/.test(e.key) && turn.revealOptions && !typing) {
        if (turn.q.type === 'dmc') {
          // the option buttons know which blank is being asked
          roundEl.current?.querySelectorAll<HTMLButtonElement>('[data-testid="option"]')[Number(e.key) - 1]?.click();
          return;
        }
        const opts = turn.q.options.filter((o) => !turn.removed.includes(o));
        const o = opts[Number(e.key) - 1];
        if (o) finish(normalize(o) === normalize(turn.q.answer), o);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (!turn) return <div className="winbody winbody--pad">Loading…</div>;
  const rc = turn.cardId ? (fb ? fb.before : round).cards[turn.cardId] : null;
  const q = turn.q;
  const canHint = !fb && (q.type === 'mc' || q.type === 'type' || q.type === 'fill' || q.type === 'dmc' || q.type === 'dtype');

  const hint = () => {
    if (!rewards || !canHint) return;
    // nothing left to remove: don't spend a coin
    if (q.type === 'mc' || q.type === 'dmc') {
      const src0 = q.type === 'dmc' && mcStepRef.current ? mcStepRef.current : q;
      if (!src0.options.some((o) => normalize(o) !== normalize(src0.answer) && !turn.removed.includes(o))) return void toast('No more wrong options to remove.');
    }
    if (turn.hintText) return void toast('The hint is already shown.');
    const h = useHint(rewards, firstHint);
    if (!h.ok) return void msgBox({ title: 'Hint', icon: 'info', text: 'You need 1 coin for a hint. Answer right on the first try to earn coins, or buy hints in the Shop.' });
    setFirstHint(false);
    persistRewards(h.rewards);
    if (q.type === 'mc' || q.type === 'dmc') {
      const src = q.type === 'dmc' && mcStepRef.current ? mcStepRef.current : q;
      const wrong = src.options.filter((o) => normalize(o) !== normalize(src.answer) && !turn.removed.includes(o));
      if (wrong.length) setTurn({ ...turn, removed: [...turn.removed, wrong[Math.floor(Math.random() * wrong.length)]], revealOptions: true });
    } else if (q.type === 'dtype') {
      // letter masks only for the blanked words
      setTurn({ ...turn, hintText: (() => {
          const asked = askedBlanks(q.passage.blanks);
          return blankHints(asked).map((h, i) => `[${asked[i].n}] ${h}`).join('   ');
        })() });
    } else setTurn({ ...turn, hintText: hintMask(answerOf(q)) });
  };

  const passage = card && explain ? findPassage(pack.data, card) : null;
  // Explain before answering shows the passage with the same blanks; in full only after answering
  const explainText = (() => {
    if (!passage || !card) return '';
    if (fb) return passage.text;
    if (turn.q && 'passage' in turn.q) return blankPassageText(passage.text, turn.q.passage.blanks);
    // any other question: hide the answer, the term and the card's green words until he answers
    const ans = turn.q ? stripMarkup(answerOf(turn.q)) : '';
    if (ans.split(/\s+/).filter(Boolean).length > 6) return 'The passage shows after you answer (it has the answer in it).';
    const term = stripMarkup(card.term);
    const hide = [...new Set([term, ans, ...hlOf(card)].map((x) => x.trim()).filter(Boolean))].map((x) => ({ answer: x, alts: x === term ? card.alts : undefined }));
    return blankAll(passage.text, hide);
  })();
  const mult = comboMult(combo);
  const strip = focus ? (
    // focus mode: the strip collapses to a thin progress line
    <div className="focus-line" data-testid="focus-line" title={`${round.doneCount} / ${round.poolSize}`}>
      <i style={{ width: `${round.poolSize ? (round.doneCount / round.poolSize) * 100 : 0}%` }} />
      <button className="focus-peek" aria-label="Show status (leave focus mode)" onClick={toggleFocus}>
        ▾
      </button>
    </div>
  ) : (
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
      {!settings.simple && (
        <span className="combo" title={`Combo: ${combo} in a row`} data-testid="combo">
          <span className="combo__bar" aria-hidden>
            <i style={{ width: `${Math.min(100, (combo / 10) * 100)}%` }} />
          </span>
          {mult > 1 ? `×${mult}` : `${combo}`}
        </span>
      )}
      {rewards && <span title="Streak">🔥 {rewards.streak}</span>}
      {rewards && !settings.simple && (
        <span title="Coins" data-testid="coins">
          <Icon name="shop" /> {rewards.coins}
        </span>
      )}
      <span className="grow" />
      <span data-testid="progress">
        {round.doneCount} / {round.poolSize}
      </span>
      {canSpeak && !phone && (
        <button className="btn btn--small btn--icon" aria-label="Read the question aloud" title="Read aloud" onClick={speak} data-testid="speak">
          <Icon name="soundOn" />
        </button>
      )}
      <button className="btn btn--small btn--icon" aria-label="Options" onClick={(e) => gear(e.currentTarget)} data-testid="gear">
        ⚙
      </button>
    </div>
  );
  const late = pastBedtime(new Date(), settings.bedtime);
  const def = isDefQ(q);

  return (
    <div ref={roundEl} className={`winbody${focus ? ' is-focus' : ''}`} data-learn-round style={{ padding: 4 }}>
      {strip}
      {!focus && <Progress value={roundProgress(round)} max={round.poolSize} label="Cards done" />}
      {late && (
        <div className="row" style={{ padding: '4px 2px' }} role="status" data-testid="bedtime">
          🌙 Sleep helps you remember. Finish this round and rest?
        </div>
      )}
      {onBreak(timer.state) && !paused && (
        <div className="row" style={{ padding: '4px 2px' }} role="status">
          You&apos;re on a break 🙂 You can keep going if you want.
        </div>
      )}
      {paused && (
        // a planned break started: the round waits (breaks on a schedule beat pushing through)
        <div className="fb" role="dialog" aria-label="Break" data-testid="learn-paused" style={{ marginTop: 4 }}>
          <p className="fb__title">Break time. Learn is paused.</p>
          <p style={{ margin: '4px 0' }}>Stand up, drink water, look far away. Your round waits right here.</p>
          <button className="btn" onClick={() => setPaused(false)} data-testid="learn-resume">
            Keep going anyway
          </button>
        </div>
      )}
      {turn.lightning && !fb && (
        <div style={{ marginTop: 4 }} aria-label="Lightning round: 10 seconds">
          <strong>⚡ Lightning round</strong>
          <div className="lightning-bar" style={{ animation: reducedMotion() ? undefined : 'lightning 10s linear forwards' }} />
          <style>{'@keyframes lightning { from { transform: scaleX(1) } to { transform: scaleX(0) } }'}</style>
        </div>
      )}
      <div
        className={`page qcard ${flash}`}
        style={{ marginTop: 4, flex: 1, overflow: 'auto' }}
        data-qtype={turn.qtype}
        data-style={def ? 'definition' : 'term'}
        data-card={turn.cardId ?? ''}
        data-testid="question"
      >
        {rc?.forgotten && <div className="tag-forgotten" data-testid="forgotten">Forgotten</div>}
        {def ? (
          <DefQuestionView
            key={turn.startedAt}
            packId={pack.id}
            q={q}
            fb={fb}
            turn={turn}
            typed={typedMulti}
            setTyped={setTypedMulti}
            onSubmit={submitTyped}
            mcStepRef={mcStepRef}
            oneBox={settings.typeOneBox}
            finish={finish}
            revealOptions={() => setTurn({ ...turn, revealOptions: true })}
            matchState={matchState}
            setMatchState={setMatchState}
            heartsOn={heartsOn}
            rewards={rewards}
            persistRewards={persistRewards}
          />
        ) : (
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
        )}
        {fb && (
          // tap anywhere on the feedback to continue
          <div
            role="button"
            tabIndex={0}
            aria-label="Continue to the next question"
            onClick={() => nextTurn(roundRef.current)}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                nextTurn(roundRef.current);
              }
            }}
            style={{ cursor: 'pointer' }}
            data-testid="feedback-area"
          >
            <Feedback fb={fb} q={q} />
          </div>
        )}
        {explain && (
          <div className="fb" style={{ borderColor: 'var(--sel)' }} aria-label="Explain">
            <p className="fb__title">From your reviewer{passage ? ` (${passage.lessonTitle})` : ''}:</p>
            {passage ? (
              <>
                <p style={{ margin: '4px 0' }}>
                  <Markup text={explainText} hl={fb ? new Set(normalize(stripMarkup(card!.term).replace(/\([^)]*\)/g, '')).split(' ')) : undefined} />
                </p>
                {fb && (
                  <button className="btn btn--small" onClick={() => open('document', { id: pack.id, block: passage.anchor, jump: Date.now() })}>
                    Open in reviewer
                  </button>
                )}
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
        {fb && !(fb.correct && fb.exact && !fb.overridden && settings.autoAdvanceMs > 0) && (
          <button className="btn btn--default btn--continue" onClick={() => nextTurn(roundRef.current)} data-testid="continue" autoFocus>
            Continue ⏎
          </button>
        )}
      </div>
    </div>
  );
}

/** Definition-style question: label + passage with numbered blanks. */
const p0Blanks = (q: DefQuestion): Blank[] => (q.type === 'dmatch' ? [] : q.passage.blanks);

function DefQuestionView({
  q,
  fb,
  turn,
  typed,
  setTyped,
  onSubmit,
  mcStepRef,
  oneBox,
  finish,
  revealOptions,
  matchState,
  setMatchState,
  heartsOn,
  rewards,
  persistRewards,
  packId,
}: {
  q: DefQuestion;
  packId: string;
  fb: Fb | null;
  turn: Turn;
  typed: string[];
  setTyped: (v: string[]) => void;
  onSubmit: (values?: string[]) => void;
  mcStepRef: React.MutableRefObject<{ options: string[]; answer: string } | null>;
  oneBox: boolean;
  finish: (correct: boolean, given: string, extra?: { revealed?: boolean; exact?: boolean; expected?: string }, perBlank?: boolean[]) => void;
  revealOptions: () => void;
  matchState: { pickedTerm: number | null; done: number[]; wrong: boolean; heartTaken: boolean };
  setMatchState: (s: { pickedTerm: number | null; done: number[]; wrong: boolean; heartTaken: boolean }) => void;
  heartsOn: boolean;
  rewards: Rewards | null;
  persistRewards: (r: Rewards) => void;
}): ReactElement {
  const [flipped, setFlipped] = useState(false);
  const [shake, setShake] = useState(-1);
  const firstRef = useRef<HTMLInputElement>(null);
  // several missing words in multiple choice: one after another
  const [picks, setPicks] = useState<{ ans: string; ok: boolean }[]>([]);
  // one box for every missing word, in any order
  const [entry, setEntry] = useState('');
  const [stray, setStray] = useState<string[]>([]);
  // wrong guesses in the one box: after 3 the card is checked (no endless free guessing)
  const misses = useRef(0);
  useEffect(() => void (misses.current = 0), [q]);
  /** Words (one, or several split by comma / semicolon) land on the unfilled blank they match. */
  const place = (raw: string): { next: string[]; done: boolean } => {
    const next = p0Blanks(q).map((_, i) => typed[i] ?? '');
    const blanks = p0Blanks(q);
    const bad: string[] = [];
    // the whole entry first: an answer can itself contain a comma ("Manila, Philippines")
    const whole = raw.trim();
    const wholeHit = whole && blanks.some((b, i) => !next[i].trim() && gradeShort(whole, { term: b.answer, alts: b.alts }).correct);
    for (const t of (wholeHit ? [whole] : raw.split(/[,;]+/)).map((x) => x.trim()).filter(Boolean)) {
      const free = blanks.map((b, i) => ({ b, i })).filter(({ i }) => !next[i].trim());
      const exact = free.find(({ b }) => normalize(t) === normalize(b.answer));
      const hit = exact ?? free.find(({ b }) => gradeShort(t, { term: b.answer, alts: b.alts }).correct);
      if (hit) next[hit.i] = t;
      else bad.push(t);
    }
    setTyped(next);
    setStray(bad);
    misses.current += bad.length;
    return { next, done: next.every((x) => x.trim()) };
  };
  useEffect(() => {
    if (q.type === 'dtype' && !fb) firstRef.current?.focus();
  }, [q.type, fb]);
  if (q.type === 'dmatch') {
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
          Match each missing word to its card.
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
                {p.answer}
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
                <Passage text={q.pairs[pi].prompt} />
              </button>
            ))}
          </div>
        </div>
      </>
    );
  }
  const p = q.passage;
  const showAnswers = !!fb || (q.type === 'dflip' && flipped);
  // words already placed (one-box typing) or already chosen (multi-step multiple choice) show in the sentence
  // (only words already PLACED in one-box mode; never what is merely being typed, that would show the answer)
  const filled: Blank[] = q.type === 'dtype' ? (oneBox && p.blanks.length > 1 ? p.blanks.filter((_, i) => (typed[i] ?? '').trim()) : []) : q.type === 'dmc' ? p.blanks.slice(0, picks.length) : [];
  const shown = showAnswers ? p.blanks : filled;
  const card = (
    <div className="defcard" data-testid="def-passage">
      {p.label !== null && (
        <div className="defcard__label" data-testid="def-label">
          <Passage text={p.label} fill={shown} blanks={p.blanks} />
        </div>
      )}
      <p className={`prompt${p.text.length > 200 ? ' prompt--long' : ''}`} data-testid="prompt">
        <Passage text={p.text} fill={shown} blanks={p.blanks} />
      </p>
      {turn.autoPicked && !showAnswers && (
        <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85em' }} data-testid="auto-picked">
          Key words auto-picked.{' '}
          <button className="btn btn--small" onClick={() => open('quickadd', { id: packId, view: 'cards' })}>
            Edit?
          </button>
        </p>
      )}
    </div>
  );
  switch (q.type) {
    case 'dmc': {
      const steps = [{ options: q.options, answer: q.answer }, ...(q.more ?? [])];
      const multi = steps.length > 1;
      const cur = steps[Math.min(picks.length, steps.length - 1)];
      mcStepRef.current = cur;
      const opts = cur.options.filter((o) => !turn.removed.includes(o));
      const choose = (o: string) => {
        const ok = normalize(o) === normalize(cur.answer);
        if (!multi) return finish(ok, o, { expected: q.answer });
        const np = [...picks, { ans: o, ok }];
        setPicks(np);
        if (np.length === steps.length) finish(np.every((x) => x.ok), np.map((x) => x.ans).join(' · '), { expected: steps.map((s) => s.answer).join(' · ') }, np.map((x) => x.ok));
      };
      const lastPick = picks[picks.length - 1]?.ans;
      return (
        <>
          {card}
          {multi && !fb && (
            <p className="muted" style={{ margin: '0 0 4px' }} data-testid="mc-step">
              Missing word {picks.length + 1} of {steps.length}: choose the word for [{p.blanks[picks.length]?.n ?? picks.length + 1}]
            </p>
          )}
          {!turn.revealOptions && !fb ? (
            <button className="btn" onClick={revealOptions} data-testid="show-options">
              Show options
            </button>
          ) : (
            <div className="opts" role="group" aria-label="Choices for the blank">
              {opts.map((o, i) => {
                const right = normalize(o) === normalize(cur.answer);
                const cls = fb ? (right ? ' is-right' : o === (multi ? lastPick : fb.answer) ? ' is-wrong' : '') : '';
                return (
                  <button key={o} className={`opt${cls}`} disabled={!!fb} onClick={() => choose(o)} data-testid="option">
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
    case 'dtf':
      return (
        <>
          {card}
          <p className="prompt" style={{ fontWeight: 700 }} data-testid="tf-shown">
            Is &ldquo;{q.candidate}&rdquo; the missing word for [1]?
          </p>
          <div className="row">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                className={`opt${fb ? (v === q.truth ? ' is-right' : fb.answer === String(v) ? ' is-wrong' : '') : ''}`}
                style={{ flex: 1 }}
                disabled={!!fb}
                onClick={() => finish(v === q.truth, String(v), { expected: p.blanks[0].answer })}
                data-testid={v ? 'tf-true' : 'tf-false'}
              >
                {v ? 'True' : 'False'}
              </button>
            ))}
          </div>
        </>
      );
    case 'dflip':
      return (
        <>
          <button className="flip" onClick={() => setFlipped((f) => !f)} data-testid="flip" aria-label={flipped ? 'Card back' : 'Card front. Tap to flip.'}>
            {card}
          </button>
          {!flipped && <p className="muted">Fill the blanks in your head, then tap the card to flip it.</p>}
          {flipped && !fb && (
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn btn--default" onClick={() => finish(true, 'got it', { expected: p.blanks.map((b) => b.answer).join(' · ') })} data-testid="flip-got">
                I got it
              </button>
              <button className="btn" onClick={() => finish(false, 'missed', { expected: p.blanks.map((b) => b.answer).join(' · ') })} data-testid="flip-missed">
                I missed it
              </button>
            </div>
          )}
        </>
      );
    case 'dtype':
      return (
        <>
          {card}
          {turn.hintText && (
            <p style={{ fontFamily: 'monospace', letterSpacing: 2 }} aria-label="Hint">
              {turn.hintText}
            </p>
          )}
          {!fb && oneBox && p.blanks.length > 1 && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                // Check: place what is in the box too, then grade (empty blanks count as missed)
                const { next } = place(entry);
                setEntry('');
                let vals = next;
                if (vals.every((v) => !v.trim())) {
                  // nothing fitted: what he typed is graded (and missed), so Check is never a dead button
                  const t = entry.trim() || stray[0];
                  if (!t) return;
                  vals = vals.map((v, i) => (i === 0 ? t : v));
                }
                onSubmit(vals);
              }}
            >
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input
                  ref={firstRef}
                  className="field field--read grow"
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && entry.trim()) {
                      // Enter places the word; it never submits until every blank is filled (or Check)
                      e.preventDefault();
                      e.stopPropagation();
                      const { next, done } = place(entry);
                      setEntry('');
                      if (done || misses.current >= 3) onSubmit(next);
                    }
                  }}
                  placeholder={`Type a missing word (${typed.filter((t) => (t ?? '').trim()).length} of ${p.blanks.length} found), any order`}
                  aria-label="Type any missing word"
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  data-testid="answer"
                />
              </div>
              {stray.length > 0 && (
                <p className="muted" style={{ margin: 0 }} data-testid="stray">
                  Not a missing word here: {stray.join(', ')}
                </p>
              )}
              <div className="row row--end">
                <button className="btn btn--default" type="submit">
                  Check
                </button>
              </div>
            </form>
          )}
          {!fb && !(oneBox && p.blanks.length > 1) && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                onSubmit();
              }}
            >
              {p.blanks.map((b, i) => (
                <div key={b.n} className="row" style={{ flexWrap: 'nowrap' }}>
                  <span className="blank-badge" aria-hidden>
                    {b.n}
                  </span>
                  <input
                    ref={i === 0 ? firstRef : undefined}
                    className="field field--read grow"
                    value={typed[i] ?? ''}
                    onChange={(e) => setTyped(typed.map((t, k) => (k === i ? e.target.value : t)))}
                    onKeyDown={(e) => {
                      // Enter moves to the next blank, and checks on the last one
                      if (e.key === 'Enter' && i < p.blanks.length - 1) {
                        e.preventDefault();
                        (e.currentTarget.closest('form')?.querySelectorAll('input')[i + 1] as HTMLInputElement | undefined)?.focus();
                      }
                    }}
                    placeholder={p.blanks.length > 1 ? `Blank ${b.n}` : 'Type the missing word…'}
                    aria-label={`Answer for blank ${b.n}`}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint={i < p.blanks.length - 1 ? 'next' : 'done'}
                    data-testid="answer"
                  />
                </div>
              ))}
              <div className="row row--end">
                <button className="btn btn--default" type="submit">
                  Check
                </button>
              </div>
            </form>
          )}
        </>
      );
  }
}

/** Passage text with "[n] ____" rendered as blank badges; `fill` puts the answers back in green. */
function Passage({ text, fill, blanks }: { text: string; fill?: Blank[]; blanks?: Blank[] }): ReactElement {
  const peek = useSettings().peekLetters;
  const parts = text.split(/(\[\d+\] ____|____)/);
  return (
    <>
      {parts.map((part, i) => {
        const m = part.match(/^\[(\d+)\] ____$/);
        if (m) {
          const n = Number(m[1]);
          const b = fill?.find((x) => x.n === n);
          return b ? (
            <mark key={i} className="hl">
              {b.answer}
            </mark>
          ) : blanks?.find((x) => x.n === n)?.mask ? (
            <span key={i} className="blank blank--mask" aria-label={`hidden word ${n}, not asked`}>
              <span className="blank-badge">{n}</span>
            </span>
          ) : (
            <span key={i} className="blank" aria-label={`blank ${n}`}>
              <span className="blank-badge">{n}</span>
              {peek && blanks?.find((x) => x.n === n) && <span className="blank-peek">{[...(blanks.find((x) => x.n === n)!.answer.trim())][0]}</span>}
            </span>
          );
        }
        if (part === '____')
          return (
            <span key={i} className="blank" aria-label="blank">
              {' '}
            </span>
          );
        return <span key={i}>{part}</span>;
      })}
    </>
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
  const q = turn.q as Question; // definition-style questions use DefQuestionView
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

function Feedback({ fb, q }: { fb: Fb; q: Question | DefQuestion }): ReactElement {
  const blanks = q.type === 'dtype' || q.type === 'dflip' || q.type === 'dmc' || q.type === 'dtf' ? q.passage.blanks : null;
  const given = fb.answer.split(' · ');
  const perBlank =
    blanks && fb.perBlank ? (
      <ul className="units" data-testid="blank-results">
        {blanks.map((b, i) => (
          <li key={b.n}>
            <span className={fb.perBlank![i] ? 'ok' : 'no'}>{fb.perBlank![i] ? '✓' : '✗'}</span>
            <span>
              [{b.n}] <strong>{b.answer}</strong>
              {!fb.perBlank![i] && given[i] ? <span className="muted"> (you wrote &ldquo;{given[i]}&rdquo;)</span> : null}
            </span>
          </li>
        ))}
      </ul>
    ) : null;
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
        {perBlank}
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
      {perBlank ?? (q.type !== 'match' && q.type !== 'dmatch' && (
        <p style={{ margin: '2px 0' }}>
          Correct: <strong>{fb.expected}</strong>
        </p>
      ))}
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
