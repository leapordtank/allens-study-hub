import { expect, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { houseStyleDocx } from '../fixtures/makeDocx';

export const MINI = 'tests/fixtures/mini.reviewpack.json';
export const TSV = 'tests/fixtures/quizlet.tsv';

interface FixtureCard {
  id: string;
  term: string;
  prompt: string;
  lesson: string;
}
export const pack: { id: string; title: string; cards: FixtureCard[] } = JSON.parse(readFileSync(MINI, 'utf8'));
export const termOf = (cardId: string): string => {
  const c = pack.cards.find((x) => x.id === cardId);
  if (!c) throw new Error(`unknown card ${cardId}`);
  return c.term;
};

export const isPhone = (page: Page): boolean => (page.viewportSize()?.width ?? 1280) < 900;

/** No Web Share in tests: backups always download. */
export async function noShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

export async function boot(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByRole('toolbar', { name: 'Taskbar' })).toBeVisible();
  // Today opens by itself at startup; wait for it so later steps don't race it
  await expect(page.locator('.win[data-app="today"]')).toBeVisible();
}

export const win = (page: Page, app: string): Locator => page.locator(`.win[data-app="${app}"]`);

/** Open a desktop icon (double-click on laptop, tap on phone). */
export async function openDesktop(page: Page, id: string): Promise<void> {
  const icon = page.getByTestId(`desk-${id}`);
  if (isPhone(page)) {
    // windows cover the desktop on a phone: minimize them first
    await minimizeAll(page);
    await icon.click();
  } else await icon.dblclick();
}

/** Minimize every open window (to reach the desktop on a phone). */
export async function minimizeAll(page: Page): Promise<void> {
  const open = page.locator('.win[data-app]:not(.is-min)');
  // click through the DOM: on a phone every window is full-screen, so most are covered by the top one
  while (await open.count()) await open.first().getByRole('button', { name: 'Minimize' }).evaluate((b) => (b as HTMLButtonElement).click());
}

/** Study menu → item. */
export async function studyMenu(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: 'Study', exact: true }).click();
  await page.getByRole('menu', { name: 'Study menu' }).getByRole('menuitem', { name: label, exact: true }).click();
}

/** Writes the generated house-style .docx to a temp file and returns its path. */
export async function docxFile(): Promise<string> {
  mkdirSync('test-results/tmp', { recursive: true });
  const path = 'test-results/tmp/PKLP_Wika.docx';
  writeFileSync(path, Buffer.from(await houseStyleDocx()));
  return path;
}

/** Import files through the Import window, saving packs into `folder` (by name) when given. */
export async function importFiles(page: Page, files: (string | { name: string; buffer: Buffer; mimeType: string })[], folder?: string): Promise<void> {
  await studyMenu(page, 'Import files…');
  const w = win(page, 'import');
  await expect(w).toBeVisible();
  await w.getByTestId('file-input').setInputFiles(files as never);
  for (let i = 0; i < files.length; i++) {
    const save = w.getByRole('button', { name: /^(Save|Save cards)$/ });
    await expect(save).toBeVisible();
    if (folder && (await w.getByTestId('save-folder').count())) await w.getByTestId('save-folder').selectOption({ label: `  ${folder}` });
    await save.click();
  }
}

export async function newFolder(page: Page, name: string): Promise<void> {
  const lib = win(page, 'library');
  await lib.getByTestId('new-folder').click();
  const box = page.getByRole('dialog', { name: 'New Folder' });
  await box.getByLabel('Folder name:').fill(name);
  await box.getByRole('button', { name: 'OK' }).click();
  await expect(lib.getByTestId(`item-${name}`)).toBeVisible();
}

/** Open an item's context menu (right-click on laptop, long-press menu on phone). */
export async function itemMenu(page: Page, item: Locator): Promise<void> {
  await item.click({ button: 'right' });
  await expect(page.getByRole('menu')).toBeVisible();
}

/**
 * Plays a Learn round with the fixture's known answers.
 * `missFirstTyped`: the first typing question gets a deliberate wrong answer.
 */
