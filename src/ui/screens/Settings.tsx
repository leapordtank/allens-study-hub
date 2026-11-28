import { useEffect, useState, type ReactElement } from 'react';
import { go, href } from '../../router';
import * as repo from '../../db/repo';
import { backupFileName, buildBackup, shareOrDownload } from '../../db/backup';
import { useLive, useSettings } from '../hooks';
import type { Settings, ThemeName } from '../../types';
import { PageHead } from '../components/Bits';
import { FloppyIcon, FolderIcon } from '../components/Icons';
import { Window, toast } from '../components/Toast';

const THEMES: { id: ThemeName; name: string; note: string }[] = [
  { id: 'toon', name: 'Toon', note: 'Vintage cartoon, light' },
  { id: 'toon-night', name: 'Toon Night', note: 'Vintage cartoon, dark' },
  { id: 'arcana', name: 'Arcana', note: 'Bold game menu, dark' },
  { id: 'plain', name: 'Plain', note: 'Calm and minimal' },
];

const WHY: { t: string; d: string; s: string }[] = [
  { t: 'Recall beats rereading', d: 'Every mode makes you pull the answer out of memory before you see it.', s: 'Roediger & Karpicke 2006; Dunlosky et al. 2013; Rowland 2014' },
  { t: 'Relearn on spaced days', d: 'New cards need 2 correct typed recalls, then 1 on each later day, with growing gaps.', s: 'Rawson & Dunlosky 2011, 2013; Dunlosky et al. 2023' },
  { t: "Don't drop cards too early", d: 'Multiple choice never counts. Misses come back later in the same round.', s: 'Kornell & Bjork 2008' },
  { t: 'Gaps grow toward the exam', d: 'Reviews spread out over time and squeeze in before an exam date.', s: 'Cepeda et al. 2008' },
  { t: 'See the right answer at once', d: 'After a miss you see the correct answer and what was different.', s: 'Butler et al. 2007; Pashler et al. 2005' },
  { t: 'Mix question types', d: 'Multiple choice, then typing, plus blurting and cover-and-recite.', s: 'Adesope et al. 2017' },
  { t: 'One lesson at a time', d: 'Mixing lessons helps for problem types, not for definitions, so Learn stays per lesson.', s: 'Brunmair & Richter 2019' },
  { t: 'Blurt first', d: 'Writing everything you remember is strong practice, and shows your gaps.', s: 'Roediger & Karpicke 2006' },
  { t: 'Read, recite, review', d: 'Covering the answers in your real reviewer beats reading it again.', s: 'McDaniel, Howard & Einstein 2009' },
  { t: 'Check by idea units', d: 'Long answers are split into small pieces so you can grade yourself honestly.', s: 'Rawson & Dunlosky 2007; Dunlosky et al. 2011' },
  { t: 'No pictures on cards', d: 'Pictures on flashcards hurt word learning; they stay in the reviewer.', s: 'van den Broek et al. 2021' },
  { t: 'Use the given questions', d: "Provided questions work better than writing your own, so you don't have to.", s: 'Myers et al. 2023' },
  { t: 'Fixed short breaks', d: 'The optional 25/5 timer beats choosing your own breaks.', s: 'Biwer et al. 2023' },
  { t: 'Sleep on it', d: 'Sleep locks memories in. No all-nighters before exams.', s: 'Mazza et al. 2016; Diekelmann & Born 2010' },
  { t: 'Few choices', d: 'A small settings screen with good defaults.', s: 'Patall et al. 2008' },
  { t: 'Clean reviewer layout', d: 'Bold terms, a key-terms line and figures next to their text.', s: 'Mayer; Schneider et al. 2018; Rawson et al. 2015' },
  { t: 'Fun frame, clean content', d: 'The theme decorates buttons and headers, never the text you study.', s: 'Rey 2012; Plass et al. 2014; Brom et al. 2018; Huff et al. 2022' },
];

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }): ReactElement {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function OverrideLine(): ReactElement | null {
  const stats = useLive(async () => {
    const logs = await repo.logsSince(Date.now() - 7 * 86400000);
    const typed = logs.filter((l) => l.mode === 'typed' && !l.override).length;
    const over = logs.filter((l) => l.mode === 'typed' && l.override && l.correct).length;
    return { typed, over, total: logs.filter((l) => l.mode === 'typed' || l.mode === 'mc').length };
  }, []);
  if (!stats) return null;
  return (
    <>
      <p style={{ marginTop: 0 }}>
        Last 7 days: {stats.total} answer{stats.total === 1 ? '' : 's'}
        {stats.over ? `, ${stats.over} changed with "I was right"` : ''}.
      </p>
      {stats.typed >= 5 && stats.over / stats.typed > 0.3 && (
        <p className="banner" style={{ margin: 0 }}>
          You&apos;re overriding a lot. Check the idea units honestly; that&apos;s what makes recall stick.
        </p>
      )}
    </>
  );
}

export function SettingsScreen(): ReactElement {
  const s = useSettings();
  const [storage, setStorage] = useState<{ persistent: boolean; usedMb: number } | null>(null);
  useEffect(() => {
    repo.storageStatus().then(setStorage);
  }, []);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => repo.setSetting(k, v);
  const backup = async (progressOnly: boolean) => {
    const b = await buildBackup(progressOnly);
    const r = await shareOrDownload(backupFileName(progressOnly), JSON.stringify(b));
    await repo.setSetting('lastBackup', Date.now());
    toast(r === 'shared' ? 'Backup shared.' : 'Backup file saved to your downloads.');
  };
  return (
    <>
      <PageHead title="Settings" />

      <Window title="Look">
        <div className="themetiles" role="group" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t.id} className="themetile" aria-pressed={s.theme === t.id} onClick={() => set('theme', t.id)}>
              <span className="themetile__inner" data-theme={t.id}>
                <span className="themetile__name">{t.name}</span>
                <span className="btn btn--primary">Start</span>
                <span className="themetile__read">{t.note}</span>
              </span>
            </button>
          ))}
        </div>
        <label className="check" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={s.theme === 'system'} onChange={(e) => set('theme', e.target.checked ? 'system' : 'toon')} /> Match my
          phone: Toon by day, Toon Night in dark mode
        </label>
        <label className="check">
          <input type="checkbox" checked={s.decorations} onChange={(e) => set('decorations', e.target.checked)} /> Decorations (paper grain, wobbly
          ink, celebrations)
        </label>
      </Window>

      <Window title="Studying">
        <div className="field">
          <span className="label">Answer with</span>
          <Seg
            label="Answer with"
            value={s.answerWith}
            onChange={(v) => set('answerWith', v)}
            options={[
              ['term', 'Term'],
              ['definition', 'Definition'],
              ['both', 'Both'],
            ]}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={s.mcFirst} onChange={(e) => set('mcFirst', e.target.checked)} /> Multiple choice first for new cards
        </label>
        <label className="check">
          <input type="checkbox" checked={s.typeItOnce} onChange={(e) => set('typeItOnce', e.target.checked)} /> After a miss, type the correct
          answer once
        </label>
        <div className="row">
          <label className="field grow">
            <span className="label">New cards per day</span>
            <select className="select" value={s.newPerDay} onChange={(e) => set('newPerDay', Number(e.target.value))}>
              {[10, 15, 20, 25, 30, 40, 50, 75, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span className="label">After a right answer</span>
            <select className="select" value={s.autoAdvanceMs} onChange={(e) => set('autoAdvanceMs', Number(e.target.value))}>
              {[
                [400, 'Next card fast'],
                [700, 'Next card (0.7 s)'],
                [1200, 'Next card (1.2 s)'],
                [2000, 'Next card slowly'],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <label className="field grow">
            <span className="label">Focus timer</span>
            <select className="select" value={s.focusMin} onChange={(e) => set('focusMin', Number(e.target.value))}>
              {[15, 20, 25, 30, 45, 50].map((n) => (
                <option key={n} value={n}>
                  {n} min focus
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span className="label">Break</span>
            <select className="select" value={s.breakMin} onChange={(e) => set('breakMin', Number(e.target.value))}>
              {[3, 5, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} min break
                </option>
              ))}
            </select>
          </label>
        </div>
      </Window>

      <Window title="Backup & sync">
        <p style={{ marginTop: 0 }}>
          Everything stays on this device. To use Study Hub on your phone and laptop: export progress on one, send the file to yourself, import it on the
          other.
        </p>
        <div className="row">
          <button className="btn btn--primary" onClick={() => backup(false)} data-testid="export-all">
            <FloppyIcon /> Export everything
          </button>
          <button className="btn" onClick={() => backup(true)}>
            Export progress only
          </button>
          <button className="btn" onClick={() => go(href('import'))}>
            <FolderIcon /> Import backup
          </button>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Last backup: {s.lastBackup ? new Date(s.lastBackup).toLocaleDateString() : 'never'}.
        </p>
      </Window>

      <Window title="Stats & storage">
        <OverrideLine />
        <p className="muted" style={{ marginBottom: 0 }}>
          Storage: {storage ? `${storage.usedMb} MB used · ${storage.persistent ? 'kept safe (persistent)' : 'not yet persistent; add the app to your home screen'}` : '…'}
        </p>
      </Window>

      <Window title="About">
        <p style={{ marginTop: 0 }}>
          <strong>Allen&apos;s Study Hub</strong>, my self-specified study launcher. Works offline. No accounts, no AI, no tracking.
        </p>
        <details className="about">
          <summary>Why it works</summary>
          <dl>
            {WHY.map((w) => (
              <div key={w.t}>
                <dt>{w.t}</dt>
                <dd>
                  {w.d} <span className="src muted">({w.s})</span>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </Window>
    </>
  );
}
