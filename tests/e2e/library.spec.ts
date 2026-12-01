import { expect, test } from '@playwright/test';
import { MINI, playRound, boot, docxFile, importFiles, isPhone, itemMenu, newFolder, openDesktop, pack, studyMenu, win } from './helpers';

test('1. fresh app: desktop with 6 icons, taskbar, tray clock, Today opens', async ({ page }) => {
  await boot(page);
  const icons = page.locator('.dicon');
  await expect(icons.first()).toBeVisible();
  expect(await icons.count()).toBe(6);
  await expect(page.getByTestId('tray-clock')).toBeVisible().catch(async () => {
    // the clock hides on narrow phones to save room; it must still exist
    expect(await page.getByTestId('tray-clock').count()).toBe(1);
  });
  await expect(win(page, 'today')).toBeVisible();
  await expect(win(page, 'today')).toContainText('Make your own reviewer');
});

test('2–3. import into a folder, open the docx, then manage the Library', async ({ page }) => {
  await boot(page);
  await openDesktop(page, 'library');
  const lib = win(page, 'library');
  await expect(lib).toBeVisible();
  await newFolder(page, 'Science');

  // 2. import the review pack and a generated .docx into "Science"
  await importFiles(page, [MINI, await docxFile()], 'Science');
  await expect(lib).toBeVisible();
  await expect(lib.getByTestId(`item-${pack.title}`)).toBeVisible();
  await expect(lib.getByTestId('item-PKLP Term Reviewer')).toBeVisible();
  await expect(lib).toContainText('Science');

  // double-click the docx → Document window with headings, a defs table and an image
  if (isPhone(page)) await lib.getByTestId('item-PKLP Term Reviewer').click();
  else await lib.getByTestId('item-PKLP Term Reviewer').dblclick();
  const doc = win(page, 'document');
  await expect(doc).toBeVisible();
  await expect(doc.locator('.rv-h1').first()).toHaveText('Aralin 1: Ang Wika');
  await expect(doc.locator('.rv-defs .rv-def')).toHaveCount(2);
  await expect(doc.locator('img.rv-img')).toHaveCount(1);
  await doc.getByRole('button', { name: 'Close' }).click();

  // 3. rename the folder (F2 on laptop, menu on phone)
  if (!isPhone(page)) await lib.getByRole('treeitem', { name: 'Library' }).click();
  else await lib.getByRole('button', { name: 'Library', exact: true }).click();
  const folder = lib.getByTestId('item-Science');
  await expect(folder).toBeVisible();
  if (isPhone(page)) {
    await itemMenu(page, folder);
    await page.getByRole('menuitem', { name: /^Rename/ }).click();
  } else {
    await folder.click();
    await page.keyboard.press('F2');
  }
  const input = lib.getByLabel('New name');
  await input.fill('Science 10');
  await input.press('Enter');
  await expect(lib.getByTestId('item-Science 10')).toBeVisible();

  // move the pack (now inside the folder) back to the Library root, then into the folder again
  if (isPhone(page)) await lib.getByTestId('item-Science 10').click();
  else await lib.getByTestId('item-Science 10').dblclick();
  const packRow = lib.getByTestId(`item-${pack.title}`);
  await itemMenu(page, packRow);
  await page.getByRole('menuitem', { name: /^Move to/ }).click();
  const picker = page.getByRole('dialog', { name: /Move .* to…/ });
  await picker.getByRole('treeitem', { name: 'Library' }).click();
  await picker.getByRole('button', { name: 'OK' }).click();
  await expect(packRow).toHaveCount(0);

  // properties: exam date + rename a lesson
  if (isPhone(page)) await lib.getByRole('button', { name: 'Library', exact: true }).click();
  else await lib.getByRole('treeitem', { name: 'Library' }).click();
  await itemMenu(page, lib.getByTestId(`item-${pack.title}`));
  await page.getByTestId('menu-properties').click();
  const props = win(page, 'properties');
  await props.getByRole('tab', { name: 'Exam' }).click();
  await props.getByTestId('exam-date').fill('2026-12-20');
  await props.getByRole('tab', { name: 'Lessons' }).click();
  await props.getByTestId('lesson-L2').getByRole('button', { name: 'Rename' }).click();
  const rn = page.getByRole('dialog', { name: 'Rename lesson' });
  await rn.getByLabel('Lesson name:').fill('Panitikan');
  await rn.getByRole('button', { name: 'OK' }).click();
  await expect(props.getByTestId('lesson-L2')).toContainText('Panitikan');
  await props.getByRole('button', { name: 'OK' }).click();
  await expect(lib.getByTestId(`item-${pack.title}`)).toContainText('2026-12-20');

  // delete → Recycle Bin → restore → delete again → empty bin → gone
  const del = async () => {
    await itemMenu(page, lib.getByTestId(`item-${pack.title}`));
    await page.getByTestId('menu-delete').click();
    const box = page.getByRole('dialog', { name: 'Confirm Delete' });
    await expect(box).toContainText(`Move '${pack.title}' to the Recycle Bin?`);
    await box.getByRole('button', { name: 'Yes' }).click();
    await expect(lib.getByTestId(`item-${pack.title}`)).toHaveCount(0);
  };
  await del();
  await studyMenu(page, 'My Library');
  await studyMenu(page, 'Recycle Bin');
  const bin = win(page, 'bin');
  await expect(bin.getByTestId(`bin-${pack.title}`)).toBeVisible();
  await bin.getByTestId(`bin-${pack.title}`).click();
  await bin.getByRole('button', { name: 'Restore' }).click();
  await expect(bin.getByTestId(`bin-${pack.title}`)).toHaveCount(0);
  await studyMenu(page, 'My Library');
  await expect(lib.getByTestId(`item-${pack.title}`)).toBeVisible();
  await del();
  await studyMenu(page, 'Recycle Bin');
  await bin.getByTestId('empty-bin').click();
  await page.getByRole('dialog', { name: 'Empty Recycle Bin' }).getByRole('button', { name: 'Empty' }).click();
  await expect(bin).toContainText('The Recycle Bin is empty.');
  await studyMenu(page, 'Search');
  await win(page, 'search').getByTestId('search-input').fill('Katipunan');
  await expect(win(page, 'search')).toContainText('No results.');
});

