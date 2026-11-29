import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const MINI = 'tests/fixtures/mini.reviewpack.json';
export const TSV = 'tests/fixtures/quizlet.tsv';

interface FixtureCard {
  term: string;
  prompt: string;
  lesson: string;
}
export const pack: { id: string; title: string; cards: FixtureCard[] } = JSON.parse(readFileSync(MINI, 'utf8'));
export const answerFor = (prompt: string): string => {
  const c = pack.cards.find((x) => x.prompt === prompt.trim());
  if (!c) throw new Error(`unknown prompt: ${prompt}`);
  return c.term;
};

/** No Web Share in tests: backups always download. */
export async function noShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
}

export async function importFile(page: Page, file: string): Promise<void> {
  await page.goto('#/import');
  await page.getByTestId('file-input').setInputFiles(file);
}

export async function importMini(page: Page): Promise<void> {
  await importFile(page, MINI);
  await page.getByRole('button', { name: 'Save pack' }).click();
  await expect(page.getByRole('heading', { name: pack.title })).toBeVisible();
}

export async function noHorizontalScroll(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

/**
 * Plays a Learn round using the fixture's known answers.
 * `missPrompt`: the first typed question gets a deliberate wrong answer; returns its prompt.
 */
export async function playLearn(page: Page, opts: { miss?: boolean } = {}): Promise<{ missed?: string; seenAgain: boolean }> {
  let missed: string | undefined;
  let seenAgain = false;
  for (let step = 0; step < 80; step++) {
    if (await page.getByText('Nice work!').isVisible()) return { missed, seenAgain };
    const cont = page.getByTestId('continue');
    if (await cont.isVisible()) {
      await cont.click();
      continue;
    }
    const prompt = page.getByTestId('prompt');
    if (!(await prompt.isVisible())) {
      await page.waitForTimeout(150);
      continue;
    }
    const text = (await prompt.textContent()) ?? '';
    const opts2 = page.locator('[data-testid="option"]:not([disabled])');
    const input = page.getByTestId('answer');
    if ((await opts2.count()) > 0) {
      await opts2.filter({ hasText: new RegExp(`^\\d${escape(answerFor(text))}$`) }).click();
      await page.waitForTimeout(900);
    } else if (await input.isVisible()) {
      if (opts.miss && !missed) {
        missed = text;
        await input.fill('zzz wrong');
        await input.press('Enter');
        await expect(page.getByTestId('feedback-wrong')).toBeVisible();
      } else {
        if (missed && text === missed) seenAgain = true;
        await input.fill(answerFor(text));
        await input.press('Enter');
        await page.waitForTimeout(900);
      }
    } else {
      await page.waitForTimeout(150);
    }
  }
  throw new Error('Learn round did not finish');
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
