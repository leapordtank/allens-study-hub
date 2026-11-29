# Allen's Study Hub

*my self-specified study launcher*

Your reviewers and flashcards, on your phone and laptop. Works with no internet after the first visit. No account, no AI, nothing leaves your device.

## Put it on your phone

**iPhone:** open the app link in **Safari** → tap **Share** (the square with the arrow) → **Add to Home Screen** → **Add**.
Always open it from the home-screen icon. That keeps your progress safe (iPhone can clear websites you don't use for a week, but not home-screen apps).

**Android:** open the link in **Chrome** → tap **⋮** → **Install app** (or **Add to Home screen**).

## Put it on your laptop

Open the link in **Chrome** or **Edge** → click the small **install** icon at the right end of the address bar → **Install**.

## Import your reviewer

1. Get your file from the chat (the `.reviewpack.json` is best; a `.docx` reviewer or a Quizlet `.tsv` also works).
   On a phone, save it to your **Files** app first.
2. In Study Hub: **Library → Import → Choose files**, pick the file, check the preview, tap **Save pack**.
   On a laptop you can also drag the file onto the window.
3. Got an updated reviewer? Import it again and choose **Update existing pack (keep progress)**.

Tip: open the pack, tap **Pack menu**, and set your **exam date**. The app then plans your reviews so everything is fresh the day before.

## Daily routine

Open **Today** and do the plan from top to bottom. Each item turns into a ✓ when it's done.
When it says *You're done for today ✓*, you're done. The night before an exam: do the full pass, sleep, then a short top-up in the morning. No all-nighter.

## What each mode does

- **Learn:** see the definition, pick or type the term. New cards need two right typed answers; misses come back later.
- **Blurt:** write everything you remember about a lesson, then see exactly what you missed.
- **Recite:** your real reviewer with the answers covered. Say it, then tap to check.
- **Search:** find any word in all your reviewers (accents don't matter).
- **Focus timer:** 25 minutes of study, 5 minutes of break.

## Studying on both phone and laptop

There's no server, so you move your progress with a small file:

1. At the end of a study session, on the device you used: **Settings → Export progress only**. Send the file to yourself (Messenger, AirDrop, Drive…).
2. On the other device: **Library → Import** and pick that file → **Merge into this device**.

Do it at the end of each session on whichever device you used. The newer progress always wins, so you won't lose anything. (Import the pack itself on both devices first.)

## Backups

**Settings → Export everything** saves one file with all your packs and progress. The app reminds you once a week. Keep the newest file somewhere safe, like Google Drive. To restore, import that file.

---

### For whoever maintains this

- `npm install`, then `npm run dev` to work on it.
- `npm run typecheck`, `npm test` (unit), `npm run e2e` (Playwright, builds first), `npm run build`.
- Without GitHub hosting: `npm run build && npm run preview` serves it on the laptop at http://localhost:4173. A phone needs the hosted (HTTPS) version, because offline mode (service workers) only works over HTTPS.
- Pushing to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).
- See `RESEARCH.md` for why the app works the way it does and `DECISIONS.md` for judgment calls.
