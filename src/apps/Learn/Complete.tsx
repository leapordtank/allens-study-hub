import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';
import { useLive, useSettings, reducedMotion } from '../shared/hooks';
import { addXp, levelInfo } from '../../core/gamify';
import type { PackRecord } from '../../types';
import { forgottenCards } from '../../core/memorise';
import { stripMarkup } from '../../core/markup';
import { buildMc, buildTf, type McQ, type TfQ } from '../../core/questions';
import { normalize } from '../../core/normalize';
import { localDate } from '../../core/dates';
import { newState } from '../../core/scheduler';
import { countQuestion } from '../../core/rewards';
import { chime } from '../../os/sound';
import { open } from '../../os/wm';
import { useWin } from '../../os/Window';
import type { RoundResult } from './Round';

function CountUp({ to }: { to: number }): ReactElement {
  const [v, setV] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (reducedMotion()) return setV(to);
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      setV(Math.round(to * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{v}</>;
}

const QNAME: Record<string, string> = { mc: 'Multiple choice', type: 'Typing', tf: 'True / false', match: 'Match', order: 'Ordering', flip: 'Flashcards', fill: 'Fill the blank' };

export function RoundComplete({
  pack,
  result,
  before,
  after,
  onAnother,
  onSpeed,
  nextPreview,
}: {
  pack: PackRecord;
  result: RoundResult;
  before: number;
  after: number;
  onAnother: () => void;
  onSpeed: () => void;
  nextPreview?: () => Promise<number>;
}): ReactElement {
  const rewards = useLive(() => repo.getRewards(), []);
  const [next, setNext] = useState<number | null>(null);
  useEffect(() => {
    nextPreview?.().then(setNext);
  }, []);
  const simple = useSettings().simple;
  const lv = rewards && !simple ? levelInfo(rewards.xpTotal) : null;
  const win = useWin();
  const [more, setMore] = useState(false);
  const cards = new Map(pack.data.cards.map((c) => [c.id, c]));
  const all = Object.values(result.round.cards);
  const answered = all.reduce((a, c) => a + c.tries, 0);
  const right = all.reduce((a, c) => a + c.tries - c.misses, 0);
  const acc = answered ? Math.round((right / answered) * 100) : 0;
  const forgotten = forgottenCards(result.round);
  const overrides = useLive(async () => {
    const logs = await repo.logsSince(Date.now() - 7 * 86400000);
    const graded = logs.filter((l) => l.app === 'learn' && (l.qtype === 'type' || l.qtype === 'fill') && !l.override).length;
    const over = logs.filter((l) => l.override && l.correct).length;
    return graded >= 5 && over / graded > 0.3;
  }, []);
  const growth = after - before;
  return (
    <div className="winbody" style={{ padding: 4 }}>
      <div className="titlebar" style={{ height: 'auto', padding: '10px 12px', fontSize: 20 }} role="heading" aria-level={2}>
        Round complete!
      </div>
      <div className="page" style={{ padding: 12, marginTop: 4, flex: 1, overflow: 'auto' }}>
        <div className="row" style={{ gap: 24 }}>
          <div>
            <div className="bigstat" data-testid="round-xp">
              +<CountUp to={result.xp} /> XP
            </div>
            <div className="muted">XP earned{result.coins ? <> · +{result.coins} <Icon name="shop" /></> : null}</div>
          </div>
          <div>
            <div className="bigstat" data-testid="round-mastery">
              {after}% {growth >= 0 ? '▲' : '▼'} {growth >= 0 ? '+' : ''}
              {growth}%
            </div>
            <div className="muted">Pack mastery</div>
          </div>
          <div>
            <div className="bigstat">{acc}%</div>
            <div className="muted">Accuracy</div>
          </div>
        </div>
        {lv && (
          <div style={{ marginTop: 12, fontFamily: 'var(--chrome-font)' }} data-testid="level-bar">
            <div className="row">
              <strong>Level {lv.level}</strong>
              <span className="muted">
                {lv.into} / {lv.need} XP to level {lv.level + 1}
              </span>
            </div>
            <div className="progress" role="progressbar" aria-label="Level progress" aria-valuenow={lv.pct} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: lv.pct + '%' }} />
            </div>
          </div>
        )}
        {result.capped.length > 0 && (
          <p>
            <strong>Type it once to master:</strong> {result.capped.length} card{result.capped.length === 1 ? '' : 's'} answered only by multiple choice will stay at
            &quot;Learning&quot; until you type them once.
          </p>
        )}
        {forgotten.length > 0 && (
          <>
            <h3 style={{ margin: '12px 0 4px' }}>Forgotten this round</h3>
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {forgotten.map((f) => {
                const c = cards.get(f.cardId);
                return c ? (
                  <li key={f.cardId}>
                    <button className="btn btn--flat" style={{ padding: 0, minHeight: 0, textAlign: 'left', whiteSpace: 'normal' }} onClick={() => open('quickadd', { id: pack.id, view: 'cards', cardId: c.id })}>
                      <strong>{stripMarkup(c.term)}</strong> — {stripMarkup(c.prompt).slice(0, 90)}
                    </button>
                  </li>
                ) : null;
              })}
            </ul>
          </>
        )}
        {more && (
          <div style={{ marginTop: 12 }} data-testid="see-more">
            <table className="details" style={{ fontFamily: 'var(--chrome-font)', fontSize: 'var(--chrome-size)' }}>
              <thead>
                <tr>
                  <th>Card</th>
                  <th>Tries</th>
                  <th>Misses</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {all.map((c) => (
                  <tr key={c.cardId}>
                    <td>{stripMarkup(cards.get(c.cardId)?.term ?? '')}</td>
                    <td>{c.tries}</td>
                    <td>{c.misses}</td>
                    <td>{Math.round((result.times[c.cardId] ?? 0) / 1000)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Missed most by question type:{' '}
              {Object.keys(result.typeMisses).length
                ? Object.entries(result.typeMisses)
                    .sort((a, b) => b[1] - a[1])
                    .map(([k, v]) => `${QNAME[k] ?? k} (${v})`)
                    .join(', ')
                : 'none'}
            </p>
            {overrides && <p>You&apos;re overriding a lot. Check the idea units honestly; that&apos;s what makes recall stick.</p>}
          </div>
        )}
      </div>
      <div className="row row--end" style={{ paddingTop: 6 }}>
        {next !== null && next > 0 && (
          <span className="muted grow" data-testid="next-preview">
            {next} card{next === 1 ? '' : 's'} ready · ~{Math.max(1, Math.round((next * 25) / 60))} min
          </span>
        )}
        <button className="btn btn--default btn--continue" onClick={onAnother} data-testid="another-round" autoFocus>
          Keep going
        </button>
        <button className="btn" onClick={onSpeed}>
          Speed run
        </button>
        <button className="btn" onClick={() => setMore((m) => !m)} aria-pressed={more}>
          See more
        </button>
        <button className="btn" onClick={win.close}>
          Close
        </button>
      </div>
    </div>
  );
}

/** Speed run: 2 minutes of multiple choice and true/false. +5 XP each. Misses get a Forgotten tag. */
export function SpeedRun({ pack, onDone }: { pack: PackRecord; onDone: () => void }): ReactElement {
  const [left, setLeft] = useState(120);
  const [score, setScore] = useState(0);
  const [qn, setQn] = useState(0);
  const [over, setOver] = useState(false);
  const [best, setBest] = useState(0);
  const missed = useRef(new Set<string>());
  const end = useRef(Date.now() + 120000);
  const q = useMemo((): { cardId: string; q: McQ | TfQ } | null => {
    const c = pack.data.cards[Math.floor(Math.random() * pack.data.cards.length)];
    if (!c) return null;
    const mc = Math.random() < 0.6 ? buildMc(c, pack.data.cards, 'term') : null;
    return { cardId: c.id, q: mc ?? buildTf(c, pack.data.cards) };
  }, [qn, pack]);
  useEffect(() => {
    repo.getRewards().then((r) => setBest(r.speedRunBest[pack.id] ?? 0));
    const t = window.setInterval(() => {
      const s = Math.max(0, Math.round((end.current - Date.now()) / 1000));
      setLeft(s);
      if (!s) {
        window.clearInterval(t);
        setOver(true);
      }
    }, 250);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!over) return;
    void (async () => {
      let r = await repo.getRewards();
      const prev = r.speedRunBest[pack.id] ?? 0;
      r = addXp({ ...r, speedRunBest: { ...r.speedRunBest, [pack.id]: Math.max(prev, score) } }, score * 5, localDate());
      r = countQuestion(r, localDate(), qn);
      await repo.putRewards(r);
      setBest(Math.max(prev, score));
      if (missed.current.size) {
        const today = localDate();
        const st = await repo.statesFor(pack.id);
        await repo.putStates([...missed.current].map((id) => ({ ...(st.get(id) ?? newState(pack.id, id, today)), forgottenAt: today })));
      }
      await repo.addLogs([{ packId: pack.id, ts: Date.now(), app: 'speedrun', correct: true, answer: String(score) }]);
    })();
  }, [over]);
  const pick = (correct: boolean) => {
    if (over || !q) return;
    chime(correct ? 'right' : 'wrong');
    if (correct) setScore((s) => s + 1);
    else missed.current.add(q.cardId);
    setQn((n) => n + 1);
  };
  return (
    <div className="winbody" style={{ padding: 4 }}>
      <div className="status-strip">
        <strong>Speed run</strong>
        <span>⏱ {left}s</span>
        <span>Score: {score}</span>
        <span className="muted">Best: {best}</span>
      </div>
      <div className="page qcard" style={{ flex: 1, overflow: 'auto' }}>
        {over ? (
          <>
            <p className="bigstat">{score} right</p>
            <p>+{score * 5} XP. {score > best ? 'New best!' : `Your best is ${best}.`} Speed runs don’t change your schedule; misses get a Forgotten tag for next round.</p>
          </>
        ) : q?.q.type === 'mc' ? (
          <>
            <p className="prompt">{q.q.prompt}</p>
            <div className="opts">
              {q.q.options.map((o, i) => (
                <button key={o} className="opt" onClick={() => pick(normalize(o) === normalize((q.q as McQ).answer))}>
                  <span className="opt__key">{i + 1}</span>
                  {o}
                </button>
              ))}
            </div>
          </>
        ) : q ? (
          <>
            <p className="prompt">{q.q.prompt}</p>
            <p className="prompt" style={{ fontWeight: 700 }}>
              → {(q.q as TfQ).shown}
            </p>
            <div className="row">
              <button className="opt" style={{ flex: 1 }} onClick={() => pick((q.q as TfQ).truth)}>
                True
              </button>
              <button className="opt" style={{ flex: 1 }} onClick={() => pick(!(q.q as TfQ).truth)}>
                False
              </button>
            </div>
          </>
        ) : null}
      </div>
      <div className="row row--end" style={{ paddingTop: 6 }}>
        <button className="btn btn--default" onClick={onDone}>
          {over ? 'Done' : 'Stop'}
        </button>
      </div>
    </div>
  );
}
