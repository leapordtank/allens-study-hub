// v3 features: definition cards, Continue, focus mode, Pack Studio, new pack, exports,
// image zoom, Endless, quests / level-up, offline.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { MINI, boot, importFiles, isPhone, noHorizontalScroll, noShare, pack, playRound, setRewards, studyMenu, win } from './helpers';

/** The mini pack with green words on every D card (2nd and last long word of the definition). */
function hlPack(): Buffer {
  const p = JSON.parse(readFileSync(MINI, 'utf8'));
  for (const c of p.cards) {
    if (c.kind !== 'D') continue;
    const words = (c.prompt as string).split(/\s+/).map((w) => w.replace(/[.,;:()]/g, '')).filter((w) => w.length >= 5);
    c.highlights = [...new Set([words[0], words[words.length - 1]])].filter(Boolean);
  }
  return Buffer.from(JSON.stringify(p));
}

async function dismissDialogs(page: Page): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    const d = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'OK' }) });
    if (!(await d.count())) {
      await page.waitForTimeout(400);
      if (!(await d.count())) break;
    }
    seen.push((await d.first().getAttribute('aria-label')) ?? (await d.first().textContent()) ?? '');
    await d.first().getByRole('button', { name: 'OK' }).click();
  }
  return seen;
}

async function roundsDone(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('allens-study-hub');
        req.onsuccess = () => {
          const g = req.result.transaction('rewards').objectStore('rewards').get('me');
          g.onsuccess = () => {
            req.result.close();
            resolve(Number(g.result?.roundsDone ?? 0));
          };
        };
      }),
  );
}

async function openStudio(page: Page): Promise<ReturnType<typeof win>> {
  await studyMenu(page, 'Pack Studio');
  const s = win(page, 'studio');
  await s.getByRole('option', { name: pack.title }).click();
  await expect(s.getByTestId('studio')).toBeVisible();
  return s;
}

async function readPack(page: Page, id: string): Promise<{ data: { lessons: { blocks: { type: string; text?: string; items?: { term: string; exclude?: string[] }[] }[] }[]; cards: { term: string; highlights?: string[] }[] } }> {
  return page.evaluate(
    (pid) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('allens-study-hub');
        req.onsuccess = () => {
          const g = req.result.transaction('packs').objectStore('packs').get(pid);
          g.onsuccess = () => {
            req.result.close();
            resolve(g.result);
          };
          g.onerror = () => reject(g.error);
        };
      }),
    id,
  );
}

