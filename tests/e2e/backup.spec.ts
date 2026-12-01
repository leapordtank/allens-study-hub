import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { MINI, boot, fullMode, importFiles, isPhone, newFolder, noShare, openDesktop, pack, playRound, studyMenu, win } from './helpers';

test('9–10. backup → clear site data → import restores everything; then works offline', async ({ browser }, info) => {
  const ctx = await browser.newContext({ ...info.project.use, acceptDownloads: true });
  const page = await ctx.newPage();
  await noShare(page);
  await boot(page);
  await openDesktop(page, 'library');
  await newFolder(page, 'Filipino');
  await importFiles(page, [MINI], 'Filipino');
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await w.getByTestId('cardstyle-term').check();
  await w.getByTestId('learn-start').click();
  await playRound(page);
  // a focus-log entry
  await studyMenu(page, 'Timer');
  const t = win(page, 'timer');
  await t.getByTestId('timer-start').click();
  await page.waitForTimeout(1200);
  await t.getByTestId('timer-skip').click();
  // export everything
  await studyMenu(page, 'Backup & Sync…');
  const dl = page.waitForEvent('download');
  await win(page, 'backup').getByTestId('export-all').click();
  const json = readFileSync((await (await dl).path())!, 'utf8');
  const parsed = JSON.parse(json);
  expect(parsed.format).toBe('reviewhub-backup');
  expect(parsed.focusLog.length).toBeGreaterThan(0);
  const xp = parsed.rewards[0].xpTotal;
  expect(xp).toBeGreaterThan(0);
  await ctx.close();

  // "cleared site data" = a brand-new browser profile
  const ctx2 = await browser.newContext({ ...info.project.use });
  const p2 = await ctx2.newPage();
  await boot(p2);
  await studyMenu(p2, 'Import files…');
  const imp = win(p2, 'import');
  await imp.getByTestId('file-input').setInputFiles({ name: 'studyhub-backup.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await imp.getByRole('button', { name: 'Merge into this device' }).click();
  await expect(imp).toContainText(/added \d+ library items?/i);
  await imp.getByRole('button', { name: 'OK' }).click();
  await studyMenu(p2, 'My Library');
  const lib = win(p2, 'library');
  await expect(lib.getByTestId('item-Filipino')).toBeVisible();
  if (isPhone(p2)) await lib.getByTestId('item-Filipino').click();
  else await lib.getByTestId('item-Filipino').dblclick();
  await expect(lib.getByTestId(`item-${pack.title}`)).toContainText(/[1-9]\d*%/);
  await fullMode(p2); // the Shop is hidden by Keep it simple
  await studyMenu(p2, 'Shop');
  await expect(win(p2, 'shop')).toContainText(`XP: ${xp}`);
  await studyMenu(p2, 'Timer');
  await win(p2, 'timer').getByRole('tab', { name: 'Stats' }).click();
  await expect(win(p2, 'timer')).toContainText('Not chosen');

  // 10. offline: once the service worker is ready, reload offline — everything still works
  await p2.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p2.reload();
  await expect.poll(() => p2.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await ctx2.setOffline(true);
  await p2.reload();
  await expect(p2.getByRole('toolbar', { name: 'Taskbar' })).toBeVisible();
  await studyMenu(p2, 'My Library');
  await expect(win(p2, 'library')).toBeVisible();
  await studyMenu(p2, 'Search');
  await win(p2, 'search').getByTestId('search-input').fill('senor santo nino');
  await expect(win(p2, 'search').getByTestId('search-hit').first()).toBeVisible();
  await ctx2.close();
});
