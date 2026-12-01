// What changed, newest first. `npm run bump -- "note; note"` adds an entry and raises the version by 0.1.
export interface Release {
  version: string;
  date: string;
  notes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: '4.7.0',
    date: '2026-12-01',
    notes: [
      "FSRS review dates (adapts to each card",
      "Control Panel slider for how sure you want to be on the due day",
      "old progress carries over)",
      "Exam cram in Learn: practice as much as you want, review dates stay the same",
      "browser Back moves between your windows instead of closing the app",
      "a clean start: Today opens in front, your other windows wait on the taskbar",
      "Learn pauses when a planned break starts",
      "Read aloud button in Learn",
    ],
  },
  {
    version: '4.6.0',
    date: '2026-12-01',
    notes: [
      "One rule for green words on every screen (removing all of them sticks)",
      "Question cards never show the answer",
      "fast taps and drags in Cards",
      "Save/Cancel when editing a card",
      "green shows inside bold text",
      "Explain hides the answer",
      "drawn icons for undo/redo/star/menu",
      "keyboard fixes (Esc ends a Learn round, Enter never skips two)",
      "7.0, 25°C and names stay whole",
      "early reviews no longer freeze a card",
      "Also-accept answers work everywhere",
      "Blurt timer stops on Check",
      "Blurt checks each sentence on its own (no credit for words scattered over the page)",
      "Wrong options in multiple choice match the answer's kind (years with years, names with names)",
      "A hint never costs a coin when it can't help; the progress bar moves after your first right answer",
      "Three wrong guesses in the one-box answer check the card",
      "Keep it simple also hides coins on Today and the Hearts option",
      "Cover opens its own window (My Library stays My Library); Enter and F2 work in My Library",
      "Learn says when a reviewer has no cards yet, with an Open in Editor button",
      "Timer never asks for browser notifications unless you tick System notification",
    ],
  },
  {
    version: '4.5.0',
    date: '2026-11-30',
    notes: [
      "Indented definitions: a term with bullets under it is one card (type it on the page, paste it from Word, or add bullets in the List tab)",
    ],
  },
  {
    version: '4.4.0',
    date: '2026-11-30',
    notes: [
      "Right-click a green word: Remove this green word, or all green words in that line or card (Cards tab, Document view, Editor Page and List).",
      "Editor: reuses one window (New reviewer is in the ... menu), Word-style page zoom, green marks appear while you type, Cards tab shows taps instantly, typing right after Start with a blank page is never lost",
    ],
  },
  {
    version: '4.3.0',
    date: '2026-11-30',
    notes: [
      "One Editor for everything: Page, List, Cards and Advanced tabs. Quick Add is now called Editor; Pack Studio and the Card Editor live inside it.",
      "Fixed: green words can now be un-greened everywhere (Cards tab, Document view, Editor), including the term. Tapping a green mark removes every green word inside it, and quick taps no longer bring words back.",
      "Found by testing as a student: un-greening in the Page tab now sticks; new cards start with real green words that every tab shows; typing on a blank page no longer goes into the lesson title; Start with a blank page button; Cover tells you when there are no green words yet.",
      "Cards tab: click a word to green it, select words for a phrase, tap green to remove, star cards, Study starred.",
      "Row menu: choose where each line is used (Learn, Blurt, Cover). Export Word, Quizlet and .reviewpack.json from the ⋯ menu.",
    ],
  },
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