test('v3-1. Definition cards: answers stay hidden, Continue is needed, results per blank', async ({ page }) => {
  await boot(page);
  await importFiles(page, [{ name: 'hl.reviewpack.json', mimeType: 'application/json', buffer: hlPack() }]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await expect(w.getByTestId('cardstyle-definition')).toBeChecked(); // the default
  await w.getByTestId('style-type').check();
  await w.getByTestId('learn-start').click();
  const q = w.getByTestId('question');
  await expect(q).toBeVisible();
  let checked = 0;
  for (let step = 0; step < 30 && checked < 2; step++) {
    await expect(q).toBeVisible();
    if ((await q.getAttribute('data-style')) !== 'definition') {
      // a term card (Q card): answer it and move on
      const id = (await q.getAttribute('data-card')) ?? '';
      await w.getByTestId('answer').first().fill(pack.cards.find((c) => c.id === id)?.term ?? 'x');
      await w.getByRole('button', { name: 'Check' }).click();
      await w.getByTestId('continue').click();
      continue;
    }
    const before = ((await q.innerText()) ?? '').toLowerCase();
    expect(await w.getByTestId('def-passage').locator('.blank').count()).toBeGreaterThan(0);
    if (!checked) await page.screenshot({ path: `test-results/screens/${test.info().project.name}-12-definition-question.png` });
    for (const input of await w.getByTestId('answer').all()) await input.fill('zzz');
    await w.getByRole('button', { name: 'Check' }).click();
    await expect(w.getByTestId('feedback-wrong')).toBeVisible();
    const answers = (await w.getByTestId('blank-results').locator('strong').allInnerTexts()).map((a) => a.toLowerCase());
    expect(answers.length).toBeGreaterThan(0);
    for (const a of answers) expect(before, `answer "${a}" was visible before answering`).not.toContain(a);
    if (!checked) await page.screenshot({ path: `test-results/screens/${test.info().project.name}-13-definition-feedback.png` });
    // no auto-advance: the feedback waits for Continue
    await page.waitForTimeout(2000);
    await expect(w.getByTestId('feedback-wrong')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(w.getByTestId('feedback-wrong')).toBeHidden();
    checked++;
  }
  expect(checked).toBe(2);
});

test('v3-2. Term style: a right answer also waits for Continue', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await w.getByTestId('cardstyle-term').check();
  await w.getByTestId('style-type').check();
  await w.getByTestId('learn-start').click();
  const q = w.getByTestId('question');
  const id = (await q.getAttribute('data-card')) ?? '';
  await w.getByTestId('answer').fill(pack.cards.find((c) => c.id === id)!.term);
  await w.getByTestId('answer').press('Enter');
  await expect(w.getByTestId('feedback-right')).toBeVisible();
  await page.waitForTimeout(1800);
  await expect(w.getByTestId('feedback-right')).toBeVisible();
  await w.getByTestId('continue').click();
  await expect(w.getByTestId('feedback-right')).toBeHidden();
});

test('v3-3. Focus mode hides the status strip and the taskbar', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'Control Panel');
  // the setting saves asynchronously, so click and then wait for the box to be ticked
  await win(page, 'control').getByTestId('cp-focus').click();
  await expect(win(page, 'control').getByTestId('cp-focus')).toBeChecked();
  await win(page, 'control').getByRole('button', { name: 'Close' }).click();
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  await expect(w.getByTestId('focus-line')).toBeVisible();
  await expect(w.getByTestId('status-strip')).toHaveCount(0);
  await expect(page.locator('html[data-taskbar="auto"], body[data-taskbar="auto"], [data-taskbar="auto"]').first()).toBeAttached();
});

test('v3-4. Pack Studio: edit, green word, Blurt off, make cards, export json/docx/tsv', async ({ page }) => {
  test.skip(isPhone(page), 'the three-pane editor is checked on laptop; phone layout is covered by screenshots');
  await noShare(page);
  await boot(page);
  await importFiles(page, [MINI]);
  const s = await openStudio(page);
  // edit the first paragraph
  const para = s.getByTestId('edit-p').first();
  await para.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Dagdag na pangungusap.');
  // green word: select "lihim" in the Katipunan definition and use the marker
  const def = s.getByTestId('def-text').first();
  await def.click();
  await def.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const i = (n.textContent ?? '').toLowerCase().indexOf('lihim');
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 5);
        const sel = window.getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
    }
    throw new Error('word not found');
  });
  await s.getByTestId('highlight-tool').click();
  await expect(page.getByText('"Lihim" is now a green word.').or(page.getByText('"lihim" is now a green word.'))).toBeVisible();
  // Blurt off for the first definition row
  await s.getByTestId('def-row').first().getByTestId('mode-blurt').uncheck();
  // make cards (every definition already has one in the fixture, so this just reports)
  await s.getByTestId('studio-tab-cards').click();
  await s.getByTestId('make-cards').click();
  await s.getByTestId('studio-tab-edit').click();
  await expect(s.getByTestId('studio-status')).toHaveText('Saved ✓', { timeout: 8000 });
  const saved = await readPack(page, pack.id);
  const blocks = saved.data.lessons[0].blocks;
  expect(blocks.find((b) => b.type === 'p')?.text).toContain('Dagdag na pangungusap.');
  expect(blocks.find((b) => b.type === 'defs')?.items?.[0].exclude).toContain('blurt');
  expect(saved.data.cards.find((c) => c.term.startsWith('Katipunan'))?.highlights?.map((h) => h.toLowerCase())).toContain('lihim');
  // exports
  for (const [t, ext] of [
    ['export-json', '.reviewpack.json'],
    ['export-docx', '.docx'],
    ['export-tsv', '.tsv'],
  ] as const) {
    await s.getByTestId('export-menu').click();
    const dl = page.waitForEvent('download');
    await page.getByTestId(t).click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(new RegExp(`${ext.replace(/\./g, '\\.')}$`));
    const buf = readFileSync((await d.path())!);
    if (ext === '.docx') expect(buf.subarray(0, 2).toString()).toBe('PK');
    if (ext === '.tsv') expect(buf.toString()).toContain('\t');
    if (ext === '.reviewpack.json') expect(JSON.parse(buf.toString()).format).toBe('reviewpack');
  }
});