test('7. Blurt and Cover: misses make cards due', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  // learn lesson 1 first, so blurt gaps on studied cards come back as due cards
  await studyMenu(page, 'Learn…');
  const lw = win(page, 'learn');
  await lw.getByTestId('learn-pack').selectOption(pack.id);
  await lw.getByLabel('One lesson:').check();
  await lw.getByTestId('cardstyle-term').check();
  await lw.getByTestId('learn-start').click();
  await playRound(page);
  await lw.getByRole('button', { name: 'Close' }).last().click();
  // Blurt
  await studyMenu(page, 'Blurt…');
  const b = win(page, 'blurt');
  await b.getByTestId('pick-pack').selectOption(pack.id);
  await b.getByRole('button', { name: 'Start' }).click();
  await b.getByTestId('blurt-text').fill('Katipunan KKK lihim na samahang itinatag upang makamit ang kalayaan mula sa Espanya. Si Bonifacio ang supremo.');
  await b.getByTestId('blurt-check').click();
  const badges = b.getByTestId('fact-badge');
  await expect(badges).toHaveCount(5);
  const before = await badges.first().textContent();
  await badges.first().click();
  expect(await badges.first().textContent()).not.toBe(before);
  await b.getByTestId('blurt-apply').click();
  await expect(b.getByTestId('blurt-saved')).toContainText('now due today');
  await studyMenu(page, 'Today');
  await expect(win(page, 'today')).toContainText('cards from your blurt gaps');

  // Recite: Document window in cover mode → reveal → Missed → card due today
  await studyMenu(page, 'My Library');
  const lib = win(page, 'library');
  await itemMenu(page, lib.getByTestId(`item-${pack.title}`));
  await page.getByRole('menuitem', { name: 'Cover' }).click();
  const doc = win(page, 'document');
  // default side for a pack with terms: the term is covered, the definition is the cue
  const row = doc.locator('.rv-def').filter({ hasText: 'Pulong kung saan nahalal' });
  await expect(row.getByTestId('cover-term')).toBeVisible();
  await expect(row).not.toContainText('Tejeros Convention');
  await row.getByTestId('cover-term').click();
  await expect(row).toContainText('Tejeros Convention (1897)');
  await row.getByRole('button', { name: 'Missed' }).click();
  await expect(doc.getByTestId('recite-counts')).toContainText('1 marked missed');
  await doc.getByTestId('study-this').click();
  await page.getByRole('menuitem', { name: 'Edit cards' }).click();
  const ed = win(page, 'quickadd');
  await ed.getByTestId('feed-toggle').click(); // the table view has the Next review column
  await expect(ed.getByTestId('card-Tejeros Convention (1897)')).toContainText('today');
});