export async function playRound(page: Page, opts: { missFirstTyped?: boolean; maxSteps?: number; until?: () => Promise<boolean> } = {}): Promise<{ missedId?: string; seenAgainForgotten: boolean; types: string[]; dialogs: string[] }> {
  const w = win(page, 'learn');
  let missedId: string | undefined;
  let seenAgainForgotten = false;
  const types: string[] = [];
  const dialogs: string[] = [];
  for (let step = 0; step < (opts.maxSteps ?? 120); step++) {
    // level-up / achievement boxes (v3) pop up over the window: note them and press OK
    const box = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'OK', exact: true }) });
    if (await box.count()) {
      dialogs.push((await box.first().textContent()) ?? '');
      await box.first().getByRole('button', { name: 'OK', exact: true }).click();
      continue;
    }
    if (opts.until && (await opts.until())) return { missedId, seenAgainForgotten, types, dialogs };
    if (await w.getByText('Round complete!').isVisible()) return { missedId, seenAgainForgotten, types, dialogs };
    const cont = w.getByTestId('continue');
    if (await cont.isVisible()) {
      await cont.click();
      continue;
    }
    const q = w.getByTestId('question');
    if (!(await q.isVisible()) || (await w.getByTestId('feedback-right').isVisible())) {
      await page.waitForTimeout(150);
      continue;
    }
    // the question can disappear between the visibility check and the read (round just ended)
    const qtype = (await q.getAttribute('data-qtype', { timeout: 1500 }).catch(() => null)) ?? '';
    if (!qtype) continue;
    const cardId = (await q.getAttribute('data-card', { timeout: 1500 }).catch(() => null)) ?? '';
    types.push(qtype);
    if (missedId && cardId === missedId && (await w.getByTestId('forgotten').isVisible())) seenAgainForgotten = true;
    const term = cardId ? termOf(cardId) : '';
    if (qtype === 'mc') {
      if (await w.getByTestId('show-options').isVisible()) await w.getByTestId('show-options').click();
      await w.getByTestId('option').filter({ hasText: new RegExp(`^\\d${escapeRe(term)}$`) }).click();
    } else if (qtype === 'tf') {
      const shown = ((await w.getByTestId('tf-shown').textContent()) ?? '').replace(/^→\s*/, '').trim();
      await w.getByTestId(shown === term ? 'tf-true' : 'tf-false').click();
    } else if (qtype === 'type') {
      const input = w.getByTestId('answer');
      if (opts.missFirstTyped && !missedId) {
        missedId = cardId;
        await input.fill('zzz wrong');
        await input.press('Enter');
        await expect(w.getByTestId('feedback-wrong')).toBeVisible();
        continue;
      }
      await input.fill(term);
      await input.press('Enter');
    } else if (qtype === 'flip') {
      await w.getByTestId('flip').click();
      await w.getByTestId('flip-got').click();
    } else if (qtype === 'match') {
      for (const t of await w.getByTestId('match-term').all()) {
        const id = await t.getAttribute('data-card');
        // a level-up box can pop up mid-question (Endless starts the next round at once)
        const pop = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'OK', exact: true }) });
        while (await pop.count()) {
          dialogs.push((await pop.first().textContent()) ?? '');
          await pop.first().getByRole('button', { name: 'OK', exact: true }).click();
        }
        if ((await t.getAttribute('disabled')) !== null || !(await t.isVisible())) continue;
        await t.click();
        await w.locator(`[data-testid="match-prompt"][data-card="${id}"]`).click();
      }
    } else {
      await page.waitForTimeout(150);
      continue;
    }
    // wait for this question to be answered and the next one to appear
    await page.waitForTimeout(950);
  }
  throw new Error('Learn round did not finish');
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function noHorizontalScroll(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

/** Write straight into the app's IndexedDB rewards record (to set up hearts for a test). */
export async function setRewards(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(async (p) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('allens-study-hub');
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('rewards', 'readwrite');
        const store = tx.objectStore('rewards');
        const g = store.get('me');
        g.onsuccess = () => {
          const base = g.result ?? {
            key: 'me', xpTotal: 0, coins: 0, hearts: 15, heartsUpdatedAt: Date.now(), superHearts: 0, hints: 0, streak: 0, bestStreak: 0,
            streakDays: [], frozenDays: [], dayCounts: {}, freezes: 0, repairs: 0, speedRunBest: {}, updatedAt: 0,
          };
          store.put({ ...base, ...p, heartsUpdatedAt: Date.now(), updatedAt: Date.now() });
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }, patch);
}

export const DEFONLY = 'tests/fixtures/definition_only.reviewpack.json';

/** Write one setting straight into IndexedDB (then reload so the app reads it). */
export async function setSettingDb(page: Page, key: string, value: unknown): Promise<void> {
  await page.evaluate(
    async ([k, v]) => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('allens-study-hub');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('settings', 'readwrite');
          tx.objectStore('settings').put({ key: k, value: v, updatedAt: Date.now() });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    [key, value] as [string, unknown],
  );
}

/** Turn "Keep it simple" off (coins, hearts, shop, quests, trophies come back). */
export async function fullMode(page: Page): Promise<void> {
  await setSettingDb(page, 'simple', false);
  await page.reload();
  await expect(page.getByRole('toolbar', { name: 'Taskbar' })).toBeVisible();
  await expect(page.locator('.win[data-app="today"]')).toBeVisible();
}
