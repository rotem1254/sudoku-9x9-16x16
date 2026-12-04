/* =============================================================================
 * backup — גיבוי ושחזור דרך הממשק
 * -----------------------------------------------------------------------------
 * הלוגיקה נבדקת ב-Node (test/test-backup.js). כאן — מה ש-Node לא רואה:
 * הורדת הקובץ (blob תחת CSP), בחירת קובץ, חלון האישור, הטעינה מחדש, ושהכול
 * חוזר בדיוק כפי שהיה.
 * =========================================================================== */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

/* קבצים בתיקייה זמנית רגילה: הנתיב של test.info().outputPath() כולל את שם
   הבדיקה בעברית, ו-setInputFiles לא מעביר קובץ מנתיב כזה */
const tmp = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'games-e2e-')), name);
const { test, expect } = require('./fixtures');

const progress = () => {
  const o = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k !== 'hub.v1.backup') o[k] = localStorage.getItem(k);
  }
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
};

test('גיבוי, אובדן נתונים, שחזור — הכול חוזר', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('chess.v1.stats', JSON.stringify({ played: 4, won: 2 }));
    localStorage.setItem('g2048.v1.stats', JSON.stringify({ best: 4096 }));
    localStorage.setItem('blockblast.v1.save', JSON.stringify({ score: 1234, moves: 5, finished: false }));
  });
  await page.reload();

  // יש התקדמות שלא גובתה — התזכורת מופיעה
  await expect(page.locator('#backupNudge')).toBeVisible();
  await page.locator('#nudgeBackup').click();
  await expect(page.locator('#backupModal')).toBeVisible();
  await expect(page.locator('#bkData')).toContainText('3 משחקים');

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#bkSave').click()]);
  expect(download.suggestedFilename()).toMatch(/^games-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = tmp('backup.json');
  await download.saveAs(file);
  expect(JSON.parse(fs.readFileSync(file, 'utf8')).app).toBe('games-hub');
  await expect(page.locator('#bkLast')).toHaveText('היום');
  await page.keyboard.press('Escape');
  await expect(page.locator('#backupNudge')).toBeHidden();

  const original = await page.evaluate(progress);

  // הנתונים "נמחקו", ומשחק אחר כבר שיחק בינתיים
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('snake.v1.stats', '{"best":3}'); });
  await page.reload();
  await page.locator('#btnBackup').click();
  await page.locator('#bkFile').setInputFiles(file);
  await expect(page.locator('#restoreModal')).toBeVisible();
  await expect(page.locator('#restoreGames')).toContainText('שחמט');

  await Promise.all([page.waitForNavigation(), page.locator('#restoreGo').click()]);
  await expect(page.locator('#toast')).toContainText('שוחזרה');
  expect(await page.evaluate(progress)).toBe(original);
  await expect(page.locator('#tagBlockBlast')).toContainText('1234');
});

test('קובץ זר נדחה בלי לגעת בכלום', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('chess.v1.stats', '{"played":1}'));
  const before = await page.evaluate(progress);
  const bad = tmp('bad.json');
  fs.writeFileSync(bad, '{"hello":1}');
  await page.locator('#btnBackup').click();
  await page.locator('#bkFile').setInputFiles(bad);
  await expect(page.locator('#toast')).toContainText('זה לא קובץ גיבוי');
  await expect(page.locator('#restoreModal')).toBeHidden();
  expect(await page.evaluate(progress)).toBe(before);
});
