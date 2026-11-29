import { useEffect, useState, type ReactElement } from 'react';
import { useWin } from '../../os/Window';
import * as repo from '../../db/repo';
import { useLive, useSettings } from '../shared/hooks';
import { localDate } from '../../core/dates';
import { masteryPct, pickPool, startRound, type AnswerStyle, type Round, type Scope } from '../../core/memorise';
import type { AnswerWith, Card, CardState, PackRecord } from '../../types';
import { Select } from '../shared/Bits';
import { RoundRunner, type RoundResult } from './Round';
import { RoundComplete, SpeedRun } from './Complete';
import { Icon } from '../../os/icons';

export interface LearnConfig {
  packId: string;
  scope: Scope;
  style: AnswerStyle;
  answerWith: AnswerWith;
  hideOptions: boolean;
  lightning: boolean;
  sounds: boolean;
  size: number;
}

type Phase = { kind: 'start' } | { kind: 'round'; round: Round; pool: Card[]; before: number } | { kind: 'complete'; result: RoundResult; before: number; after: number } | { kind: 'speed' };

export function Learn(): ReactElement {
  const win = useWin();
  const s = useSettings();
  const packs = useLive(async () => (await repo.allPacks()).filter((p) => p.data.cards.length > 0), []);
  const [cfg, setCfg] = useState<LearnConfig | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'start' });
  const [pack, setPack] = useState<PackRecord | null>(null);

  useEffect(() => {
    if (!packs || cfg) return;
    const pid = (win.props.packId as string) || packs[0]?.id || '';
    const lessonId = win.props.lessonId as string | undefined;
    const sc = (win.props.scope as string) || (lessonId ? 'lesson' : 'pack');
    const scope: Scope = sc === 'lesson' && lessonId ? { kind: 'lesson', lessonId } : sc === 'due' ? { kind: 'due' } : sc === 'missed' ? { kind: 'missed' } : { kind: 'pack' };
    setCfg({ packId: pid, scope, style: s.answerStyle, answerWith: s.answerWith, hideOptions: s.hideOptions, lightning: s.lightning, sounds: s.sound, size: s.roundSize });
  }, [packs]);

  useEffect(() => {
    const p = packs?.find((x) => x.id === cfg?.packId) ?? null;
    setPack(p);
    if (p) win.setTitle(`Learn - ${p.title}`);
  }, [packs, cfg?.packId]);

  const begin = async (c: LearnConfig): Promise<boolean> => {
    const p = packs?.find((x) => x.id === c.packId);
    if (!p) return false;
    const today = localDate();
    const states = await repo.statesFor(p.id);
    const all = await repo.allStates();
    const introducedToday = all.filter((x) => x.introduced === today).length;
    const exam = p.examDate && p.examDate >= today ? p.examDate : undefined;
    const pool = pickPool(p.data.cards, states, c.scope, today, { examDate: exam, newCap: Math.max(0, s.newPerDay - introducedToday), size: c.size });
    if (!pool.length) return false;
    const st: Record<string, CardState | undefined> = {};
    pool.forEach((x) => (st[x.id] = states.get(x.id)));
    const termOnly = new Set(pool.filter((x) => x.kind === 'Q').map((x) => x.id));
    const round = startRound(
      pool.map((x) => x.id),
      st,
      { style: c.style, answerWith: c.answerWith, lightning: c.lightning, termOnly },
    );
    setPhase({ kind: 'round', round, pool, before: masteryPct(p.data.cards, states) });
    return true;
  };

  useEffect(() => {
    if (cfg && packs && win.props.autostart && phase.kind === 'start') {
      void begin(cfg);
      win.setProps({ autostart: false });
    }
  }, [cfg, packs]);

  if (!packs || !cfg) return <div className="winbody winbody--pad">Loading…</div>;
  if (!packs.length)
    return (
      <div className="winbody winbody--pad">
        <p className="row">
          <Icon name="info" size={32} /> Import a reviewer or flashcards first (Study menu → Import files…).
        </p>
      </div>
    );

  if (phase.kind === 'round' && pack)
    return (
      <RoundRunner
        key={phase.round.startedAt}
        pack={pack}
        pool={phase.pool}
        initial={phase.round}
        cfg={cfg}
        onDone={async (result) => {
          const states = await repo.statesFor(pack.id);
          const fresh = await repo.getPack(pack.id);
          setPhase({ kind: 'complete', result, before: phase.before, after: masteryPct(fresh?.data.cards ?? pack.data.cards, states) });
        }}
        onQuit={() => setPhase({ kind: 'start' })}
      />
    );
  if (phase.kind === 'complete' && pack)
    return (
      <RoundComplete
        pack={pack}
        result={phase.result}
        before={phase.before}
        after={phase.after}
        onAnother={async () => {
          if (await begin(cfg)) return;
          // nothing left in this lesson today: continue with the whole pack
          const whole = { ...cfg, scope: { kind: 'pack' as const } };
          if (cfg.scope.kind !== 'pack' && (await begin(whole))) return setCfg(whole);
          setPhase({ kind: 'start' });
        }}
        onSpeed={() => setPhase({ kind: 'speed' })}
      />
    );
  if (phase.kind === 'speed' && pack) return <SpeedRun pack={pack} onDone={() => setPhase({ kind: 'start' })} />;

  return <StartDialog packs={packs} cfg={cfg} setCfg={setCfg} begin={begin} />;
}

