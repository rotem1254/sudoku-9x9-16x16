/* =============================================================================
 * offline — "עובד גם בלי אינטרנט" זו הבטחה, אז בודקים אותה באמת
 * -----------------------------------------------------------------------------
 * context.setOffline() לא מתאים כאן: בקשות של ה-Service Worker עוקפות אותו,
 * והבדיקה עוברת גם כשהעבודה ללא רשת שבורה (כך זה קרה פעם). לכן הבדיקה
 * מפעילה שרת משלה, טוענת דף אחד, ואז *מכבה את השרת* — ונכנסת לכל המשחקים,
 * גם בכתובת הישנה (sudoku.html) וגם בנקייה (sudoku), כי פעם אחת מהן
 * נשברה בדיוק בגלל ההפניה ביניהן.
 * =========================================================================== */
'use strict';

const { test, expect, GAMES } = require('./fixtures');
const fs = require('fs');
const path = require('path');
const { start } = require('../server');

/** הכותרת של כל דף, מהקובץ עצמו — כדי לוודא שנטען הדף *הנכון*. בלי זה,
    דף שחסר במטמון נופל לדף המרכז, וגם לו יש כותרת, גופן ואזור ראשי */
const titleOf = (game) => fs.readFileSync(path.join(__dirname, '..', '..', game + '.html'), 'utf8')
  .match(/<title>([^<]*)<\/title>/)[1];

test.use({
  // דפדפן שלא מוצא את השרת מדווח על זה בקונסולה — זה כל העניין כאן
  allowErrors: ['ERR_CONNECTION_REFUSED', 'ERR_FAILED', 'Failed to fetch', 'Failed to load resource', 'sw.js'],
});

test('אחרי ביקור אחד — כל המשחקים נפתחים בלי שרת', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Service Worker — פעם אחת מספיקה');
  test.setTimeout(120_000);
  const server = await start();
  try {
    await page.goto(server.url + '/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    // מחכים שההתקנה תשמור את כל הקבצים במטמון
    await expect.poll(() => page.evaluate(async () => {
      const keys = await caches.keys();
      const c = keys.find((k) => k.startsWith('games-'));
      return c ? (await (await caches.open(c)).keys()).length : 0;
    }), { timeout: 30_000 }).toBeGreaterThan(80);
  } finally {
    await server.close();
  }

  const failed = [];
  page.on('requestfailed', (r) => failed.push(new URL(r.url()).pathname));

  for (const game of GAMES) {
    for (const p of [game + '.html', game]) {
      failed.length = 0;
      await page.goto(server.url + '/' + p, { timeout: 15_000 });
      await expect(page, p + ': הדף הנכון ולא דף נפילה').toHaveTitle(titleOf(game));
      await expect(page.locator('h1'), p).toHaveCount(1);
      const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      expect(font, p + ': העיצוב נטען').toMatch(/Rubik/i);
      const target = await page.locator('.skip-link').getAttribute('href');
      await expect(page.locator(target), p + ': אזור המשחק מוצג').toBeVisible();
      expect(failed, p + ': בקשות שנכשלו').toEqual([]);
    }
  }
});
