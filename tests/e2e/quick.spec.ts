// Editor: from an empty app to a Learn question in a few actions.
import { expect, test } from '@playwright/test';
import { boot, isPhone, noHorizontalScroll, studyMenu, win } from './helpers';

const NOTES = ['ARALIN 1: ANG KATIPUNAN', 'Katipunan: lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya', 'Tanaga – maikling tula na may apat na taludtod at pitong pantig bawat taludtod', 'Epiko – mahabang tulang pasalaysay tungkol sa kabayanihan ng pangunahing tauhan'].join('\n');

test('Editor: paste, hide a word, Study now → a definition question with a hidden word (≤ 6 actions)', async ({ page }) => {
  await boot(page);
  await studyMenu(page, 'Editor'); // action 1 (+ opening the menu)
  const q = win(page, 'quickadd');
  await expect(q.getByTestId('quick-paste-screen')).toBeVisible();
  await q.getByTestId('quick-paste').fill(NOTES); // 2
  await expect(q.getByTestId('quick-summary')).toContainText('3 definitions');
  await expect(q.getByTestId('quick-summary')).toContainText('1 lesson');
  await q.getByTestId('quick-create').click(); // 3
  await q.getByTestId('view-list').click(); // the list view (the Word-style page is the default)
  await expect(q.getByTestId('quick-list')).toBeVisible();
  await expect(q.getByTestId('qrow-def')).toHaveCount(3);
  // select the word "1892" with the keyboard-free API, then press the bubble
  const text = q.locator('[data-row]').first();
  await text.evaluate((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = w.nextNode())) {
      const i = (n.textContent ?? '').indexOf('itinatag');
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 8);
        const s = window.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
        el.closest('.quick-list')!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return;
      }
    }
    throw new Error('no 1892');
  });
  await q.getByTestId('quick-hide').click(); // 4
  await expect(q.locator('mark.hl').filter({ hasText: 'itinatag' }).first()).toBeVisible();
  if (!isPhone(page)) await expect(q.getByTestId('preview-learn').locator('.blank').first()).toBeVisible(); // (on a phone the preview is inside a closed 'How it looks')
  await expect(q.getByTestId('quick-status')).toHaveText('Saved ✓', { timeout: 8000 });
  await q.getByTestId('quick-study').click(); // 5
  const l = win(page, 'learn');
  await expect(l.getByTestId('question')).toBeVisible();
  await expect(l.getByTestId('def-passage').locator('.blank').first()).toBeVisible();
  await noHorizontalScroll(page);
  if (isPhone(page)) await page.screenshot({ path: `test-results/screens/${test.info().project.name}-15-quick-learn.png` });
});

test('Editor: screenshots of the editor', async ({ page }) => {
  await boot(page);
  await studyMenu(page, 'Editor');
  const q = win(page, 'quickadd');
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-16-quick-paste.png` });
  await q.getByTestId('quick-paste').fill(NOTES);
  await q.getByTestId('quick-create').click();
  await q.getByTestId('view-list').click();
  await expect(q.getByTestId('quick-list')).toBeVisible();
  await q.getByTestId('qrow-def').first().click();
  await expect(q.getByTestId('quick-toolbar-ok').or(q.getByTestId('quick-study'))).toBeVisible();
  await expect(q.getByTestId('quick-study')).toBeInViewport();
  await noHorizontalScroll(page);
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-17-quick-edit.png` });
});

test('Word-style page: type a definition, add a green word, Study now', async ({ page }) => {
  test.skip(isPhone(page), 'typing in the page is checked on laptop');
  await boot(page);
  await studyMenu(page, 'Editor');
  const q = win(page, 'quickadd');
  await q.getByTestId('quick-paste').fill(NOTES);
  await q.getByTestId('quick-create').click();
  const ed = q.getByTestId('write-editor');
  await expect(ed).toBeVisible();
  await expect(ed.locator('p b').first()).toHaveText('Katipunan');
  await ed.evaluate((el) => {
    const p = document.createElement('p');
    p.innerHTML = '<b>Dalit</b> – tulang pumupuri sa Diyos at <mark class="hl">kabanalan</mark>';
    el.appendChild(p);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(q.getByTestId('quick-status')).toHaveText('Saved ✓', { timeout: 8000 });
  await q.getByTestId('view-list').click();
  await expect(q.getByTestId('qrow-def')).toHaveCount(4);
  await expect(q.locator('mark.hl').filter({ hasText: 'kabanalan' }).first()).toBeVisible();
});

test('Editor: open a PowerPoint file and get lessons and definitions', async ({ page }) => {
  await boot(page);
  await studyMenu(page, 'Editor');
  const q = win(page, 'quickadd');
  const JSZip = (await import('jszip')).default;
  const z = new JSZip();
  z.file('ppt/slides/slide1.xml', '<p:sld><a:p><a:r><a:t>Ang Katipunan</a:t></a:r></a:p><a:p><a:r><a:t>Katipunan - lihim na samahang itinatag noong 1892</a:t></a:r></a:p><a:p><a:r><a:t>Tanaga - maikling tula na may apat na taludtod</a:t></a:r></a:p></p:sld>');
  const buffer = Buffer.from(await z.generateAsync({ type: 'uint8array' }));
  await q.getByTestId('quick-file').setInputFiles({ name: 'klase.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer });
  await expect(q.getByTestId('quick-summary')).toContainText('2 definitions');
  await expect(q.getByTestId('quick-summary')).toContainText('1 lesson');
  await q.getByTestId('quick-create').click();
  await expect(q.getByTestId('write-editor').locator('p b').first()).toHaveText('Katipunan');
});

test('QA: start with a blank page; Cards tab matches the Page (same green words); no duplicate Editor button', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await studyMenu(page, 'Editor');
  const q = win(page, 'quickadd');
  await q.getByTestId('quick-blank').click();
  await expect(q.getByTestId('write-editor')).toBeVisible();
  await page.keyboard.type('Katipunan – lihim na samahang itinatag noong 1892 upang makamit ang kalayaan mula sa Espanya');
  await expect(q.getByTestId('quick-status')).toHaveText('Saved ✓', { timeout: 8000 });
  await expect(q.getByTestId('quick-sum')).toContainText('1 definition');
  await q.getByTestId('view-cards').click();
  await expect(q.locator('.feedcard mark.hl').first()).toBeVisible();
  const cardMarks = await q.locator('.feedcard mark.hl').allInnerTexts();
  expect(cardMarks.length).toBeGreaterThan(0);
  await expect(q.getByRole('button', { name: 'Edit in the Editor' })).toHaveCount(0);
  await expect(q).not.toContainText('Double-click a term or prompt'); // that hint is for the table view only
  await q.getByTestId('view-page').click();
  await expect(q.locator('.write-page mark.hl').first()).toBeVisible(); // the Page shows the same green words (it used to show none)
});

test('Editor: a term with bullets under it is one definition, shown in List and studied as a card', async ({ page }) => {
  await boot(page);
  await studyMenu(page, 'Editor');
  const q = win(page, 'quickadd');
  await q.getByTestId('quick-paste').fill(['ARALIN 1', 'Effective Communication', '• needed for school', '• needed for work'].join('\n'));
  await expect(q.getByTestId('quick-summary')).toContainText('1 definition');
  await q.getByTestId('quick-create').click();
  await q.getByTestId('view-list').click();
  await expect(q.getByTestId('qrow-def')).toHaveCount(1);
  await expect(q.getByTestId('qrow-sub')).toHaveValue('needed for school\nneeded for work');
  await q.getByTestId('view-page').click();
  await expect(q.locator('.write-page ul li')).toHaveCount(2);
});
