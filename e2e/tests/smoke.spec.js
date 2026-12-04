/* =============================================================================
 * smoke — כל דף נטען, שלם ונקי
 * -----------------------------------------------------------------------------
 * הבדיקה הזולה שתופסת את רוב השבירות: קובץ שלא נטען, שגיאת JS בעלייה,
 * הפרת CSP, דף שגולש לרוחב בטלפון. השגיאות עצמן נבדקות ב-fixtures.js.
 * =========================================================================== */
'use strict';

const { test, expect, GAMES } = require('./fixtures');

test.describe('המרכז', () => {
  test('נטען עם כל 13 המשחקים', async ({ page }) => {
    const res = await page.goto('/');
    expect(res.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.hub-grid .game-card')).toHaveCount(13);
    await expect(page.locator('#dailyCard')).toContainText('האתגר היומי');
  });

  test('כל קישור במרכז מוביל לדף קיים', async ({ page, request }) => {
    await page.goto('/');
    const hrefs = await page.locator('.hub-grid a, #dailyCard').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    for (const href of hrefs) {
      const res = await request.get('/' + href);
      expect(res.status(), href).toBe(200);
    }
  });
});

for (const game of GAMES) {
  test(`${game}: נטען, עם כותרת ובלי גלישה לרוחב`, async ({ page }) => {
    const res = await page.goto('/' + game);
    expect(res.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('[role="main"]')).toHaveCount(1);
    // "דילוג לתוכן" מוביל לאזור המשחק עצמו, והוא מוצג
    const target = await page.locator('.skip-link').getAttribute('href');
    await expect(page.locator(target)).toBeVisible();
    await page.waitForTimeout(600);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'גלישה אופקית בפיקסלים').toBeLessThanOrEqual(1);
  });

  test(`${game}: הכתובת הישנה ‎.html מפנה לכתובת הנקייה`, async ({ page }) => {
    await page.goto('/' + game + '.html');
    expect(new URL(page.url()).pathname).toBe('/' + game);
  });
}

test.describe('דף 404', () => {
  test.use({ allowErrors: ['404'] });

  test('כתובת שלא קיימת — 404 מעוצב, גם בעומק', async ({ page }) => {
    const res = await page.goto('/no/such/deep/page');
    expect(res.status()).toBe(404);
    await expect(page.locator('h1')).toContainText('לא נמצא');
    // העיצוב נטען (נתיבים מוחלטים) — הרקע אינו לבן ברירת מחדל
    const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(font).toMatch(/Rubik/i);
    await page.getByRole('link', { name: /למרכז המשחקים|לכל המשחקים/ }).first().click();
    await expect(page).toHaveURL(/\/$/);
  });
});
