// 11. Screenshots of every main window (light/dark × phone/laptop come from the projects),
// using the real samples/*.reviewpack.json when present, otherwise the mini fixture.
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { MINI, fullMode, minimizeAll, boot, importFiles, isPhone, noHorizontalScroll, playRound, studyMenu, win } from './helpers';

const samples = existsSync('samples') ? readdirSync('samples').filter((f) => f.endsWith('.reviewpack.json')) : [];
const files = samples.length ? samples.map((f) => `samples/${f}`) : [MINI];

async function shot(page: Page, project: string, name: string): Promise<void> {
  await page.waitForTimeout(200);
  await noHorizontalScroll(page);
  await page.screenshot({ path: `test-results/screens/${project}-${name}.png` });
}

test(`screenshots (${samples.length ? 'real samples' : 'mini fixture'})`, async ({ page }, info) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const p = info.project.name;
  await boot(page);
  await shot(page, p, '01-desktop-today');
  await importFiles(page, files);
  // every imported pack opens in a Document window
  await studyMenu(page, 'My Library');
  const lib = win(page, 'library');
  await shot(page, p, '02-library');
  const rows = lib.locator('[data-testid^="item-"]');
  const n = await rows.count();
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    if (isPhone(page)) await row.click();
    else await row.dblclick();
    const doc = win(page, 'document');
    await expect(doc.locator('.rv-h1').first()).toBeVisible();
    await noHorizontalScroll(page);
    if (i === 0) await shot(page, p, '03-document');
    await doc.getByRole('button', { name: 'Close' }).click();
    await studyMenu(page, 'My Library');
  }
  // a Learn round on the first pack (question + round complete)
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  // the mini fixture has no green words, and playRound answers with terms
  if (!samples.length) await w.getByTestId('cardstyle-term').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  await shot(page, p, '04-learn-question');
  if (!samples.length) {
    await playRound(page, { missFirstTyped: true });
    await shot(page, p, '05-learn-complete');
  }
  await studyMenu(page, 'Timer');
  await shot(page, p, '06-timer');
  await studyMenu(page, 'Today');
  await shot(page, p, '07-today');
  // v3 screens (Trophies is hidden by Keep it simple)
  await fullMode(page);
  await studyMenu(page, 'Trophies');
  await expect(win(page, 'trophy').getByTestId('level')).toBeVisible();
  await shot(page, p, '09-trophies');
  await studyMenu(page, 'My Library');
  await win(page, 'library').locator('[data-testid^="item-"]').first().dblclick();
  await win(page, 'document').getByTestId('doc-edit').click();
  await win(page, 'quickadd').getByTestId('view-advanced').click();
  await expect(win(page, 'quickadd').getByTestId('studio')).toBeVisible();
  await shot(page, p, '10-studio');
  await studyMenu(page, 'Help');
  await shot(page, p, '11-help');
  // the desktop with everything minimized
  await minimizeAll(page);
  await shot(page, p, '08-desktop');
});
