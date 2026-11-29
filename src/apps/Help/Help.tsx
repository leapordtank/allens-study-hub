import type { ReactElement } from 'react';

const TOPICS: [string, string][] = [
  ['Getting started', 'Study menu → Import files…, then choose your .reviewpack.json, .docx or Quizlet .tsv. It shows up in My Library.'],
  ['Daily routine', 'Open Today (it opens by itself) and do the plan from top to bottom. Start the Timer first if you like.'],
  ['My Library', 'Double-click to open. Right-click (or long-press on a phone) for Rename, Move to…, Delete, Properties, Export and more. Deleted things go to the Recycle Bin, so you can restore them.'],
  ['Learn', 'Answer styles: Mixed, Multiple choice only, Type the answer, Flashcards only. Hearts go down when you miss; at 0, take a break or keep going with Flashcards. Right answers give XP; first-try answers give coins for the Shop.'],
  ['Hint, Reveal, Explain', 'Hint shows first letters (1 coin). Reveal shows the answer without losing a heart. Explain shows where the card comes from in your reviewer.'],
  ['Blurt', 'Write everything you remember about a lesson, then see what you missed. Missed facts become due today.'],
  ['Recite', 'Open a document with Cover mode on, say each answer, then tap to check.'],
  ['Timer', 'Research 24/6 is the default. Flowtime lets you choose when to break. The timer keeps running even if you close the app.'],
  ['Phone and laptop', 'Backup & Sync → Export progress only on one device; Import that file on the other.'],
  ['Keyboard (laptop)', 'Enter open · F2 rename · Del delete · Alt+Enter properties · Ctrl+Shift+N new folder · Ctrl+W close window · Ctrl+` next window · 1–4 pick an option · Space start/pause in Timer.'],
];

export function Help(): ReactElement {
  return (
    <div className="winbody page" style={{ padding: 14 }}>
      <h2 style={{ marginTop: 0, fontSize: '1.2em' }}>Study Hub Help</h2>
      {TOPICS.map(([t, d]) => (
        <section key={t} style={{ marginBottom: 10 }}>
          <strong>{t}</strong>
          <p style={{ margin: '2px 0 0' }}>{d}</p>
        </section>
      ))}
    </div>
  );
}
