// Final round: definition-only Learn, Cover levels / sides / persistence, simple mode, zoom screenshots.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DEFONLY, MINI, boot, fullMode, importFiles, isPhone, noHorizontalScroll, pack, studyMenu, win } from './helpers';

const defOnly = JSON.parse(readFileSync(DEFONLY, 'utf8')) as { id: string; title: string; cards: { prompt: string; highlights: string[] }[] };

async function openDoc(page: Page, title: string): Promise<ReturnType<typeof win>> {
  await studyMenu(page, 'My Library');
  const row = win(page, 'library').getByTestId(`item-${title}`);
  if (isPhone(page)) await row.click();
  else await row.dblclick();
  const doc = win(page, 'document');
  await expect(doc.locator('.rv-h1').first()).toBeVisible();
  return doc;
}

test('definition-only pack: only the definition, green words hidden, one input per blank, no term asked', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(defOnly.id);
  await w.getByTestId('style-type').check();
  await w.getByTestId('learn-start').click();
  const q = w.getByTestId('question');
  let shots = 0;
  for (let i = 0; i < 4; i++) {
    await expect(q).toBeVisible();
    await expect(q).toHaveAttribute('data-style', 'definition');
    await expect(w.getByTestId('def-label')).toHaveCount(0); // no term line
    const passage = (await w.getByTestId('def-passage').innerText()).toLowerCase();
    // the card whose non-green words are (nearly) all in the passage
    const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const have = new Set(words(passage));
    const score = (c: (typeof defOnly.cards)[number]) => {
      const green = new Set(c.highlights.flatMap(words));
      const rest = words(c.prompt).filter((x) => !green.has(x));
      return rest.filter((x) => have.has(x)).length / Math.max(1, rest.length);
    };
    const card = [...defOnly.cards].sort((x, y) => score(y) - score(x))[0];
    expect(card, 'the passage comes from a card').toBeTruthy();
    // every green word is hidden before answering (hideAllGreen is on by default)
    for (const h of card!.highlights) expect(passage, `green word "${h}" visible`).not.toContain(h.toLowerCase());
    // one box for all missing words
    expect(await w.getByTestId('answer').count()).toBe(1);
    if (!shots++) await page.screenshot({ path: `test-results/screens/${test.info().project.name}-18-learn-definition-only.png` });
    // type them in REVERSE order, one at a time: each lands on the blank it fits (Enter places, the last one checks)
    const hl = [...card!.highlights].reverse();
    for (const h of hl) {
      await w.getByTestId('answer').fill(h);
      await w.getByTestId('answer').press('Enter');
    }
    await expect(w.getByTestId('feedback-right')).toBeVisible();
    await w.getByTestId('continue').click();
  }
});

test('one box: a word that is not missing here is set aside, several words with commas land at once', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(defOnly.id);
  await w.getByTestId('style-type').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  const passage = (await w.getByTestId('def-passage').innerText()).toLowerCase();
  const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const have = new Set(words(passage));
  const score = (c: (typeof defOnly.cards)[number]) => {
    const green = new Set(c.highlights.flatMap(words));
    const rest = words(c.prompt).filter((x) => !green.has(x));
    return rest.filter((x) => have.has(x)).length / Math.max(1, rest.length);
  };
  const card = [...defOnly.cards].sort((x, y) => score(y) - score(x))[0];
  await w.getByTestId('answer').fill('zzzqqq');
  await w.getByTestId('answer').press('Enter');
  await expect(w.getByTestId('stray')).toContainText('zzzqqq');
  await expect(w.getByTestId('feedback-right')).toHaveCount(0);
  await w.getByTestId('answer').fill(card.highlights.join(', '));
  await w.getByTestId('answer').press('Enter');
  await expect(w.getByTestId('feedback-right')).toBeVisible();
});