test('8. window manager', async ({ page }) => {
  await boot(page);
  const today = win(page, 'today');
  await expect(today).toBeVisible();
  if (isPhone(page)) {
    // phone: windows open maximized and switch through the taskbar
    const vp = page.viewportSize()!;
    const box = (await today.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(vp.width - 2);
    await studyMenu(page, 'Timer');
    const timer = win(page, 'timer');
    const tb = (await timer.boundingBox())!;
    expect(tb.width).toBeGreaterThanOrEqual(vp.width - 2);
    await page.getByTestId('task-today').click();
    await expect(today).toHaveClass(/is-active/);
    await page.getByTestId('task-timer').click();
    await expect(timer).toHaveClass(/is-active/);
    return;
  }
  // laptop: drag, resize, minimize, restore, maximize, close, session restore
  const title = today.locator('.titlebar');
  const b0 = (await today.boundingBox())!;
  await title.hover({ position: { x: 60, y: 8 } });
  await page.mouse.down();
  await page.mouse.move(b0.x + 160, b0.y + 120, { steps: 5 });
  await page.mouse.up();
  const b1 = (await today.boundingBox())!;
  expect(Math.round(b1.x - b0.x)).toBeGreaterThan(80);
  const grip = today.getByTestId('resize-grip');
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + 5, g.y + 5);
  await page.mouse.down();
  await page.mouse.move(g.x + 85, g.y + 45, { steps: 5 });
  await page.mouse.up();
  const b2 = (await today.boundingBox())!;
  expect(b2.width).toBeGreaterThan(b1.width + 50);
  await today.getByRole('button', { name: 'Minimize' }).click();
  await expect(today).toBeHidden();
  await page.getByTestId('task-today').click();
  await expect(today).toBeVisible();
  await today.getByRole('button', { name: 'Maximize' }).click();
  await expect(today).toHaveClass(/is-max/);
  await today.getByRole('button', { name: 'Restore' }).click();
  await expect(today).not.toHaveClass(/is-max/);
  await studyMenu(page, 'Timer');
  await expect(win(page, 'timer')).toBeVisible();
  await page.waitForTimeout(400); // session is saved after a short debounce
  await page.reload();
  // a clean start: Today (the launcher) is in front, where it was; the Timer waits on the taskbar
  await expect(win(page, 'today')).toBeVisible();
  await expect(win(page, 'timer')).toBeHidden();
  const b3 = (await win(page, 'today').boundingBox())!;
  expect(Math.abs(b3.x - b2.x)).toBeLessThan(3);
  await page.getByTestId('task-timer').click();
  await win(page, 'timer').getByRole('button', { name: 'Close' }).click();
  await expect(win(page, 'timer')).toHaveCount(0);
});