function StartDialog({ packs, cfg, setCfg, begin }: { packs: PackRecord[]; cfg: LearnConfig; setCfg: (c: LearnConfig) => void; begin: (c: LearnConfig) => Promise<boolean> }): ReactElement {
  const [msg, setMsg] = useState<string | null>(null);
  const pack = packs.find((p) => p.id === cfg.packId) ?? packs[0];
  const up = (p: Partial<LearnConfig>) => {
    setMsg(null);
    setCfg({ ...cfg, ...p });
  };
  const scopeKind = cfg.scope.kind;
  const lessonId = cfg.scope.kind === 'lesson' ? cfg.scope.lessonId : pack.data.lessons[0]?.id ?? '';
  return (
    <div className="winbody winbody--pad">
      <div className="formgrid">
        <label>Pack:</label>
        <Select value={pack.id} onChange={(v) => up({ packId: v, scope: { kind: 'pack' } })} label="Pack" testId="learn-pack">
          {packs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </Select>
      </div>
      <fieldset className="group">
        <legend>Scope</legend>
        <div className="stack">
          <label className="check">
            <input type="radio" name="scope" checked={scopeKind === 'pack'} onChange={() => up({ scope: { kind: 'pack' } })} /> Whole pack
          </label>
          <span className="row">
            <label className="check">
              <input type="radio" name="scope" checked={scopeKind === 'lesson'} onChange={() => up({ scope: { kind: 'lesson', lessonId } })} /> One lesson:
            </label>
            <Select value={lessonId} onChange={(v) => up({ scope: { kind: 'lesson', lessonId: v } })} label="Lesson" testId="learn-lesson" style={{ maxWidth: 260 }}>
              {pack.data.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </Select>
          </span>
          <label className="check">
            <input type="radio" name="scope" checked={scopeKind === 'due'} onChange={() => up({ scope: { kind: 'due' } })} /> Due today
          </label>
          <label className="check">
            <input type="radio" name="scope" checked={scopeKind === 'missed'} onChange={() => up({ scope: { kind: 'missed' } })} /> Missed recently
          </label>
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Answer style</legend>
        <div className="stack">
          {(
            [
              ['mixed', 'Mixed (recommended)'],
              ['mc', 'Multiple choice only'],
              ['type', 'Type the answer'],
              ['flash', 'Flashcards only (no hearts, XP or coins)'],
            ] as [AnswerStyle, string][]
          ).map(([v, l]) => (
            <label key={v} className="check">
              <input type="radio" name="style" checked={cfg.style === v} onChange={() => up({ style: v })} data-testid={`style-${v}`} /> {l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="formgrid" style={{ marginTop: 6 }}>
        <label>Answer with:</label>
        <Select value={cfg.answerWith} onChange={(v) => up({ answerWith: v as AnswerWith })} label="Answer with">
          <option value="term">Term</option>
          <option value="definition">Definition</option>
          <option value="both">Both</option>
        </Select>
        <label>Round size:</label>
        <Select value={String(cfg.size)} onChange={(v) => up({ size: Number(v) })} label="Round size">
          {[5, 10, 15, 20].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
      </div>
      <div className="stack" style={{ marginTop: 6 }}>
        <label className="check">
          <input type="checkbox" checked={cfg.hideOptions} onChange={(e) => up({ hideOptions: e.target.checked })} /> Hide options initially
        </label>
        <label className="check">
          <input type="checkbox" checked={cfg.lightning} onChange={(e) => up({ lightning: e.target.checked })} /> Lightning rounds
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={cfg.sounds}
            onChange={(e) => {
              up({ sounds: e.target.checked });
              repo.setSetting('sound', e.target.checked);
            }}
          />{' '}
          Sounds
        </label>
      </div>
      {msg && (
        <p className="row" role="status">
          <Icon name="info" /> {msg}
        </p>
      )}
      <div className="row row--end" style={{ marginTop: 10 }}>
        <button
          className="btn btn--default"
          data-testid="learn-start"
          onClick={async () => {
            const ok = await begin(cfg);
            if (!ok) setMsg(scopeKind === 'due' ? 'Nothing is due right now ✓. Pick "Whole pack" to learn new cards.' : scopeKind === 'missed' ? 'No recently missed cards ✓.' : "Nothing to learn here today ✓ (today's new-card limit may be reached).");
          }}
        >
          Start
        </button>
      </div>
    </div>
  );
}