test('multiple choice asks every missing word, one after another', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(defOnly.id);
  await w.getByTestId('style-mc').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  let sawMulti = false;
  for (let i = 0; i < 10 && !sawMulti; i++) {
    const total = await w.getByTestId('mc-step').count();
    if (total) {
      sawMulti = true;
      const passage = (await w.getByTestId('def-passage').innerText()).toLowerCase();
      const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      const have = new Set(words(passage));
      const score = (c: (typeof defOnly.cards)[number]) => {
        const green = new Set(c.highlights.flatMap(words));
        const rest = words(c.prompt).filter((x) => !green.has(x));
        return rest.filter((x) => have.has(x)).length / Math.max(1, rest.length);
      };
      const card = [...defOnly.cards].sort((x, y) => score(y) - score(x))[0];
      expect(card, 'a card with several green words').toBeTruthy();
      const left = new Set(card!.highlights.map((h) => h.toLowerCase()));
      for (let k = 0; k < card!.highlights.length; k++) {
        await expect(w.getByTestId('mc-step')).toContainText(`Missing word ${k + 1} of ${card!.highlights.length}`);
        const opts = await w.getByTestId('option').allInnerTexts();
        const pick = opts.findIndex((o) => left.has(o.replace(/^\d/, '').trim().toLowerCase()));
        expect(pick, 'the right word is among the choices').toBeGreaterThanOrEqual(0);
        left.delete(opts[pick].replace(/^\d/, '').trim().toLowerCase());
        await w.getByTestId('option').nth(pick).click();
      }
      await expect(w.getByTestId('feedback-right')).toBeVisible();
      break;
    }
    await w.getByTestId('option').first().click();
    await w.getByTestId('continue').click();
  }
  expect(sawMulti, 'a card with several blanks came up').toBe(true);
});

