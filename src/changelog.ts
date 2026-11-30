// What changed, newest first. `npm run bump -- "note; note"` adds an entry and raises the version by 0.1.
export interface Release {
  version: string;
  date: string;
  notes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '4.2.0',
    date: '2026-11-30',
    notes: [
      "Make my own reviewer button on the first screen and in My Library (Quick Add)",
    ],
  },
  {
    version: '4.1.0',
    date: '2026-11-30',
    notes: [
      'Cover: green words now hide as chips (they used to just show green). Optional "Type to reveal".',
      'Bold is formatting only; it never decides a green word. Highlight yourself.',
      'Quick Add has a Word-style Page view. Open slides (.pptx), Word or text files. Ctrl+Enter studies.',
      'Select a word in the Document view and press Hide this. The Card Editor is now a feed: click or select words, star cards.',
      'Green words you make anywhere now show everywhere (Document, Card Editor, Quick Add).',
      'Learn: typing one letter no longer shows the answer. One box for several missing words, any order. Multiple choice asks every missing word.',
      'Study style "Both", first-letter option, indent definitions option.',
      'Study button shows Allen\'s Study Hub and the version. New versions install by themselves. Check for updates is in Control Panel.',
    ],
  },
  {
    version: '4.0.0',
    date: '2026-11-29',
    notes: ['Quick Add, definition-only cards, Cover chips, Keep it simple, Today Study now, Pack Studio export (Word, Quizlet), levels, quests and trophies.'],
  },
];
