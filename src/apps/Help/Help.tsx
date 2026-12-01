import { useEffect, useState, type ReactElement } from 'react';
import * as repo from '../../db/repo';
import { useSettings } from '../shared/hooks';

const NEW_IN_V3: string[] = [
  'Editor: paste your notes (plain or from Google Docs / Word), check the list, select key words and press Hide this, then Study now. No terms needed: a paragraph by itself becomes a definition-only card.',
  'Definition only: Learn shows just the definition with its green words hidden as numbered blanks. You are never asked to type a term. Packs with terms can still use Term + definition.',
  'Always hide every green word (on by default): when one blank is asked, the other green words stay hidden as grey marks.',
  'Cover now covers everything. Key words, or whole sentences, hide behind small chips the size of the word. Tap a chip to reveal it, tap again to cover it. Choose Cover side (Terms, Definitions, Key words, Both) and level (1 Key words, 2 Key words + auto, 3 Everything).',
  'Keep it simple (on by default) hides coins, shop, hearts, quests, ghost race, trophies and levels. Streak, the daily goal ring, Today, Learn, Cover, Blurt, Timer and your Library stay.',
  'Today has one big Study now button. When you are done for the day it keeps going with your weakest cards.',
  'Pictures and the page width follow Zoom (Ctrl + wheel or pinch also zooms).',
  'Coverage (Library → Properties → Coverage) shows how much of your reviewer Learn, Blurt and Cover reach, and can make cards from the parts nothing quizzes yet.',
  'Tables, pictures and full control are inside the Editor: press Advanced.',
];

const SR: string[] = [
  'Every card has a level (box). Each time you remember it, the gap before you see it again grows: 1 day, 3, 7, 14, 30, 60.',
  'When you forget a card, it goes back to the start and returns tomorrow. That is normal, not failure.',
  '"Next review: tomorrow" just means tomorrow is the best time; you can still practise it today.',
  'Remembering right before you would forget is what makes memories last, so short, spread-out sessions beat long cramming.',
  'With an exam date, everything is squeezed so all cards get one last review the day before.',
];

const SETTINGS: [string, string][] = [
  ['Review dates (FSRS)', 'Learn picks when each card comes back using FSRS, a memory model that adapts to each card. Control Panel → Learn → "Remember on the due day" sets how sure you want to be (higher = more reviews). Exam cram (Learn start screen) lets you practise as much as you like without changing review dates.'],
  ['Back button', 'Browser Back moves to the window you used before. On the desktop, Back once more leaves Study Hub.'],
  ['Keep it simple', 'Control Panel → Keep it simple. Hides coins, shop, hearts, quests, ghost race, trophies and levels. Turn it off to bring them all back; your progress is kept.'],
  ['Study style', 'Definition only (no term), Term + definition, or Both (a card with a term alternates between the two each time it is asked). Default for new packs is in Control Panel → Learn; each pack can have its own in Library → Properties.'],
  ['Card style', 'Definition (green words hidden in the whole definition) or Term (see the definition, give the term).'],
  ['Always hide every green word', 'On: no green word is ever visible in a question. Off: more blanks appear step by step as a card gets stronger.'],
  ['Cover side and level', 'In the Cover bar above the page. Remembered for each pack. Terms is the default for packs with terms; Key words for definition-only packs.'],
  ['Typing with several missing words', 'One box for all of them, in any order: type a word and press Enter, and it lands on the blank it fits. You can also type several separated by commas. A word that is not missing here is set aside. Check grades what is left. Turn it off in Control Panel to get one box per blank.'],
  ['Multiple choice with several missing words', 'Every missing word is asked one after another (Missing word 2 of 3…), each with its own choices. Turn it off in Control Panel to ask just one.'],
  ['Round size', 'How many cards in a Learn round (default 10).'],
  ['New cards per day', '10, 25, 50 or Unlimited.'],
  ['Auto-advance', 'Off by default: you press Continue. Turn it on for a short automatic pause after right answers.'],
  ['Hide options first', 'Multiple choice shows a Show options button first, so you try to recall before you see choices.'],
  ['Lightning', 'About 1 in 8 questions is a timed Lightning question worth double.'],
  ['Icon size', 'Small or large desktop icons (Control Panel → Display).'],
  ['Vibrate and notifications', 'Timer phases can vibrate your phone and send a notification. Both are off until you allow them.'],
  ['Sound and volume', 'Little chimes for right and wrong answers and for the timer. The speaker in the tray mutes everything.'],
  ['Daily goal, bedtime, reminder', 'Control Panel → Goals & rest. The reminder only shows while Study Hub is open.'],
  ['Reading size and Zoom', 'Control Panel sets the reading size; Zoom in a Document window changes only that window.'],
  ['Focus mode', 'F in Learn or Ctrl+. in any window hides the strip and taskbar.'],
];

const TOPICS: [string, string][] = [
  ['Getting started', 'Study menu → Import files… (or New pack…), then choose your .reviewpack.json, .docx or Quizlet .tsv. It shows up in My Library.'],
  ['Daily routine', 'Open Today (it opens by itself) and do the plan from top to bottom. When it says done, Extra practice is there if you want more.'],
  ['My Library', 'Double-click to open. Right-click (or long-press on a phone) for Rename, Move to…, Delete, Properties, Edit in Pack Studio and more. Deleted things go to the Recycle Bin.'],
  ['Learn', 'Answer styles: Mixed, Multiple choice only, Type the answer, Flashcards only. Card style: Definition (green words blanked) or Term. Hearts (off in Keep it simple) go down when you miss; they refill +1 every 10 minutes up to 15, and at 0 a break gives you at least 5. You can always keep going with Flashcards.'],
  ['Hint, Reveal, Explain', 'Hint shows first letters of the blanked words (1 coin). Reveal shows the answer without losing a heart. Explain shows where the card comes from in your reviewer (blanked until you answer).'],
  ['Making a reviewer', 'Study → Editor. Paste notes, or press "Open slides or a Word file" (.pptx, .docx, .txt). You get a page like Word: type Term – meaning (or Term:: meaning) for a definition, select words and press Green (Alt+H) to hide them in Learn and Cover. Ctrl+Enter saves and starts studying. No AI needed.'],
  ['Editor', 'Paste, check the list, select words and press Hide this (or the H key). Tap a green word to remove it. Study now saves and starts Learn. More (the three dots) has Undo, Paste more notes, Coverage and Pack Studio.'],
  ['Pack Studio', 'Click a block to edit it. Select words in a definition and press Marker to make them green words. The Learn / Blurt / Cover boxes choose where a block is used. Checks lists things to fix.'],
  ['Blurt', 'Write everything you remember about a lesson, then see what you missed. Missed facts become due today.'],
  ['Cover', 'Open a document and press Cover: green words hide behind small chips. Say each one, then tap to check. Cover side, level and Reveal all are in the bar above the page.'],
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
        <strong>What&apos;s new</strong>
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
      <h3 style={{ fontSize: '1em', margin: '12px 0 4px' }}>Settings</h3>
      {SETTINGS.map(([t, d]) => (
        <section key={t} style={{ marginBottom: 8 }} data-testid="help-setting">
          <strong>{t}</strong>
          <p style={{ margin: '2px 0 0' }}>{d}</p>
        </section>
      ))}
      <h3 style={{ fontSize: '1em', margin: '12px 0 4px' }}>How things work</h3>
      {TOPICS.map(([t, d]) => (
        <section key={t} style={{ marginBottom: 10 }}>
          <strong>{t}</strong>
          <p style={{ margin: '2px 0 0' }}>{d}</p>
        </section>
      ))}
    </div>
  );
}