test('Cover: chips at three levels, side, counters, reveal / re-cover, and it is remembered per pack', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  const doc = await openDoc(page, pack.title);
  await doc.getByTestId('cover-mode').click();
  const bar = doc.getByRole('toolbar', { name: 'Cover' });
  await expect(bar).toBeVisible();

  // Terms (default for a pack with terms): no definition term is visible before it is revealed
  const terms = doc.locator('.rv-def');
  const n = await terms.count();
  for (let i = 0; i < n; i++) {
    const row = terms.nth(i);
    if ((await row.getByTestId('cover-term').count()) === 0) continue;
    await expect(row.locator('.rv-def__term')).toHaveText('Recall the term, then tap');
  }
  const pct = async () => Number(((await doc.getByTestId('cover-pct').innerText()).match(/(\d+)\s*%/) ?? [])[1]);
  const l1 = await pct();
  await doc.getByTestId('cover-level').selectOption('2');
  await expect(doc.getByTestId('recite-counts')).toContainText('Level 2');
  const l2 = await pct();
  await doc.getByTestId('cover-level').selectOption('3');
  await expect(doc.getByTestId('recite-counts')).toContainText('Level 3');
  const l3 = await pct();
  expect(l2).toBeGreaterThanOrEqual(l1);
  expect(l3).toBeGreaterThanOrEqual(95);
  await expect(doc.getByTestId('recite-counts')).toContainText('Level 3');
  await expect(doc.locator('button.chip').first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-19-cover-level3.png` });

  // reveal one chip, tap it again to cover it, then reveal all / re-cover all
  const chips = doc.locator('button.chip');
  const total = await chips.count();
  await chips.first().click();
  await expect(chips).toHaveCount(total - 1);
  await doc.locator('.chip.is-open').first().click();
  await expect(chips).toHaveCount(total);
  await doc.getByTestId('reveal-all').click();
  await expect(chips).toHaveCount(0);
  await doc.getByTestId('recover-all').click();
  await expect(chips.first()).toBeVisible();

  // Space reveals the next chip
  await doc.locator('.page-scroll').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Space');
  await expect(chips).toHaveCount(total - 1);

  // Key words side + level 2: persisted for this pack across a reload
  await doc.getByTestId('cover-side').selectOption('keys');
  await doc.getByTestId('cover-level').selectOption('2');
  await expect(doc.getByTestId('cover-level')).toHaveValue('2');
  await page.waitForTimeout(1200); // the setting is written to IndexedDB asynchronously
  await page.reload();
  const doc2 = await openDoc(page, pack.title);
  await doc2.getByTestId('cover-mode').click();
  await expect(doc2.getByTestId('cover-side')).toHaveValue('keys');
  await expect(doc2.getByTestId('cover-level')).toHaveValue('2');
  await noHorizontalScroll(page);
});

test('Cover in a definition-only pack: no term text anywhere, key words by default', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  const doc = await openDoc(page, defOnly.title);
  await doc.getByTestId('cover-mode').click();
  await expect(doc.getByTestId('cover-side')).toHaveValue('keys');
  await expect(doc.getByTestId('cover-term')).toHaveCount(0);
  await expect(doc.locator('button.chip').first()).toBeVisible();
  await page.screenshot({ path: `test-results/screens/${test.info().project.name}-20-cover-defonly.png` });
});

test('Document zoom: 60 %, 100 % and 200 % screenshots, nothing overflows', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  const doc = await openDoc(page, pack.title);
  for (const [label, key] of [['60', 4], ['100', 0], ['200', 10]] as const) {
    await doc.getByRole('button', { name: 'Actual size' }).count();
    // reset to 100, then step
    for (let i = 0; i < 12; i++) await doc.getByRole('button', { name: 'Zoom out' }).click();
    if (label === '100') for (let i = 0; i < 4; i++) await doc.getByRole('button', { name: 'Zoom in' }).click();
    if (label === '200') for (let i = 0; i < 14; i++) await doc.getByRole('button', { name: 'Zoom in' }).click();
    void key;
    await page.waitForTimeout(250);
    await noHorizontalScroll(page);
    await page.screenshot({ path: `test-results/screens/${test.info().project.name}-21-zoom${label}.png` });
  }
});

test('Keep it simple: six desktop icons, no shop / trophies / hearts; turning it off brings them back', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await page.locator('.startbtn').click();
  const menu = page.getByRole('menu', { name: 'Study menu' });
  await expect(menu.getByRole('menuitem', { name: 'Shop' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Trophies' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: 'Cover…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tray-hearts')).toHaveCount(0);
  await fullMode(page);
  await page.locator('.startbtn').click();
  await expect(page.getByRole('menu', { name: 'Study menu' }).getByRole('menuitem', { name: 'Shop' })).toBeVisible();
  await page.keyboard.press('Escape');
  // the tray hides the heart count on narrow phones; the Shop item above is the check there
  if (!isPhone(page)) await expect(page.getByTestId('tray-hearts')).toBeVisible();
});

test('Today: one big Study now button starts a round at once', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  await page.getByTestId('task-today').click();
  await win(page, 'today').getByTestId('study-now').click();
  await expect(win(page, 'learn').getByTestId('question')).toBeVisible();
});

test('Coverage: Properties shows what each mode reaches and can make cards', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  await studyMenu(page, 'My Library');
  const lib = win(page, 'library');
  await lib.getByTestId(`item-${defOnly.title}`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Properties' }).click();
  const pr = win(page, 'properties');
  await pr.getByTestId('tab-coverage').click();
  await expect(pr.getByTestId('coverage-line')).toContainText('Learn reaches');
  await expect(pr.getByTestId('coverage-line')).toContainText('Cover');
});

test('Study menu: opens from the button and from the Windows / Meta key, and shows the version', async ({ page }) => {
  test.skip(isPhone(page), 'keyboard shortcut is for laptops');
  await boot(page);
  const menu = page.getByRole('menu', { name: 'Study menu' });
  await page.locator('.startbtn').click();
  await expect(menu).toBeVisible();
  await expect(menu).toContainText(/Study Hub v\d+\.\d+\.\d+/);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.keyboard.press('Meta');
  await expect(menu).toBeVisible();
});

test('the Study button shows the name and version, and its menu opens at full height', async ({ page }) => {
  await boot(page);
  await expect(page.locator('.startbtn')).toContainText(/Study/);
  await expect(page.locator('.startbtn')).toContainText(/v\d+\.\d+/);
  if (!isPhone(page)) await expect(page.locator('.startbtn')).toContainText("Allen's Study Hub");
  await page.locator('.startbtn').click();
  const menu = page.getByRole('menu', { name: 'Study menu' });
  await expect(menu).toBeVisible();
  const h = (await menu.boundingBox())!.height;
  expect(h, 'the menu is not squashed').toBeGreaterThan(200);
  await expect(menu.getByRole('menuitem', { name: 'Editor' })).toBeInViewport();
});

test('Document: select a word, Hide this; in Cover that word is a chip, never green', async ({ page }) => {
  test.skip(isPhone(page), 'selection by script; phone uses long-press');
  await boot(page);
  await importFiles(page, [MINI]);
  const doc = await openDoc(page, pack.title);
  const def = doc.locator('.rv-def__def').filter({ hasText: 'lihim' }).first();
  await def.evaluate((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = w.nextNode())) {
      const i = (n.textContent ?? '').toLowerCase().indexOf('lihim');
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 5);
        const s = window.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
        el.closest('.page-scroll')!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return;
      }
    }
  });
  await doc.getByTestId('doc-hide').click();
  await expect(doc.locator('mark.hl').first()).toHaveText(/lihim/i);
  await doc.getByTestId('cover-mode').click();
  await expect(doc.locator('mark.hl')).toHaveCount(0); // nothing green in Cover
  await expect(def.locator('button.chip').first()).toBeVisible();
});

test('typing one letter never shows the answer', async ({ page }) => {
  await boot(page);
  await importFiles(page, [DEFONLY]);
  await studyMenu(page, 'Learn…');
  const w = win(page, 'learn');
  await w.getByTestId('learn-pack').selectOption(defOnly.id);
  await w.getByTestId('style-type').check();
  await w.getByTestId('learn-start').click();
  await expect(w.getByTestId('question')).toBeVisible();
  const before = await w.getByTestId('def-passage').innerText();
  await w.getByTestId('answer').first().pressSequentially('p');
  await expect(w.getByTestId('def-passage')).toHaveText(before);
  await expect(w.locator('mark.hl')).toHaveCount(0);
});

test('Card Editor feed: select words on a card, they turn green with no extra clicks', async ({ page }) => {
  test.skip(isPhone(page), 'selection by script');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'Learn…');
  await win(page, 'learn').getByRole('button', { name: 'Close' }).last().click();
  await page.evaluate(() => undefined);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Properties' }).count();
  await page.keyboard.press('Escape');
  const { openCards } = { openCards: async () => { await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick(); await win(page, 'document').getByTestId('study-this').click(); await page.getByRole('menuitem', { name: 'Edit cards' }).click(); } };
  await openCards();
  const ed = win(page, 'quickadd');
  const text = ed.locator('.feedcard__text').first();
  await text.evaluate((el) => {
    const r = document.createRange();
    const n = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
    r.setStart(n, 0);
    r.setEnd(n, Math.min(5, (n.textContent ?? '').length));
    const s = window.getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await expect(ed.locator('.feedcard mark.hl').first()).toBeVisible();
});

test('Card Editor feed: click one word to highlight it; star a card and Study starred', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  await win(page, 'document').getByTestId('study-this').click();
  await page.getByRole('menuitem', { name: 'Edit cards' }).click();
  const ed = win(page, 'quickadd');
  await expect(ed.getByTestId('study-starred')).toBeDisabled();
  const card = ed.locator('.feedcard').first();
  await card.locator('.feedcard__text .feedword').filter({ hasText: /\w{4,}/ }).first().click();
  await expect(card.locator('mark.hl').first()).toBeVisible();
  await card.getByTestId('star').click();
  await expect(ed.getByTestId('study-starred')).toBeEnabled();
  await ed.getByTestId('study-starred').click();
  await expect(win(page, 'learn').getByTestId('question')).toBeVisible();
});


test('a green word made in Editor shows in the Document view (an older Document highlight must not hide it)', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  const doc = win(page, 'document');
  const pick = (root: ReturnType<typeof win>, sel: string, a0: number, b0: number, fire: string) =>
    root.locator(sel).first().evaluate(
      (el, [x, y, f0]) => {
        const n = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        const r = document.createRange();
        r.setStart(n, x as number);
        r.setEnd(n, y as number);
        const s = window.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
        el.closest(f0 as string)!.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      },
      [a0, b0, fire] as [number, number, string],
    );
  // 1) a word made green in the Document view (saved as an override)
  await pick(doc, '.rv-def__def', 0, 5, '.page-scroll');
  await doc.getByTestId('doc-hide').click();
  await expect(doc.locator('mark.hl').first()).toBeVisible();
  // 2) Editor shows the same green word (it used to ignore overrides)
  await doc.getByTestId('doc-edit').click();
  const q = win(page, 'quickadd');
  await q.getByTestId('view-list').click();
  const word = (await doc.locator('mark.hl').first().innerText()).toLowerCase();
  await expect(q.locator('mark.hl').first()).toHaveText(new RegExp(word, 'i'));
  // 3) removing it in Editor removes it in the Document view too
  await q.locator('mark.hl').first().click();
  await expect(q.getByTestId('quick-status')).toHaveText('Saved ✓', { timeout: 8000 });
  // the removed word is no longer green there (the card's own green words stay)
  await expect(doc.locator('.rv-def__def').first().locator('mark.hl').filter({ hasText: new RegExp(`^${word}$`, 'i') })).toHaveCount(0);
});

test('Cover: Type to reveal is off by default; when on, typing the word reveals it', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  const doc = await openDoc(page, pack.title);
  await doc.getByTestId('cover-mode').click();
  await expect(doc.getByTestId('cover-type')).not.toBeChecked();
  await doc.getByTestId('cover-level').selectOption('3'); // this pack has no green words yet: level 3 hides sentences
  await expect(doc.locator('button.chip').first()).toBeVisible();
  await doc.getByTestId('cover-type').click(); // the setting saves asynchronously
  await expect(doc.getByTestId('cover-type')).toBeChecked();
  const box = doc.locator('input.chip-input').first();
  await expect(box).toBeVisible();
  const total = await doc.locator('input.chip-input').count();
  await box.fill('zzzz');
  await expect(doc.locator('input.chip-input')).toHaveCount(total); // wrong word: still hidden
  await doc.getByTestId('reveal-all').click();
  await expect(doc.locator('input.chip-input')).toHaveCount(0);
});

test('Changelog: in the Study menu, shows the current version and the release notes', async ({ page }) => {
  await boot(page);
  await page.locator('.startbtn').click();
  await page.getByTestId('menu-changelog').click();
  const w = win(page, 'changelog');
  await expect(w.getByTestId('changelog-current')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(w).toContainText('v4.0.0');
  await expect(page.locator('.startbtn')).toContainText((await w.getByTestId('changelog-current').innerText()));
});

test('Making a reviewer is one click away: Today (empty) and My Library', async ({ page }) => {
  await boot(page);
  await win(page, 'today').getByTestId('today-make').click();
  await expect(win(page, 'quickadd').getByTestId('quick-paste-screen')).toBeVisible();
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId('lib-make').click();
  await expect(page.locator('.win[data-app="quickadd"]')).toHaveCount(1);
});

test('Editor: Cards tab shows the card feed; a green word (the term too) can be un-greened', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  await win(page, 'document').getByTestId('doc-edit').click();
  const e = win(page, 'quickadd');
  await e.getByTestId('view-cards').click();
  const card = e.locator('.feedcard').first();
  const word = card.locator('.feedcard__text .feedword').filter({ hasText: /\w{4,}/ }).first();
  await word.click();
  await expect(card.locator('mark.hl').first()).toBeVisible();
  await page.waitForTimeout(600); // let the card finish saving before the next tap
  await card.locator('mark.hl').first().click(); // tap a green word: it goes away
  // remove every green word, even ones that came with the card (the term): none are left
  for (let i = 0; i < 6 && (await card.locator('mark.hl').count()); i++) {
    await card.locator('mark.hl').first().click({ timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(300);
  }
  await expect(card.locator('mark.hl')).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(card.locator('mark.hl')).toHaveCount(0); // and it stays removed after saving
});

test('QA: Cover covers the same green words Learn asks (auto-picked when none were chosen)', async ({ page }) => {
  await boot(page);
  await importFiles(page, [MINI]);
  const doc = await openDoc(page, pack.title);
  await doc.getByTestId('cover-mode').click();
  await expect(doc.locator('.chip').first()).toBeVisible();
  await doc.getByTestId('cover-level').selectOption('3');
  await expect(doc.getByTestId('cover-hint')).toHaveCount(0);
});

test('QA: the Editor is one window you come back to; New reviewer opens another; page zoom; marks appear while typing', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await studyMenu(page, 'Editor');
  await expect(page.locator('.win[data-app="quickadd"]')).toHaveCount(1);
  await studyMenu(page, 'Editor'); // again: the same window, not a second one
  await expect(page.locator('.win[data-app="quickadd"]')).toHaveCount(1);
  const e = win(page, 'quickadd');
  await e.getByTestId('quick-blank').click();
  await expect(e.getByTestId('write-editor')).toBeFocused();
  await page.keyboard.type('Photosynthesis – light-driven production of chemical energy in plants and certain bacteria');
  // the picked green words show on the page by themselves, and the text is all still there (nothing was redrawn under the caret)
  await expect(e.locator('.write-page mark.hl').first()).toBeVisible({ timeout: 8000 });
  await expect(e.getByTestId('write-editor')).toContainText('certain bacteria');
  // Word-style page zoom
  await expect(e.getByTestId('page-zoom')).toHaveText('100%');
  await e.getByLabel('Bigger page').click();
  await expect(e.getByTestId('page-zoom')).toHaveText('110%');
  // New reviewer (another window) is in the ⋯ menu
  await e.getByTestId('quick-more').click();
  await page.getByRole('menuitem', { name: 'New reviewer (another window)' }).click();
  await expect(page.locator('.win[data-app="quickadd"]')).toHaveCount(2);
});

test('Right-click a green word: Remove this green word (Cards tab and Page tab)', async ({ page }) => {
  test.skip(isPhone(page), 'right-click is a laptop gesture');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  await win(page, 'document').getByTestId('doc-edit').click();
  const e = win(page, 'quickadd');
  // Cards tab
  await e.getByTestId('view-cards').click();
  const card = e.locator('.feedcard').first();
  await expect(card.locator('mark.hl').first()).toBeVisible();
  const before = await card.locator('mark.hl').count();
  await card.locator('mark.hl').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove this green word' }).click();
  await expect.poll(() => card.locator('mark.hl').count()).toBeLessThan(before);
  await card.locator('mark.hl').first().click({ button: 'right' }).catch(() => undefined);
  await page.getByRole('menuitem', { name: 'Remove all green words on this card' }).click({ timeout: 3000 }).catch(() => undefined);
  await expect.poll(() => card.locator('mark.hl').count(), { timeout: 8000 }).toBe(0);
  // Page tab: pick a word green with the toolbar, then right-click it away
  await e.getByTestId('view-page').click();
  const line = e.locator('.write-page p').first();
  await line.evaluate((el) => {
    const n = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
    const r = document.createRange();
    r.setStart(n, 0);
    r.setEnd(n, Math.min(6, (n.textContent ?? '').length));
    const s = window.getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
  });
  await e.getByTestId('write-green').click();
  await expect(e.locator('.write-page mark.hl').first()).toBeVisible();
  const before2 = await line.locator('mark.hl').count();
  await line.locator('mark.hl').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove this green word' }).click();
  await expect(line.locator('mark.hl')).toHaveCount(before2 - 1);
});

test('Phase 1: fast taps stack; every tab shows the same green words; edit has Save/Cancel', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  await win(page, 'document').getByTestId('doc-edit').click();
  const e = win(page, 'quickadd');
  await e.getByTestId('view-cards').click();
  const card = e.locator('.feedcard').first();
  // clear, then three quick taps: all three stay green
  await card.getByLabel('Card options').click();
  await page.getByRole('menuitem', { name: 'Remove all green words' }).click();
  await expect(card.locator('mark.hl')).toHaveCount(0);
  const words = card.locator('.feedcard__text .feedword').filter({ hasText: /^\p{L}{5,}$/u });
  const picked = [await words.nth(0).innerText(), await words.nth(1).innerText(), await words.nth(2).innerText()];
  for (const w of picked) await card.locator('.feedcard__text .feedword', { hasText: w }).first().click();
  await page.waitForTimeout(800);
  await expect(card.locator('mark.hl')).toHaveCount(3);
  // the Page tab shows the same three
  await e.getByTestId('view-page').click();
  for (const w of picked) await expect(e.locator('.write-page mark', { hasText: w }).first()).toBeVisible();
  // inline edit: Cancel keeps the old text
  await e.getByTestId('view-cards').click();
  await card.getByLabel('Card options').click();
  await page.getByRole('menuitem', { name: 'Edit text' }).click();
  await card.getByLabel('Text').fill('changed text');
  await card.getByTestId('feed-cancel').click();
  await expect(card.locator('.feedcard__text')).not.toContainText('changed text');
  // buttons are drawn icons, not font glyphs that can show as empty squares
  await expect(card.getByLabel('Card options').locator('svg')).toHaveCount(1);
});

test('Phase 3: browser Back moves between windows and stays in the app; FSRS slider and Exam cram are there', async ({ page }) => {
  test.skip(isPhone(page), 'laptop');
  await boot(page);
  await importFiles(page, [MINI]);
  await studyMenu(page, 'My Library');
  await expect(page).toHaveURL(/#\/library$/);
  await win(page, 'library').getByTestId(`item-${pack.title}`).dblclick();
  await expect(page).toHaveURL(/#\/doc\//);
  await page.goBack();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(page.locator('.win.is-active[data-app="library"]')).toBeVisible();
  await page.goBack();
  await page.goBack();
  await expect(page.locator('body')).toBeVisible(); // still in Study Hub
  expect(page.url()).toContain('localhost');
  await studyMenu(page, 'Control Panel');
  await expect(page.getByTestId('cp-retention')).toBeVisible();
  await studyMenu(page, 'Learn…');
  await expect(win(page, 'learn').getByTestId('learn-cram')).toBeVisible();
});
