import { expect, test } from '@playwright/test';
import { boot, studyMenu, win } from './helpers';

test('6. timer: custom 1-min focus → break with a chime; survives reload; Flowtime break rule', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-29T09:00:00') });
  await boot(page);
  await studyMenu(page, 'Timer');
  const t = win(page, 'timer');
  await t.getByTestId('timer-preset').selectOption('custom');
  await t.getByTestId('custom-focus').fill('1');
  await t.getByTestId('custom-short').fill('2');
  await t.getByTestId('custom-apply').click();
  await expect(t.getByTestId('timer-readout')).toHaveText('01:00');
  await page.evaluate(() => (window.__chimes = []));
  await t.getByTestId('timer-start').click();
  await expect(t.getByTestId('timer-phase')).toHaveText('FOCUS');
  await page.clock.runFor(61_000);
  await expect(t.getByTestId('timer-phase')).toHaveText('SHORT BREAK');
  expect(await page.evaluate(() => window.__chimes)).toContain('focusEnd');
  await expect(page.getByTestId('tray-timer').locator('.dot--break')).toBeVisible();
  // the break window suggests something to do; close it
  await expect(win(page, 'breaktip')).toContainText('Break time');
  await win(page, 'breaktip').getByRole('button', { name: 'OK' }).click();

  // reload mid-focus: remaining time is still right
  await t.getByTestId('timer-reset').click();
  await t.getByTestId('timer-start').click();
  await page.clock.runFor(20_000);
  await page.reload();
  await studyMenu(page, 'Timer');
  await expect(win(page, 'timer').getByTestId('timer-readout')).toHaveText(/00:(39|40)/);

  // Flowtime: 30 minutes of work → an 8-minute break
  const t2 = win(page, 'timer');
  await t2.getByTestId('timer-preset').selectOption('flow');
  await t2.getByTestId('timer-start').click();
  await page.clock.runFor(30 * 60_000);
  await expect(t2.getByTestId('timer-readout')).toHaveText('30:00');
  await t2.getByTestId('timer-break').click();
  await expect(t2.getByTestId('timer-phase')).toHaveText('BREAK');
  await expect(t2.getByTestId('timer-readout')).toHaveText(/0(8:00|7:59)/);
  await win(page, 'breaktip').getByRole('button', { name: 'OK' }).click();
  await t2.getByRole('tab', { name: 'Stats' }).click();
  await expect(t2).toContainText(/Today: \d+ of 100 focus minutes/);
});
