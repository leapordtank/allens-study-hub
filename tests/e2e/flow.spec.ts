import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { TSV, importFile, importMini, noHorizontalScroll, noShare, pack, playLearn } from './helpers';

test.describe.configure({ mode: 'serial' });

test('import → learn → blurt → recite → tsv → backup → restore → offline', async ({ browser }, info) => {
  const ctxOpts = info.project.use;
  const ctx = await browser.newContext({ ...ctxOpts, acceptDownloads: true });
  const page = await ctx.newPage();
  await noShare(page);

  // 1. fresh app → import → Library → Today shows a first-pass plan
  await page.goto('./');
  await expect(page.getByText('Import a .reviewpack.json, .docx or Quizlet .tsv to start.')).toBeVisible();
  await importMini(page);
  await page.goto('#/library');
  await expect(page.getByText(pack.title)).toBeVisible();
  await expect(page.getByText('8 cards')).toBeVisible();
  await page.goto('#/today');
  await expect(page.getByText('First pass: read & recite').first()).toBeVisible();
  await expect(page.getByText('Learn 4 new cards').first()).toBeVisible();
  await noHorizontalScroll(page);

  // 2. Learn lesson 1: MC then typed, with one deliberate miss that must come back
  await page.getByRole('link', { name: /Start Learn 4 new cards for Aralin 1/ }).click();
  const r = await playLearn(page, { miss: true });
  expect(r.missed).toBeTruthy();
  expect(r.seenAgain).toBe(true);
  await expect(page.getByText('Nice work!')).toBeVisible();
  await expect(page.getByText('Needed the most tries')).toBeVisible();
  await page.goto(`#/pack/${pack.id}?tab=cards`);
  await expect(page.getByText('Box 1').first()).toBeVisible();
  await expect(page.getByText('due tomorrow').first()).toBeVisible();

  // 3. Blurt: partial recall → toggle a badge → apply → gaps due
  await page.goto(`#/blurt/${pack.id}/L1`);
  await page
    .getByTestId('blurt-text')
    .fill('Katipunan KKK lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya. Si Bonifacio ang supremo.');
  await page.getByTestId('blurt-check').click();
  const badges = page.getByTestId('fact-badge');
  await expect(badges.first()).toBeVisible();
  expect(await badges.count()).toBe(5);
  const first = badges.first();
  const before = await first.textContent();
  await first.click();
  expect(await first.textContent()).not.toBe(before);
  await first.click();
  await first.click(); // full cycle back
  expect(await first.textContent()).toBe(before);
  await page.getByTestId('blurt-apply').click();
  await expect(page.getByText(/now due today/)).toBeVisible();
  await page.goto('#/today');
  await expect(page.getByText(/cards from your blurt gaps/)).toBeVisible();

  // 4. Recite: reveal a definition, mark Missed → linked card due today
  await page.goto(`#/recite/${pack.id}/L1`);
  await page.getByRole('button', { name: 'Reveal definition of Katipunan (KKK)' }).click();
  await expect(page.getByText(/Lihim na samahang itinatag/)).toBeVisible();
  await page.getByRole('button', { name: 'Missed' }).first().click();
  await expect(page.getByText('✗ Missed')).toBeVisible();
  await page.goto(`#/pack/${pack.id}?tab=cards`);
  const row = page.locator('.cardrow', { hasText: 'Katipunan (KKK)' });
  await expect(row).toContainText('due today');

  // 5. TSV into the existing pack with auto-assign
  await importFile(page, TSV);
  await expect(page.getByText('Import flashcards')).toBeVisible();
  await expect(page.getByLabel('Lesson for Emilio Aguinaldo')).toHaveValue('L1');
  await expect(page.getByLabel('Lesson for Alamat')).toHaveValue('L2');
  await page.getByRole('button', { name: 'Save cards' }).click();
  await page.goto('#/library');
  await expect(page.getByText('11 cards')).toBeVisible();

  // 6. Export → fresh device (cleared site data) → import → progress restored
  await page.goto('#/settings');
  const dl = page.waitForEvent('download');
  await page.getByTestId('export-all').click();
  const file = await (await dl).path();
  const backupJson = readFileSync(file!, 'utf8');
  expect(JSON.parse(backupJson).format).toBe('reviewhub-backup');
  await ctx.close();

  const ctx2 = await browser.newContext({ ...ctxOpts });
  const p2 = await ctx2.newPage();
  await p2.goto('./');
  await expect(p2.getByText('Import a .reviewpack.json, .docx or Quizlet .tsv to start.')).toBeVisible();
  await p2.goto('#/import');
  await p2.getByTestId('file-input').setInputFiles({ name: 'studyhub-backup.json', mimeType: 'application/json', buffer: Buffer.from(backupJson) });
  await p2.getByRole('button', { name: 'Merge into this device' }).click();
  await expect(p2.getByText(/added 1 pack/)).toBeVisible();
  await p2.goto(`#/pack/${pack.id}?tab=cards`);
  await expect(p2.locator('.cardrow', { hasText: 'Katipunan (KKK)' })).toContainText('due today');
  await expect(p2.getByText('Box 1').first()).toBeVisible();

  // 7. Offline: once the service worker is ready, the app and data still work
  await p2.goto('./');
  await p2.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p2.reload();
  await expect.poll(() => p2.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await ctx2.setOffline(true);
  await p2.reload();
  await expect(p2.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(p2.getByText(pack.title).first()).toBeVisible();
  await p2.goto(`#/pack/${pack.id}`);
  await expect(p2.getByText('Key terms:').first()).toBeVisible();
  await ctx2.close();
});
