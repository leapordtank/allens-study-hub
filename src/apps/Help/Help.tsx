import { useEffect, useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useSettings } from '../shared/hooks';

const NEW_IN_V3: string[] = [
  'Definition cards (Gizmo style): the whole definition is shown with its green words blanked out. More blanks appear as you get better.',
  'After every answer you press Continue (or Enter / Space / tap the feedback), so you have time to read why. You can turn auto-advance back on in Control Panel.',
  'Study as much as you want: Everything (review ahead), Weakest cards and Endless mode. Early practice never hurts your schedule.',
  'Focus mode hides the status strip and the taskbar: F in Learn, Ctrl+. in any window.',
  'Pack Studio: edit your reviewer, pick green words with the marker, choose what goes into Learn / Blurt / Cover, make cards, and export to .reviewpack.json, Word or Quizlet.',
  'New pack… from scratch, from pasted notes, or from a Word file.',
  'Pictures now grow and shrink with Zoom, and side pictures line up in one column.',
  'Levels, a daily XP goal, 3 daily quests, achievements (Trophies) and a ghost race against last-week you. A combo meter rewards answers in a row.',
  'A gentle bedtime nudge after 11 pm (change it in Control Panel). Sleep is part of studying.',
];

const SR: string[] = [
  'Every card has a level (box). Each time you remember it, the gap before you see it again grows: 1 day, 3, 7, 14, 30, 60.',
  'When you forget a card, it goes back to the start and returns tomorrow. That is normal, not failure.',
  '"Next review: tomorrow" just means tomorrow is the best time; you can still practise it today.',
  'Remembering right before you would forget is what makes memories last, so short, spread-out sessions beat long cramming.',
  'With an exam date, everything is squeezed so all cards get one last review the day before.',
];

const TOPICS: [string, string][] = [
  ['Getting started', 'Study menu → Import files… (or New pack…), then choose your .reviewpack.json, .docx or Quizlet .tsv. It shows up in My Library.'],
  ['Daily routine', 'Open Today (it opens by itself) and do the plan from top to bottom. When it says done, Extra practice is there if you want more.'],
  ['My Library', 'Double-click to open. Right-click (or long-press on a phone) for Rename, Move to…, Delete, Properties, Edit in Pack Studio and more. Deleted things go to the Recycle Bin.'],
  ['Learn', 'Answer styles: Mixed, Multiple choice only, Type the answer, Flashcards only. Card style: Definition (green words blanked) or Term. Hearts (off in Keep it simple) go down when you miss; they refill +1 every 10 minutes up to 15, and at 0 a break gives you at least 5. You can always keep going with Flashcards.'],
  ['Hint, Reveal, Explain', 'Hint shows first letters of the blanked words (1 coin). Reveal shows the answer without losing a heart. Explain shows where the card comes from in your reviewer (blanked until you answer).'],
  ['Pack Studio', 'Click a block to edit it. Select words in a definition and press Marker to make them green words. The Learn / Blurt / Cover boxes choose where a block is used. Checks lists things to fix.'],
  ['Blurt', 'Write everything you remember about a lesson, then see what you missed. Missed facts become due today.'],
  ['Cover', 'Open a document and press Cover: key words hide behind small chips. Say each one, then tap to check. Cover side, level and Reveal all are in the bar above the page.'],
  ['Timer', 'Research 24/6 is the default. Flowtime lets you choose when to break. The timer keeps running even if you close the app.'],
  ['Phone and laptop', 'Backup & Sync → Export progress only on one device; Import that file on the other.'],
  ['Keyboard (laptop)', 'Enter / Space continue · 1–4 pick an option · F focus mode in Learn · Ctrl+. focus mode anywhere · F2 rename · Del delete · Ctrl+Z / Ctrl+Y undo / redo in Pack Studio · Ctrl+W close window.'],
];

export function Help(): ReactElement {
  const s = useSettings();
  const [noteShown] = useState(s.autoAdvanceNoteSeen === false);
  useEffect(() => {
    if (s.autoAdvanceNoteSeen === false) void repo.setSetting('autoAdvanceNoteSeen', true);
  }, [s.autoAdvanceNoteSeen]);
  return (
    <div className="winbody page" style={{ padding: 14 }}>
      <h2 style={{ marginTop: 0, fontSize: '1.2em' }}>Study Hub Help</h2>
      {(noteShown || s.autoAdvanceNoteSeen === false) && (
        <p className="fb" style={{ marginTop: 0 }} data-testid="autoadvance-note">
          <strong>Note:</strong> Learn no longer jumps to the next question by itself. Read the feedback, then press Continue. You can switch auto-advance back on in Control Panel → Learn.
        </p>
      )}
      <section style={{ marginBottom: 12 }}>
        <strong>What&apos;s new in v3</strong>
        <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
          {NEW_IN_V3.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      <section style={{ marginBottom: 12 }}>
        <strong>How spaced repetition works</strong>
        <ol style={{ margin: '4px 0 0', paddingLeft: 20 }}>
          {SR.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
      </section>
      {TOPICS.map(([t, d]) => (
        <section key={t} style={{ marginBottom: 10 }}>
          <strong>{t}</strong>
          <p style={{ margin: '2px 0 0' }}>{d}</p>
        </section>
      ))}
    </div>
  );
}
