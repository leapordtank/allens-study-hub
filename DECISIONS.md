# Decisions

Judgment calls made while building, where the spec left room or something had to give. Every one keeps the research rules (RESEARCH.md) intact.

## v2 rebuild ("Classic 2000" launcher)

- **Rebuilt in place.** The first build (four themes) was replaced. Git history is kept. A Dexie version 2 upgrade turns every old pack into a Library item at the root and keeps all card progress, logs and lesson records (`migrateV1`, tested in `tests/unit/backup.test.ts`). Backup files from the first build are converted on import.
- **New-card mastery.** Section 7.1 says a new card needs "2 correct recalls, at least one typed", and recognition never gives the final recall. The engine follows that: multiple choice / true-false can count as the first recall, never the last. The unit tests check that a new card can't finish on recognition alone and that typing-only needs two typed recalls.
- **Mixed, learning cards.** Typing ⅔ of the time; otherwise multiple choice, or (rarely, once per round) match-the-pairs, which counts as recognition for the current card.
- **Ordering questions** are a once-per-round bonus in Mixed (after the third question) when the pack has counted lists of 3–7 short items. They give XP but don't change any card's schedule, because a list isn't a card.
- **Out of hearts.** The dialog's three choices all switch the round to Flashcards-only, so practice continues (R19). [Start break timer] also starts a break of the current preset's short-break length; when that break ends you get back to at least 5 hearts (otherwise hearts refill +1 every 10 minutes, up to 15).
- **Override and hearts.** "I was right" gives back the heart the automatic grade took; "Actually wrong" takes one.
- **Hint cost.** Bought hints are used first, then 1 coin, and the first hint of a round is free when you have no coins.
- **Streak counting.** Learn questions count 1 each (flip cards don't). A Blurt counts its checked facts, and each Recite Got it / Missed counts 1.
- **Speed run** uses multiple choice and true/false from the whole pack. It never changes boxes; misses only get the Forgotten tag.
- **Exam eve / new cards / blurt gaps.** Same rules as the first build: on exam eve every card is due (a card relearned that evening stops being due), and "make due today" keeps never-studied cards new.
- **Recite** opens the Document window with Cover mode on. Study menu → Recite… opens My Library with a hint to double-click the pack to recite.
- **.docx conversion** happens once at import time (the original file is stored untouched and opens with "Open original"), so Learn/Blurt/Recite work immediately.
- **Find** jumps between matching reviewer blocks and outlines the current one, instead of highlighting single words (React-rendered text can't be safely re-wrapped).
- **Zoom** scales the reading font size, so text re-flows instead of overflowing the window.
- **Taskbar tray** hides the clock and heart count on phones to keep the taskbar from overflowing at 360 px. The heart count is always in the Learn status strip.
- **Coins icon.** The 🪙 emoji doesn't render on many Windows setups, so the pixel coin icon is used instead. ❤ ⚡ 🔥 render everywhere.
- **Window session** saves open windows, positions and z-order to IndexedDB (debounced). Today opens at every start if it isn't already open.
- **Study menu / tray** live in `os/Taskbar.tsx`, and the menu with its side band is in `os/ContextMenu.tsx` (shared with context menus), instead of separate `StartMenu.tsx` / `Tray.tsx` files.
- **Share target.** The service worker (`public/share-target.js`, imported into the Workbox worker) stores shared files in a cache and opens `#/open/shared`; the Import window picks them up. File handlers use `launchQueue` when available.

## v3 (Pack Studio, Definition cards, healthy gamification)

- **Database v3** adds no tables; the upgrade only sets auto-advance to 0 (Continue) and shows a one-time note (toast + Help). Packs and progress are untouched (unit test: v2 → v3 migration).
- **Desktop icons: 7** (Pack Studio added). The v2 rule said ≤ 6; making packs is a main v3 feature, so it gets an icon. The e2e test allows 7.
- **Definition style is the default.** Cards with no usable green words (no `highlights`, no term inside the prompt, no bold phrase) fall back to Term style for that card instead of inventing blanks.
- **Blank count by box:** box 0 → 1 blank, box 1–2 → 2, box 3+ → 3 (never more than the card has). Blanks rotate so he doesn't always see the same one.
- **True/False on definition cards** shows a candidate word for blank [1]. The candidate may be the right answer (that's the point of T/F), so the audit treats it as allowed text; the passage itself never shows an answer.
- **XP balance:** typing bonus × combo is capped at ×3 (Lightning still doubles), so one fast round doesn't blow past the daily goal. Level n needs 100 × n XP.
- **Quests:** 3 a day from a fixed pool, chosen by a hash of the date (same quests on phone and laptop). The Recite quest counts 5 definitions checked.
- **Ghost race** compares this week (from Monday) with the same days last week. Only against himself, no leaderboards.
- **Daily reminder** only fires while Study Hub is open (or installed and running) at that time: there is no server for push. It's off by default.
- **Bedtime nudge** is a banner in Learn after the chosen time (23:00 by default). It never blocks studying.
- **Early review:** practising a card early is logged and can still fix a lapse, but it moves up a box only if ≥ 50% of its gap has passed.
- **Side pictures** share one column sized `clamp(96px, 28%, 260px)` (wide pictures get a wider column) so text lines up; under 520 px the picture stacks below the text.
- **Pack Studio card ids:** editing a card's term/prompt changes its content id; on save the old progress, edits and logs move to the new id (`carryCardId`).
- **Word export** (`docx` library) is loaded only when he exports, so the main bundle stays small.
- **The timer chime** now plays before the quest/focus bookkeeping, so it isn't delayed on slow phones.

## Final round: simple, Cover covers everything, definition only

- **Zoom:** pictures, side-figure column and page width are all in `em`, so they follow the reading zoom (Ctrl + wheel and pinch too). Images are no longer lazy (they are data URLs) and reserve their space from the natural aspect ratio after first load. The page can still be narrower than 46 em on a small window; then the figure is capped by the page, and the e2e test logs it.
- **Autosave** (Pack Studio and Quick Add) flushes on `pagehide`, `visibilitychange` and `beforeunload`.
- **Definition only** is a per-pack `studyStyle` (pack JSON version 2). The global default is "Term + definition" for imported packs; Quick Add packs made only of term-less paragraphs get `defonly`. A card with no term links to its reviewer definition by text, never by an empty term.
- **No green words visible** (`hideAllGreen`, default on): typing blanks every green word; multiple choice / true-false ask one blank and show the others as grey, non-interactive masks (`blank--mask`); flip, match, Explain, hints and Cover keep them hidden. A property test over every card in the samples checks box 0–5 and several rotations. Distractors never equal another green word of the same card.
- **Auto-picked key words:** a card with no green words gets `autoPicks` (numbers, proper nouns, bold words, the longest word; max 3) and Learn says "Key words auto-picked. Edit?".
- **Cover** is the one name everywhere. It hides *chips* that keep the width of the hidden word. Plain text of a covered paragraph loses inline italics/underline while chips are shown; text with nothing hidden keeps its markup. Level 3 covers every sentence (≥ 95 % of body words in the sample, tested). The side and level are remembered per pack in settings (`cover`).
- **Got it / Missed** appear on every definition row, with or without a linked card (rows without a card are stored in `lessonStates.reciteMissed`).
- **Quick Add** replaces Pack Studio as the everyday editor (desktop icon, Edit in a Document window). Pack Studio stays under Study → Pack Studio (advanced) for tables, pictures and full control. Quick Add shows tables, pictures and column layouts as "kept as it is". Pictures: adding a picture to a row is only in Pack Studio. Cards are made for definition rows (typed, pasted or edited here); loaded rows that had no card stay without one until they are touched. Deleting a definition row moves its card to the Recycle Bin. A hand-edited card keeps its own text.
- **Paste rules:** `Term: def`, `Term - def`, `Term – def`, `Term — def`, `Term = def`, tab, "Si/Ang X ay …", a term line followed by a definition line, numbered lines, ARALIN/YUNIT/MODYUL/KABANATA/UNIT/LESSON or ALL CAPS lines as lessons, `Heading (N):` followed by items as a counted list. When nothing in the paste is a definition, every paragraph of 4+ words becomes a definition-only card (he can choose notes instead).
- **Keep it simple** (default on) hides coins, shop, hearts, quests, ghost race, trophies, levels, the combo meter and pop-ups. Desktop icons: Today, My Library, Learn, Cover, Quick Add, Timer (six); with it off Import, Pack Studio and the Recycle Bin return. The Recycle Bin is always in the Study menu. This replaces the earlier "7 icons" rule.
- **Study now** on Today starts a Smart round at once (due first, then new cards up to the daily limit); once the plan is done it starts "Weakest cards". The existing round already returns a missed card 3–5 questions later.
- **Hearts:** one rule everywhere: 15 at most, +1 every 10 minutes, and a break after running out brings you back to at least 5. Unit-tested.
- **Coverage** (Library → Properties → Coverage) counts body words reached by Learn (a linked card), Blurt (definitions, table rows, counted lists) and Cover (level 3), lists parts no quiz reaches, and makes termless cards for them (a cloze card for a counted list). Blurt still does not turn every plain paragraph into a fact; that would flood it. They count toward Cover and, after "Make cards from these", toward Learn.
- **Images:** `caption` is the visible text, `alt` the hidden description. An old `alt` is shown as the caption.
- **DOCX:** green words are written as bold, the title keeps its case (shown in capitals by the house style, not by changing the text), a "how many" list keeps its (N) heading, and re-importing a .docx or .json with the same name or id offers "Update existing pack (keep progress)". A TSV re-import goes back into the set of the same name; otherwise it starts a new set.
- **CSS:** each selector is defined once (a unit test fails otherwise); about 40 unused exports were un-exported or deleted.

- **Study style "both":** a card with a term alternates term + definition and definition only, by how many times it has been asked (even = with term). Cards without a term stay definition only. Blurt treats "both" as term + definition. The pack format stays version 2; `studyStyle` just accepts one more value, "both".

## Gizmo research (help.gizmo.ai articles, read 2026-11-30)

- **Highlighting:** Gizmo adds a green word by clicking it, a phrase by click-and-drag, and removes it by clicking the green word; highlighted words are what Memorise quizzes, and at first only some are blanked on new cards (help.gizmo.ai/en/articles/13166301). Already matched by progressive blanking; the Card Editor now has a **Cards view** feed with the same gestures (click a word, select a phrase, tap green to remove), no row to pick first.
- **Card menu:** Gizmo edits through a three-dot menu and has starred cards with "Study starred" (articles/13761411). Added: ⋮ menu per card (edit text, study, clear green words, delete) and ★ stars with a **Study starred** button.
- **Already matching:** hearts start at 15 and a wrong answer costs one, refilling over 10-minute steps (articles/15623061); Mixed adds match, true/false and ordering (articles/13906596); a missed card returns sooner, even in the same session (articles/15647638); streak freezes and repairs (articles/14617007).
- **Not adopted:** AI-generated wrong options, Live games, leagues (no server, no AI, by design).
- **Not verified:** exact Gizmo scheduling intervals and tap counts were not in the pages. Our own spacing rules are backed by the studies in RESEARCH.md.

## Making reviewers inside the app (no AI needed)

Sources read 2026-11-30: Gizmo Magic Import options (help.gizmo.ai/en/articles/15654559: pick pages, target card count, "Preserve exact wording"); Anki editing (docs.ankiweb.net/editing.html: Ctrl+Enter adds a note, select text then [...] makes a cloze); RemNote flashcards (help.remnote.com/en/articles/6025481: typed triggers like ">>", "::", ";;", and highlight-then-"{" for cloze; cloze is often faster); generation effect (en.wikipedia.org/wiki/Generation_effect: self-generated material is better remembered than read, but the gain is not guaranteed and the page gives no classroom effect size).

- **Quick Add Page view** (default): one page you type or paste into, like Word. `Term – meaning`, `Term: meaning`, `Term:: meaning` (RemNote-style) or a bold term at the start make a definition; a paragraph with a green word becomes a definition-only card; Alt+H or the Green button toggles a green word. Cards stay in sync as you write.
- **Open slides or a Word file:** a .pptx (slide title = lesson, other lines = bullets), .docx (headings, lists) or .txt/.md fills the paste box; the same paste rules then find the definitions. Slides and notes are where a student's material usually starts, so no AI step is needed.
- **Ctrl+Enter** saves and starts studying (Anki uses Ctrl+Enter to add).
- **Exact wording:** nothing is paraphrased (there is no AI); text stays as typed or pasted, like Gizmo's "Preserve exact wording".
- **Not adopted:** AI card generation and target card counts (no server or AI by design). The generation-effect research supports making cards yourself, which is what the Page view makes quick; it does not promise a size of benefit, so none is claimed.

## Bold is not a green word

Bold is formatting only. It no longer decides green words anywhere: not at Word import, not as a Learn default, not in Cover (Level 1 hides green words only), not in Make cards. Green words come from words he highlights (Quick Add, Document view, Card Editor) or from the pack's `highlights`. The term inside its own definition (cloze) and auto-picked key words (flagged "auto-picked, edit?") remain the only automatic fallbacks. Earlier notes in this file that say bold phrases become green words are superseded by this.

## Accessibility and colours

- **Inactive title bar** starts at `#6E6E6E` instead of `#808080`, so its white text reaches 4.5:1.
- **Active title bar text** gets a soft dark text shadow, so the white text stays readable where the `#0A246A → #A6CAF0` gradient gets light.
- **Heart red** in light mode is `#A80000` for 4.5:1 on the grey face.
- **Disabled buttons** in dark mode use `#767676` text, because the classic engraved style was invisible on charcoal.
- The contrast unit test checks 21 text/background pairs in both modes.

## Testing

- Playwright runs four projects: iPhone 13 size (Chromium, iPhone user agent) and 1280×800, each in light and dark. WebKit on Windows isn't reliable for service-worker/offline checks.
- `tests/unit/backup.test.ts` runs in the Node environment because fake-indexeddb can't store jsdom's Blob (needed for original .docx files).
- If `samples/*.reviewpack.json` exist, the screenshot test imports them; otherwise it uses the mini fixture, so no test is ever skipped.
- The app icon is original pixel art drawn by `scripts/make-icons.mjs`.

## Handoff spec (v4.6.0): what was done, what was left out on purpose

- **One resolver for green words.** `resolveHighlights(card, edit)` in `src/core/highlights.ts` is used by every screen (Page, List, Cards, Table, Pack Studio, Document/Cover, Learn, Blurt). Order: saved edit → the pack's own list (`[]` = he removed them all, never auto-picked again) → the term when it is in the definition → up to 3 auto-picked words. Question cards never get automatic green words.
- **Not done: bold as a green-word source (spec section 2, B08 bold part).** Allen asked for bold to be formatting only. Auto-picks use numbers, whole names ("Emilio Aguinaldo") and the longest content word, with an extra stopword list (`AUTO_HL_STOPWORDS`).
- **Not done: B15 (keep the term header unblanked).** A green word that is also part of the term is blanked in the label too; otherwise the label gives the answer away. The answer-hiding audit tests depend on this.
- **Not done: cross-deck shuffled interleaving (Phase 3).** Allen said no shuffle. Learn keeps its scheduled order.
- **Phase 3 (v4.7.0).** FSRS (ts-fsrs 5.4.2, no fuzz, day-level) picks review dates by default; Control Panel → Learn has the retention slider (80–97%, default 90%) and a switch back to fixed gaps. Old cards seed FSRS stability from their box gap, so no progress is lost and no database migration is needed (two optional fields on the card state). Exam cram (Learn) counts answers but never moves a review date. Browser Back/Forward follow the front window through the address hash (#/learn/<pack>, #/doc/<id>, #/editor/<id>); closing a window replaces the entry so Back never reopens it. Start-up shows Today in front; every other window waits on the taskbar (none are closed). A planned break pauses a Learn round. Read aloud uses the device's own voices (Web Speech).
- **Not done in Phase 3:** cross-deck shuffling (no shuffle), shareable pack links (needs a server), and rewards tied to retention (left as is so his streaks and coins keep their meaning).
