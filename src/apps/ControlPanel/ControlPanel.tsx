import { useEffect, useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { backupFileName, buildBackup, fmtSize, shareOrDownload } from '../../db/backup';
import { useSettings } from '../shared/hooks';
import type { Settings } from '../../types';
import { Select } from '../shared/Bits';
import { open } from '../../os/wm';
import { toast } from '../../os/Dialog';
import { checkForUpdate } from '../../os/updates';

export const WHY: { t: string; d: string; s: string }[] = [
  { t: 'Recall beats rereading', d: 'Every mode makes you produce the answer before you see it.', s: 'Roediger & Karpicke 2006; Dunlosky et al. 2013; Rowland 2014' },
  { t: 'Relearn on spaced days', d: 'New cards need 2 right answers (one typed), then 1 on each later day, with growing gaps.', s: 'Rawson & Dunlosky 2011, 2013; Dunlosky et al. 2023' },
  { t: "Don't drop cards too early", d: 'Multiple choice never finishes a card by itself. Misses come back later in the round.', s: 'Kornell & Bjork 2008' },
  { t: 'Gaps grow toward the exam', d: 'Reviews spread out over time and squeeze in before an exam date.', s: 'Cepeda et al. 2008' },
  { t: 'See the right answer at once', d: 'After a miss you see the correct answer and what was different.', s: 'Butler et al. 2007; Pashler et al. 2005' },
  { t: 'Mix question types', d: 'Multiple choice, typing, true/false, match, ordering, flashcards, blurting and covering.', s: 'Adesope et al. 2017' },
  { t: 'One lesson at a time', d: 'Mixing lessons helps for problem types, not definitions, so Learn starts per lesson.', s: 'Brunmair & Richter 2019' },
  { t: 'Blurt first', d: 'Writing everything you remember is strong practice and shows your gaps.', s: 'Roediger & Karpicke 2006' },
  { t: 'Read, recite, review', d: 'Covering the answers in your real reviewer beats reading it again.', s: 'McDaniel, Howard & Einstein 2009' },
  { t: 'Check by idea units', d: 'Long answers are split into small pieces so you grade yourself honestly.', s: 'Rawson & Dunlosky 2007; Dunlosky et al. 2011' },
  { t: 'No pictures on cards', d: 'Pictures on flashcards hurt word learning; they stay in the reviewer.', s: 'van den Broek et al. 2021' },
  { t: 'Use the given questions', d: "Provided questions work better than writing your own, so you don't have to.", s: 'Myers et al. 2023' },
  { t: 'Planned breaks', d: 'Fixed breaks (like 24/6) reduce tiredness for many students; Flowtime is there when you work better without a fixed clock.', s: 'Biwer et al. 2023; Smits et al. 2025; Göksu et al. 2026; Mabalda et al. 2026' },
  { t: 'Sleep on it', d: 'Sleep locks memories in. No all-nighters before exams.', s: 'Mazza et al. 2016; Diekelmann & Born 2010' },
  { t: 'Few choices', d: 'A small Control Panel with good defaults.', s: 'Patall et al. 2008' },
  { t: 'Clean reviewer layout', d: 'Bold terms, a key-terms line and figures next to their text.', s: 'Mayer; Schneider et al. 2018; Rawson et al. 2015' },
  { t: 'Plain pages for study text', d: 'Decoration stays in the window frame, never in the text you study.', s: 'Rey 2012; Plass et al. 2014; Brom et al. 2018; Huff et al. 2022' },
  { t: 'Clear 3D buttons', d: 'Raised buttons are easier to spot than flat ones.', s: 'Burmistrov et al. 2015; Urbano et al. 2020; Shen et al. 2024' },
  { t: 'Games that never block practice', d: 'Hearts and XP give feedback, but running out of hearts never stops you studying.', s: 'Gizmo help center (mechanics); R1/R2' },
];

function BackupGroup(): ReactElement {
  const s = useSettings();
  const [size, setSize] = useState<{ full: number; progress: number } | null>(null);
  useEffect(() => {
    (async () => {
      const full = JSON.stringify(await buildBackup(false)).length;
      const progress = JSON.stringify(await buildBackup(true)).length;
      setSize({ full, progress });
    })();
  }, []);
  const backup = async (progressOnly: boolean) => {
    const b = await buildBackup(progressOnly);
    const r = await shareOrDownload(backupFileName(progressOnly), JSON.stringify(b));
    await repo.setSetting('lastBackup', Date.now());
    toast(r === 'shared' ? 'Backup shared.' : 'Backup file saved to your downloads.');
  };
  return (
    <>
      <p style={{ marginTop: 0 }}>Everything stays on this device. To use Study Hub on your phone and laptop, export progress on one, send the file to yourself, and import it on the other.</p>
      <div className="row">
        <button className="btn" onClick={() => backup(false)} data-testid="export-all">
          Export everything{size ? ` (${fmtSize(size.full)})` : ''}
        </button>
        <button className="btn" onClick={() => backup(true)} data-testid="export-progress">
          Export progress only{size ? ` (${fmtSize(size.progress)})` : ''}
        </button>
        <button className="btn" onClick={() => open('import')}>
          Import…
        </button>
      </div>
      <p className="muted" style={{ marginBottom: 0 }}>
        Last backup: {s.lastBackup ? new Date(s.lastBackup).toLocaleString() : 'never'}
      </p>
    </>
  );
}

export function BackupSync(): ReactElement {
  return (
    <div className="winbody winbody--pad">
      <BackupGroup />
      <fieldset className="group">
        <legend>Studying on both phone and laptop</legend>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>Import the same pack on both devices.</li>
          <li>At the end of a study session, on the device you used: Export progress only.</li>
          <li>Send the file to yourself (Messenger, AirDrop, Drive…).</li>
          <li>On the other device: Import, choose the file, Merge. The newer progress always wins.</li>
        </ol>
      </fieldset>
    </div>
  );
}

export function ControlPanel(): ReactElement {
  const s = useSettings();
  const [storage, setStorage] = useState<{ persistent: boolean; usedMb: number } | null>(null);
  useEffect(() => {
    repo.storageStatus().then(setStorage);
  }, []);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => repo.setSetting(k, v);
  return (
    <div className="winbody winbody--pad">
      <fieldset className="group">
        <legend>Keep it simple</legend>
        <label className="check">
          <input type="checkbox" checked={s.simple} onChange={(e) => set('simple', e.target.checked)} data-testid="cp-simple" /> Keep it simple (hides coins, shop, hearts, quests, ghost race, trophies and levels)
        </label>
        <p className="muted" style={{ margin: '4px 0 0' }}>Turn it off to bring them all back. Your progress is kept either way.</p>
      </fieldset>
      <fieldset className="group">
        <legend>Display</legend>
        <div className="formgrid">
          <label>Mode:</label>
          <Select value={s.theme} onChange={(v) => set('theme', v as Settings['theme'])} label="Mode" testId="cp-mode">
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </Select>
          <label>Desktop icons:</label>
          <Select value={s.iconSize} onChange={(v) => set('iconSize', v as Settings['iconSize'])} label="Desktop icon size">
            <option value="large">Large</option>
            <option value="small">Small</option>
          </Select>
          <label>Reading text size:</label>
          <Select value={String(s.readingSize)} onChange={(v) => set('readingSize', Number(v))} label="Reading text size">
            {[16, 17, 18, 19, 20].map((n) => (
              <option key={n} value={n}>
                {n} px
              </option>
            ))}
          </Select>
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Learn</legend>
        <div className="formgrid">
          <label>Answer style:</label>
          <Select value={s.answerStyle} onChange={(v) => set('answerStyle', v as Settings['answerStyle'])} label="Default answer style">
            <option value="mixed">Mixed (recommended)</option>
            <option value="mc">Multiple choice only</option>
            <option value="type">Type the answer</option>
            <option value="flash">Flashcards only</option>
          </Select>
          <label>Answer with:</label>
          <Select value={s.answerWith} onChange={(v) => set('answerWith', v as Settings['answerWith'])} label="Answer with">
            <option value="term">Term</option>
            <option value="definition">Definition</option>
            <option value="both">Both</option>
          </Select>
          <label>Round size:</label>
          <Select value={String(s.roundSize)} onChange={(v) => set('roundSize', Number(v))} label="Round size">
            {[5, 10, 15, 20].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
          <label>New cards per day:</label>
          <Select value={String(s.newPerDay >= 9999 ? 9999 : s.newPerDay)} onChange={(v) => set('newPerDay', Number(v))} label="New cards per day">
            {[10, 25, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
            {![10, 25, 50, 9999].includes(s.newPerDay) && <option value={s.newPerDay}>{s.newPerDay}</option>}
            <option value="9999">Unlimited</option>
          </Select>
          <label>Review dates:</label>
          <Select value={s.scheduler ?? 'fsrs'} onChange={(v) => set('scheduler', v as 'fsrs' | 'boxes')} label="Review dates" testId="cp-scheduler">
            <option value="fsrs">FSRS: adapts to each card (recommended)</option>
            <option value="boxes">Fixed gaps: 1, 3, 7, 14, 30, 60 days</option>
          </Select>
          {(s.scheduler ?? 'fsrs') === 'fsrs' && (
            <>
              <label htmlFor="cp-retention">Remember on the due day:</label>
              <span className="row">
                <input id="cp-retention" type="range" min={80} max={97} step={1} value={Math.round((s.retention ?? 0.9) * 100)} onChange={(e) => set('retention', Number(e.target.value) / 100)} data-testid="cp-retention" />
                <span>{Math.round((s.retention ?? 0.9) * 100)}% (higher = more reviews)</span>
              </span>
            </>
          )}
          <label>After a right answer:</label>
          <Select value={String(s.autoAdvanceMs > 0 && s.autoAdvanceMs < 1100 ? 700 : s.autoAdvanceMs >= 1100 ? 1500 : 0)} onChange={(v) => set('autoAdvanceMs', Number(v))} label="Auto-advance after correct" testId="cp-autoadvance">
            <option value="0">Off: I press Continue (recommended)</option>
            <option value="700">Auto-advance after 0.7 s</option>
            <option value="1500">Auto-advance after 1.5 s</option>
          </Select>
          <label>Study style:</label>
          <Select value={s.studyStyle} onChange={(v) => set('studyStyle', v as Settings['studyStyle'])} label="Study style" testId="cp-studystyle">
            <option value="termdef">Term + definition (for packs with terms)</option>
            <option value="defonly">Definition only (no term)</option>
            <option value="both">Both: alternate term + definition and definition only</option>
          </Select>
          <label>Card style:</label>
          <Select value={s.cardStyle} onChange={(v) => set('cardStyle', v as Settings['cardStyle'])} label="Card style" testId="cp-cardstyle">
            <option value="definition">Definition: fill the green words (Gizmo)</option>
            <option value="term">Term: see the definition, give the term</option>
          </Select>
        </div>
        <div className="stack" style={{ marginTop: 6 }}>
          <label className="check">
            <input type="checkbox" checked={s.indentDefs} onChange={(e) => set('indentDefs', e.target.checked)} data-testid="cp-indent" /> Indent definitions that follow a heading (Document view)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.typeOneBox} onChange={(e) => set('typeOneBox', e.target.checked)} data-testid="cp-onebox" /> Typing: one box for all missing words, in any order
          </label>
          <label className="check">
            <input type="checkbox" checked={s.mcMulti} onChange={(e) => set('mcMulti', e.target.checked)} data-testid="cp-mcmulti" /> Multiple choice: ask every missing word, one after another
          </label>
          <label className="check">
            <input type="checkbox" checked={s.peekLetters} onChange={(e) => set('peekLetters', e.target.checked)} data-testid="cp-peek" /> Show the first letter of each hidden word (off = hide them completely)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.hideAllGreen} onChange={(e) => set('hideAllGreen', e.target.checked)} data-testid="cp-hideall" /> Always hide every green word (nothing stays visible)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.hearts && !s.simple} disabled={s.simple} onChange={(e) => set('hearts', e.target.checked)} data-testid="cp-hearts" /> Hearts{s.simple ? ' (off while Keep it simple is on)' : ''}
          </label>
          <label className="check">
            <input type="checkbox" checked={s.lightning} onChange={(e) => set('lightning', e.target.checked)} /> Lightning rounds
          </label>
          <label className="check">
            <input type="checkbox" checked={s.hideOptions} onChange={(e) => set('hideOptions', e.target.checked)} /> Hide options initially
          </label>
          <label className="check">
            <input type="checkbox" checked={!!s.focus?.learn} onChange={(e) => set('focus', { ...(s.focus ?? {}), learn: e.target.checked })} data-testid="cp-focus" /> Focus mode in Learn
            (hides the status strip and taskbar; F in Learn, Ctrl+. in any window)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.boldHighlights} onChange={(e) => set('boldHighlights', e.target.checked)} /> Pack Studio: bold green words in the reviewer
          </label>
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Goals &amp; rest</legend>
        <div className="formgrid">
          <label>Daily XP goal:</label>
          <Select value={String(s.goalXp)} onChange={(v) => set('goalXp', Number(v))} label="Daily XP goal">
            {[50, 100, 150, 250, 400].map((n) => (
              <option key={n} value={n}>
                {n} XP
              </option>
            ))}
          </Select>
          <label htmlFor="cp-bed">Bedtime nudge after:</label>
          <span className="row">
            <input id="cp-bed" className="field" type="time" value={s.bedtime} onChange={(e) => set('bedtime', e.target.value)} />
            <button className="btn btn--small" onClick={() => set('bedtime', '')}>
              Off
            </button>
          </span>
          <label htmlFor="cp-rem">Daily reminder at:</label>
          <span className="row">
            <input id="cp-rem" className="field" type="time" value={s.reminder} onChange={(e) => set('reminder', e.target.value)} />
            <button className="btn btn--small" onClick={() => set('reminder', '')}>
              Off
            </button>
          </span>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          No other notifications, ever. The reminder shows while Study Hub is open (or installed) at that time.
        </p>
      </fieldset>
      <fieldset className="group">
        <legend>Timer</legend>
        <button className="btn" onClick={() => open('timer')}>
          Open Timer options…
        </button>
      </fieldset>
      <fieldset className="group">
        <legend>Sound</legend>
        <div className="row">
          <label className="check">
            <input type="checkbox" checked={s.sound} onChange={(e) => set('sound', e.target.checked)} /> Sounds on
          </label>
          <label htmlFor="vol">Volume:</label>
          <input id="vol" type="range" min={0} max={1} step={0.1} value={s.volume} onChange={(e) => set('volume', Number(e.target.value))} />
        </div>
      </fieldset>
      <fieldset className="group">
        <legend>Backup &amp; Sync</legend>
        <BackupGroup />
      </fieldset>
      <fieldset className="group">
        <legend>Storage</legend>
        {storage ? `${storage.usedMb} MB used · ${storage.persistent ? 'Persistent: yes (safe from automatic clean-up)' : 'Persistent: no (add the app to your home screen)'}` : '…'}
      </fieldset>
      <fieldset className="group">
        <legend>About</legend>
        <p style={{ marginTop: 0 }}>
          <strong>Allen&apos;s Study Hub</strong> v{__APP_VERSION__} ({__APP_BUILT__}), my self-specified study launcher. Works offline. No accounts, no AI, no tracking.
        </p>
        <p>
          <button
            className="btn btn--small"
            data-testid="check-update"
            onClick={async () => {
              const r = await checkForUpdate();
              toast(r === 'reloading' ? 'New version found. Reloading…' : r === 'offline' ? 'You are offline.' : 'You already have the latest version.');
            }}
          >
            Check for updates
          </button>
        </p>
        <details>
          <summary style={{ cursor: 'pointer', minHeight: 24 }}>Why it works</summary>
          <dl style={{ margin: 0 }}>
            {WHY.map((w) => (
              <div key={w.t}>
                <dt style={{ fontWeight: 'bold', marginTop: 8 }}>{w.t}</dt>
                <dd style={{ margin: '2px 0 0' }}>
                  {w.d} <span className="muted">({w.s})</span>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </fieldset>
    </div>
  );
}