test('v3-5. New pack from pasted notes', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: 'Study' }).click();
  await page.getByTestId('menu-newpack').click();
  const d = page.getByRole('dialog');
  await d.getByTestId('newpack-title').fill('Pasted Pack');
  await d.getByTestId('newpack-paste').check();
  // what a paste from Word / Google Docs leaves in the box
  await d.getByTestId('paste-box').evaluate((el) => {
    el.innerHTML = '<h1>Aralin 1: Tula</h1><p><b>Tanaga</b> – maikling tula na may apat na taludtod.</p><p><b>Dalit</b> – tulang pumupuri sa Diyos.</p>';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await d.getByRole('button', { name: 'Preview' }).click();
  await expect(d.getByTestId('paste-preview')).toContainText('1 lesson');
  await d.getByTestId('newpack-create').click();
  const s = win(page, 'studio');
  await expect(s.getByTestId('studio')).toBeVisible();
  await expect(s.getByTestId('def-term').first()).toHaveValue('Tanaga');
});

test('v3-6. Pictures scale with zoom and never overflow', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  const row = win(page, 'library').locator('[data-testid^="item-"]').first();
  if (isPhone(page)) await row.click();
  else await row.dblclick();
  const doc = win(page, 'document');
  const img = doc.getByTestId('rv-img').first();
  await expect(img).toBeVisible();
  await noHorizontalScroll(page);
  const w0 = (await img.boundingBox())!.width;
  for (let i = 0; i < 5; i++) await doc.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(200);
  const w1 = (await img.boundingBox())!.width;
  const pageW = (await doc.locator('.page-inner').first().boundingBox())!.width;
  // either it grew ×1.5, or it was capped by the page width
  if (w0 * 1.5 < pageW - 2) expect(w1 / w0).toBeGreaterThan(1.45), expect(w1 / w0).toBeLessThan(1.55);
  else expect(w1).toBeLessThanOrEqual(pageW + 1);
  await noHorizontalScroll(page);
});

test('v3-7. Endless keeps the rounds coming; level-up and quests', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  await importFiles(page, [MINI]);
  await setRewards(page, { xpTotal: 95 });
  await page.reload();
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(pack.id);
  await w.getByTestId('scope-endless').check();
  await w.getByTestId('cardstyle-term').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  // Endless never shows "Round complete": play until the "next round" toast
  // (the toast can be replaced by a quest toast, so watch the rounds counter instead)
  const r = await playRound(page, { until: async () => (await roundsDone(page)) >= 1 && !(await page.getByRole('dialog', { name: 'Level up!' }).count()) });
  await expect(w.getByTestId('question')).toBeVisible();
  const dialogs = [...r.dialogs, ...(await dismissDialogs(page))];
  expect(dialogs.join(' ')).toContain('Level up');
  await w.getByRole('button', { name: 'Close' }).last().click();
  await studyMenu(page, 'Trophies');
  const t = win(page, 'trophy');
  await expect(t.getByTestId('level')).toHaveText(/Level [2-9]/); // 95 XP + one round
  await expect(t.getByTestId('quests').locator('li')).toHaveCount(3);
});

test('v3-8. Works offline after the first visit', async ({ page, context }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole('toolbar', { name: 'Taskbar' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('toolbar', { name: 'Taskbar' })).toBeVisible();
  await studyMenu(page, 'My Library');
  await expect(win(page, 'library').locator('[data-testid^="item-"]').first()).toBeVisible();
  await context.setOffline(false);
});
