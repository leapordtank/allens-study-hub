# Decisions

Judgment calls made while building, where the spec left room or something had to give. Every one keeps the research rules (RESEARCH.md) intact.

## Product details

- **Theme setting.** The spec asks for "system / light / dark" and also for four theme tiles. Settings shows the four tiles plus a "Match my phone" switch (Toon by day, Toon Night in dark mode), which is the default. That covers both without adding a fifth choice (R15).
- **Auto-advance after a right answer** happens only when the typed answer matches an accepted answer exactly. When a typo was forgiven, the card waits for Continue and shows the exact spelling, so she sees the correct form (R5).
- **Multiple-choice right answer.** The card moves to the typed stage and comes back 2–3 cards later instead of straight away, so the typed recall isn't just copying the options she just saw (R1, R3).
- **"Both" answer direction** alternates per card and flips after each typed attempt. Q cards are always answered with the term.
- **"Answer with: Definition"** on a short definition (≤ 5 words) uses the short-answer grader; longer ones use idea units.
- **Practice anyway.** When nothing is due, Learn offers a practice round that does not change the schedule, so extra practice can't push cards to long gaps too early.
- **Exam eve.** Every card in the pack is due, including new ones (the final relearning pass). A card relearned that evening is no longer due that evening, so the plan can reach ✓.
- **New cards and the daily cap.** The 25/day cap counts cards that left box 0 today across all packs. On exam eve the cap is ignored for that pack.
- **Blurt / Recite on cards never studied.** "Make due today" sets `box = min(box, 1)`, so a never-studied card stays new and appears in the first-pass plan instead of skipping its multiple-choice step.
- **Blurt percentage** = facts recalled ÷ all facts. Partial facts are counted separately in the text.
- **Blurt term weighting** ignores the parenthetical part of a term (a year or acronym), so writing "Tejeros" and "pulong" still counts as partial.
- **Override warning** needs at least 5 graded answers in the last 7 days, so one override on the first day doesn't trigger it.
- **Flashcard-only packs** (TSV with "New flashcard-only pack") get one lesson whose reviewer is a definition list of the cards, so Recite and Blurt also work.
- **Progress-only sync files** carry pack ids, titles and exam dates (not the content), so an exam date set on one device reaches the other.

## Technical

- **iOS file picker:** no `accept` on iPhone/iPad (including iPadOS that reports itself as a Mac); format is detected by content everywhere.
- **Fonts** are loaded with hand-written `@font-face` rules pointing at the `@fontsource` woff2 files (Latin + Latin-Ext only), so the old `.woff` duplicates are not bundled. Total 172 KB.
- **Wobble** is an SVG displacement filter on a `::before` border layer of panels, buttons and cards in the Toon themes; text is never filtered. Grain and vignette are page-background images only, so they never sit over reading surfaces.
- **Arcana panels** use a crimson left edge instead of a clip-path corner, because clip-path would cut off the hard shadow.
- **Band text contrast.** The spec's header red `#D9483B` with white text is 4.25:1. Band text is always large display caps, so the contrast test holds it to the WCAG AA large-text level (3:1); all other pairs must reach 4.5:1.
- **Right/wrong colours.** The spec's `#3E8E41` is used for borders and icons; text in that role uses a darker `--right-text` so it passes 4.5:1.
- **Playwright** runs the "iPhone 13" project in Chromium with the iPhone 13 size and user agent. WebKit on Windows can't be relied on for service-worker and offline checks.
- **Sample reviewer test.** If `samples/*.reviewpack.json` exists, the 360 px test uses it; otherwise it uses the mini fixture, so the test never skips.
- **App icon** is drawn by `scripts/make-icons.mjs` (an original star with pie-cut eyes on a cream card), with no image libraries.
