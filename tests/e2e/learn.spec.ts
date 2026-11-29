import { expect, test } from '@playwright/test';
import { MINI, isPhone, boot, fullMode, importFiles, pack, playRound, setRewards, studyMenu, win } from './helpers';

async function startLearn(page: import('@playwright/test').Page, style: 'mixed' | 'mc' | 'type' | 'flash' = 'mixed', oneLesson = false): Promise<void> {
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await w.getByTestId('cardstyle-term').check();
  await w.getByTestId(`style-${style}`).check();
  if (oneLesson) await w.getByLabel('One lesson:').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
}

test('4. Learn (Mixed): finish a round with one miss; Forgotten returns; hearts, XP, coins; complete screen; switch styles', async ({ page }) => {
  await boot(page);
  await fullMode(page);
  await importFiles(page, [MINI]);
  await startLearn(page, 'mixed', true);
  const w = win(page, 'learn');
  await expect(w.getByTestId('hearts')).toContainText('15');
  const r = await playRound(page, { missFirstTyped: true });
  expect(r.missedId).toBeTruthy();
  expect(r.seenAgainForgotten).toBe(true);
  expect(r.types).toContain('type');
  expect(r.types.some((t) => t === 'mc' || t === 'tf')).toBe(true);
  // round complete: XP and mastery growth
  await expect(w.getByText('Round complete!')).toBeVisible();
  await expect(w.getByTestId('round-xp')).toContainText(/\+\d+ XP/);
  await expect(w.getByTestId('round-mastery')).toContainText(/\d+% ▲ \+\d+%/);
  await expect(w).toContainText('Forgotten this round');
  // hearts −1 and coins earned (shown in the Shop)
  await studyMenu(page, 'Shop');
  await expect(win(page, 'shop').getByTestId('shop-coins')).not.toHaveText(/ 0$/);
  await win(page, 'shop').getByRole('button', { name: 'Close' }).click();
  // the tray hides hearts on narrow phones; the next round's status strip is checked below either way
  if (!isPhone(page)) await expect(page.getByTestId('tray-hearts')).toContainText('14');

  // another round: switch ⚙ answer styles mid-round and check the question types change
  await w.getByTestId('another-round').click();
  await expect(w.getByTestId('question')).toBeVisible();
  await expect(w.getByTestId('hearts')).toContainText('14');
  await w.getByTestId('gear').click();
  await page.getByTestId('gear-type').click();
  await expect(w.getByTestId('question')).toHaveAttribute('data-qtype', 'type');
  await w.getByTestId('gear').click();
  await page.getByTestId('gear-mc').click();
  await expect(w.getByTestId('question')).toHaveAttribute('data-qtype', 'mc');
});

test('5. out of hearts: dialog, break timer in the tray, Flashcards-only still works', async ({ page }) => {
  await boot(page);
  await fullMode(page);
  await importFiles(page, [MINI]);
  await setRewards(page, { hearts: 1, superHearts: 0 });
  await page.reload();
  await startLearn(page, 'type');
  const w = win(page, 'learn');
  await expect(w.getByTestId('hearts')).toContainText('1');
  await w.getByTestId('answer').fill('definitely wrong');
  await w.getByTestId('answer').press('Enter');
  const box = page.getByRole('dialog', { name: 'Out of hearts' });
  await expect(box).toContainText('Out of hearts — take a 10-minute break.');
  await box.getByRole('button', { name: 'Start break timer' }).click();
  await expect(page.getByTestId('tray-timer').locator('.dot--break')).toBeVisible();
  // the break window shows a suggestion
  await expect(win(page, 'breaktip')).toContainText('Break time');
  // practice continues with flashcards
  await page.getByTestId('task-learn').click();
  await w.getByTestId('continue').click();
  await expect(w.getByTestId('question')).toHaveAttribute('data-qtype', 'flip');
  await w.getByTestId('flip').click();
  await w.getByTestId('flip-got').click();
  await expect(w.getByTestId('feedback-right')).toBeVisible();
});
