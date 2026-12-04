/* =============================================================================
 * keyboard — משחק שלם בלי עכבר
 * -----------------------------------------------------------------------------
 * דפוס ה-grid (js/a11y-grid.js): Tab אחד נכנס ללוח, החצים זזים בו, Tab
 * נוסף יוצא. axe לא בודק את זה — הוא רואה רק את המבנה, לא את ההתנהגות.
 * =========================================================================== */
'use strict';

const { test, expect } = require('./fixtures');

/** Tab עד שהפוקוס נכנס לאלמנט; מחזיר כמה לחיצות זה לקח */
async function tabInto(page, selector, max = 40) {
  /*
   * קודם מחכים שבלוח יהיה תא אחד ברצף ה-Tab. הלוח נבנה אחרי הטעינה, ו-Tab
   * שנלחץ לפני כן עובר הלאה — והבדיקה נכשלה בערך פעם בשש ריצות
   */
  await expect(page.locator(selector + ' [tabindex="0"]').first()).toBeVisible();
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate((s) => !!document.activeElement.closest(s), selector)) return i;
  }
  throw new Error('Tab לא הגיע אל ' + selector);
}

const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return { i: a.dataset.i, sq: a.dataset.sq, selected: a.getAttribute('aria-selected'), name: a.getAttribute('aria-label') || a.textContent.trim() };
});

test.describe('סודוקו', () => {
  test('שורות אמיתיות ותא אחד ברצף ה-Tab', async ({ page }) => {
    await page.goto('/sudoku');
    const rows = page.locator('#board > [role="row"]');
    await expect(rows).toHaveCount(9);
    expect(await rows.nth(1).locator('[role="gridcell"]').evaluateAll((c) => c.map((x) => x.dataset.i).join())).toBe('9,10,11,12,13,14,15,16,17');
    expect(await page.locator('#board [role="gridcell"][tabindex="0"]').count()).toBe(1);
  });

  test('חצים, Home/End, הקלדה ויציאה', async ({ page }) => {
    await page.goto('/sudoku');
    await tabInto(page, '#board');
    let f = await focused(page);
    expect(f.selected).toBe('true');

    await page.keyboard.press('Control+Home');
    expect((await focused(page)).i).toBe('0');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    f = await focused(page);
    expect(f.i).toBe('10');
    expect(f.selected).toBe('true');
    expect(f.name).toMatch(/^שורה 2, עמודה 2, /);
    await page.keyboard.press('End');
    expect((await focused(page)).i).toBe('17');
    await page.keyboard.press('ArrowRight'); // קצה השורה — לא גולש לשורה הבאה
    expect((await focused(page)).i).toBe('17');
    await page.keyboard.press('Control+End');
    expect((await focused(page)).i).toBe('80');

    // הקלדה בתא ריק שהגענו אליו במקלדת
    const empty = await page.evaluate(() => [...document.querySelectorAll('#board .cell')]
      .find((c) => !c.querySelector('.cell-value').textContent).dataset.i);
    await page.locator(`.cell[data-i="${empty}"]`).click();
    expect((await focused(page)).i).toBe(empty);
    await page.keyboard.press('5');
    await expect(page.locator(`.cell[data-i="${empty}"] .cell-value`)).toHaveText('5');

    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !document.activeElement.closest('#board'))).toBe(true);
    expect(await page.locator('#board [role="gridcell"][tabindex="0"]').count()).toBe(1);
  });

  test('16×16: שש-עשרה שורות של שש-עשרה', async ({ page }) => {
    await page.goto('/sudoku');
    await page.locator('.tab[data-mode="16"]').click();
    await expect(page.locator('#board > [role="row"]')).toHaveCount(16, { timeout: 20_000 });
    expect(await page.locator('#board > [role="row"]').evaluateAll((r) => r.every((x) => x.children.length === 16))).toBe(true);
  });

  test('שם כפתור מספר מתחיל במספר וכולל את הנותרים', async ({ page }) => {
    await page.goto('/sudoku');
    await expect(page.getByRole('button', { name: /^5\s*, (נותרו \d+|הושלם)$/ })).toHaveCount(1);
  });
});

test.describe('שחמט', () => {
  test('Tab אחד במקום 64, ומהלך שלם במקלדת', async ({ page }) => {
    await page.goto('/chess');
    await expect(page.locator('#board > [role="row"]')).toHaveCount(8);
    expect(await page.locator('.ch-sq[tabindex="0"]').count()).toBe(1);

    await tabInto(page, '#board');
    let f = await focused(page);
    expect(f.sq).toBe('e1');
    expect(f.name).toContain('לבן מלך ב-e1');

    await page.keyboard.press('ArrowUp');
    expect((await focused(page)).sq).toBe('e2');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-sq="e2"]')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    expect((await focused(page)).sq).toBe('e4');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-sq="e4"]')).toContainText('לבן רגלי');
    expect(await page.evaluate(() => !!document.activeElement.closest('#board'))).toBe(true);

    await page.keyboard.press('Control+End');
    expect((await focused(page)).sq).toBe('h1');
  });
});
