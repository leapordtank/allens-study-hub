// Screenshots of the main screens in every theme (for a human look), plus the real sample if present.
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { importMini, noHorizontalScroll, pack } from './helpers';

const THEMES = [
  ['toon', 'Toon'],
  ['toon-night', 'Toon Night'],
  ['arcana', 'Arcana'],
  ['plain', 'Plain'],
] as const;

async function setTheme(page: Page, name: string): Promise<void> {
  await page.goto('#/settings');
  await page.locator('.themetile', { hasText: name }).first().click();
  await page.waitForTimeout(150);
}

async function shoot(page: Page, project: string, theme: string, screen: string): Promise<void> {
  await page.waitForTimeout(250);
  await noHorizontalScroll(page);
  await page.screenshot({ path: `test-results/screens/${project}-${theme}-${screen}.png`, fullPage: false });
}

test('every theme: Today, Learn, Reviewer, Blurt', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await importMini(page);
  for (const [id, name] of THEMES) {
    await setTheme(page, name);
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await page.goto('#/today');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await shoot(page, info.project.name, id, 'today');
    await page.goto(`#/learn/${pack.id}/L1?mode=new&go=1`);
    await expect(page.getByTestId('prompt')).toBeVisible();
    await shoot(page, info.project.name, id, 'learn');
    await page.goto(`#/pack/${pack.id}`);
    await expect(page.getByText('Key terms:').first()).toBeVisible();
    await shoot(page, info.project.name, id, 'reviewer');
    await page.goto(`#/blurt/${pack.id}/L1`);
    await expect(page.getByTestId('blurt-text')).toBeVisible();
    await shoot(page, info.project.name, id, 'blurt');
  }
});

const samples = existsSync('samples') ? readdirSync('samples').filter((f) => f.endsWith('.reviewpack.json')) : [];

test(`reviewer at 360 px: ${samples.length ? 'real sample' : 'mini fixture'}`, async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('#/import');
  await page.getByTestId('file-input').setInputFiles(samples.length ? `samples/${samples[0]}` : 'tests/fixtures/mini.reviewpack.json');
  await page.getByRole('button', { name: /Save pack/ }).click();
  await expect(page.getByRole('tab', { name: 'Reviewer' })).toBeVisible();
  const url = page.url();
  for (const [id, name] of THEMES) {
    await setTheme(page, name);
    await page.goto(url);
    await expect(page.getByText('Key terms:').first()).toBeVisible();
    await page.waitForTimeout(300);
    await noHorizontalScroll(page);
    await page.screenshot({ path: `test-results/screens/360-${info.project.name}-${id}-reviewer.png`, fullPage: true });
  }
});
