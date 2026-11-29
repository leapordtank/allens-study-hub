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
