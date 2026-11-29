# Allen's Study Hub

*my self-specified study launcher*

A little desktop for studying, on your phone and laptop. It opens your reviewers in windows, quizzes you, and has a focus timer. It works with no internet after the first visit. No account, no AI, nothing leaves your device.

## Put it on your phone

**iPhone:** open the app link in **Safari** → tap **Share** (square with an arrow) → **Add to Home Screen** → **Add**.
Always open it from the home-screen icon. That keeps your progress safe.

**Android:** open the link in **Chrome** → **⋮** → **Install app**. After installing, you can also share a file from another app straight into Study Hub.

## Put it on your laptop

Open the link in **Chrome** or **Edge** → click the small **install** icon at the end of the address bar → **Install**. Then you can right-click a `.docx` or `.reviewpack.json` → **Open with → Study Hub**.

## Import your reviewer

1. Get the file from the chat. The `.reviewpack.json` is best; a `.docx` reviewer or a Quizlet `.tsv` works too. On a phone, save it to your **Files** app first.
2. In Study Hub: **Study** button → **Import files…** → **Choose files…**, check the preview, pick a folder, press **Save**. On a laptop you can also drag the file onto the desktop.
3. Got an updated reviewer? Import it again and choose **Update existing pack (keep progress)**.

## Daily routine

1. Open Study Hub. **Today** opens by itself.
2. Start the **Timer** (taskbar tray, bottom right).
3. Do the plan from top to bottom: Blurt → Learn → First pass → Recite. Each item gets a ✓ when it's done.

The night before an exam: do the full pass, **sleep**, then a short top-up in the morning. No all-nighter.

Want more after the plan is done? **Today → Extra practice**: *Endless* (rounds keep coming until you stop), *Weakest 20* (your hardest cards) or a *Speed run*. Studying early never hurts your schedule. In Learn you can also pick **Everything** (review ahead) or **Weakest cards**, and in Control Panel set **New cards per day** to *Unlimited*.

## Managing your Library

Open **My Library**. Double-click (or tap) to open things. Right-click (or long-press) for:

- **Rename** (F2), **Move to…**, **Delete** (Del)
- **Properties** (Alt+Enter): name, subject, colour, **exam date**, and the lessons (rename, reorder, delete)
- **Merge into…**, **Export**, **Reset progress…**, **Pin to desktop**

**New Folder** is in the toolbar. Deleted things go to the **Recycle Bin**, where you can **Restore** them. Only **Empty Recycle Bin** deletes for good (things also clear out after 30 days).

## Learn mode

- **Answer styles:** Mixed (best), Multiple choice only, Type the answer, Flashcards only. Change it any time with ⚙.
- **Hearts ❤:** a wrong answer costs one. At zero, take a break, or keep going with Flashcards. They refill +1 every 10 minutes (up to 15), and after a break you have at least 5. With Keep it simple on, hearts are hidden and never stop you.
- **XP ⚡:** right answers give XP, more if you're quick. Typing and Lightning rounds give extra.
- **Coins:** you get one for every question you get right on the first try. Spend them in the **Shop** on hints, Super Hearts, Streak Freezes and Repairs.
- **Streak 🔥:** answer 10 questions in a day to keep it going. A Freeze covers a missed day. Repair a missed day from the last week in Today → History.
- **Hint** shows first letters. **Reveal** shows the answer (no heart lost). **Explain** shows where the card comes from in your reviewer.
- **Card style:** *Definition* (default) shows the whole definition with its green words blanked out, like Gizmo. The better you know a card, the more blanks it gets. *Term* shows the definition and asks for the term.
- **Continue:** after each answer, read the feedback, then press **Continue** (or Enter / Space, or tap the feedback). Want the old auto-jump back? Control Panel → Learn → Auto-advance.
- **Combo:** answers in a row fill the combo meter for bonus XP. A miss just resets it.
- **Focus mode:** press **F** in Learn (or **Ctrl+.** in any window) to hide the status strip and the taskbar. Swipe up from the bottom (or move the mouse there) to see the taskbar again.

## Goals and trophies

- **Levels:** XP fills your level bar. Each level needs a bit more than the last.
- **Daily goal:** the ring in the tray. 150 XP by default; change it in Control Panel → Goals & rest.
- **Quests:** three small tasks a day (like "type 15 answers" or "do one Blurt"). They change every day.
- **Achievements** and your **ghost race** (this week vs. last week) are in **Study → Trophies**.
- After 11 pm a small banner suggests sleeping. Change or switch it off in Control Panel. Nothing ever takes away your progress.

## Make your own pack (Pack Studio)

- **Study → New pack…**: start blank, paste notes from Word / Google Docs, or pick a `.docx`.
- **Pack Studio** (desktop icon, or **Edit** in a Document window): click any block to edit it. **+ Block** adds headings, paragraphs, lists, definitions, tables and pictures.
- **Green words:** select 1–4 words inside a definition and press **Marker**. Those are the words Learn blanks out.
- **Learn / Blurt / Recite boxes** on each block choose where it's used. Untick Blurt for things you don't need to write out, for example.
- **Cards** tab → **Make cards from this lesson** makes one card per definition. **Checks** lists things to fix.
- It saves by itself ("Saved ✓"). **Ctrl+Z / Ctrl+Y** undo and redo. Your progress stays when you edit a card.
- **Export ▾**: `.reviewpack.json` (to back up or share), Word `.docx` (to print) or Quizlet `.tsv`.

## Studying on both phone and laptop

There's no server, so you carry your progress in a small file:

1. At the end of a study session, on the device you used: **Study → Backup & Sync… → Export progress only**. Send the file to yourself (Messenger, AirDrop, Drive…).
2. On the other device: **Import files…** → pick that file → **Merge into this device**.

The newer progress always wins, so nothing gets lost. Import the pack itself on both devices first.

## Backups

**Backup & Sync → Export everything** saves one file with all your packs, files and progress. A little balloon reminds you once a week. Keep the newest file somewhere safe, like Google Drive. To restore, import it.

## What each part does

- **Today:** your plan for the day.
- **Learn:** quiz rounds that bring back what you're about to forget.
- **Blurt:** write everything you remember, then see what you missed.
- **Recite:** your reviewer with the answers covered.
- **Document window:** your reviewer, with Find, Zoom (pictures grow with it), Edit and "Study this".
- **Pack Studio:** edit a reviewer or make a new one, then export it.
- **Trophies:** level, daily goal, quests, achievements, ghost race.
- **Card Editor:** fix a card's answer, add extra accepted answers, choose the green key words, tick cards and **Study these now**.
- **Timer:** focus timer (24/6 by default, plus 12/3, 25/5, 50/10, Flowtime and your own).
- **Search:** find any word in everything (accents don't matter).
- **Control Panel:** light/dark mode and a few settings.

---

### For whoever maintains this

- `npm install`, then `npm run dev`.
- `npm run typecheck`, `npm test` (unit), `npm run e2e` (Playwright; builds first), `npm run build`.
- Without GitHub hosting: `npm run build && npm run preview` serves it on the laptop at http://localhost:4173. A phone needs the hosted (HTTPS) version, because offline mode (service workers) only works over HTTPS.
- Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).
- `RESEARCH.md` explains why it works this way; `DECISIONS.md` lists judgment calls.
