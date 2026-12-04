/* =============================================================================
 * daily — האתגר היומי מקצה לקצה
 * -----------------------------------------------------------------------------
 * "אותו לוח לכולם" נבדק ב-Node (test/test-daily.js). כאן נבדק שהדפדפן
 * מייצר *בדיוק* את אותו לוח כמו Node לאותו תאריך — כלומר שאין הבדל בין
 * הסביבות (סדר טעינה, תקציב זמן, אזור זמן) — ושכל השרשרת עובדת: כרטיס
 * במרכז ← לוח ← פתרון ← שיתוף ← רצף.
 * =========================================================================== */
'use strict';

const path = require('path');
const { test, expect } = require('./fixtures');

const ROOT = path.join(__dirname, '..', '..');
require(path.join(ROOT, 'js', 'core.js'));
require(path.join(ROOT, 'js', 'daily.js'));
const D = globalThis.SudokuDaily;

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('מהמרכז ועד שיתוף התוצאה', async ({ page }) => {
  test.setTimeout(120_000);
  const today = D.dateKey();
  const expected = await D.generate(today);

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const card = page.locator('#dailyCard');
  await expect(card).toContainText('סודוקו #' + D.number(today));
  await expect(card).toContainText('חדש היום');

  await card.click();
  await expect(page).toHaveURL(/\/sudoku$/); // ?daily נמחק מהכתובת אחרי הכניסה
  await expect(page.locator('#dailyRow')).toBeVisible();
  await expect(page.locator('.difficulty-row')).toBeHidden();

  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('sudoku.v1.save.daily'))).toBe(true);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('sudoku.v1.save.daily')));
  expect(save.puzzle.join(''), 'הדפדפן ו-Node מייצרים אותו לוח').toBe(expected.puzzle.join(''));
  expect(save.daily).toBe(today);

  // טעות ותיקון, ורמז — כדי שרשת השיתוף לא תהיה כולה ירוקה
  const empties = save.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const cell = (i) => page.locator(`.cell[data-i="${i}"]`);
  await cell(empties[0]).click();
  await page.keyboard.press(String((expected.solution[empties[0]] % 9) + 1));
  await page.keyboard.press('Backspace');
  await cell(empties[40]).click();
  await page.keyboard.press('h');

  for (const i of empties) {
    if (await page.locator('#winModal').isVisible()) break;
    const filled = await cell(i).locator('.cell-value').textContent();
    if (filled) continue;
    await cell(i).click();
    await page.keyboard.press(String(expected.solution[i]));
  }

  const win = page.locator('#winModal');
  await expect(win).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#btnWinShare')).toBeVisible();
  await expect(page.locator('#btnWinNew')).toBeHidden();

  // בלי Web Share (מחשב) — הטקסט מועתק ללוח
  await page.evaluate(() => { navigator.share = undefined; });
  await page.locator('#btnWinShare').click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const lines = text.split('\n');
  expect(lines[0]).toBe('סודוקו יומי #' + D.number(today) + ' · ' + D.DIFF_LABELS[D.difficultyFor(today)]);
  expect(lines.slice(2, 5).every((l) => /^‎[🟩🟨🟥]{3}‎$/u.test(l)), 'שלוש שורות של ריבועים').toBe(true);
  expect(text).toMatch(/🟥/u); // הטעות
  expect(text).toMatch(/🟨/u); // הרמז
  expect(lines[lines.length - 1]).toMatch(/\/sudoku\?daily$/);

  // רצף: אתמול נפתר => במרכז רואים 2
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const S = window.SudokuDaily; const h = S.load(localStorage);
    h.days[S.prevKey(S.dateKey())] = { t: 300, d: 'medium', m: 0, h: 0, g: 'ggg/ggg/ggg' };
    S.save(localStorage, h);
  });
  await page.goto('/');
  await expect(card).toContainText('נפתר');
  await expect(card).toContainText('רצף של 2 ימים');
});

test('מעבר ל-9×9 וחזרה ליומי לא מאבד את הלוח', async ({ page }) => {
  await page.goto('/sudoku?daily');
  await expect(page.locator('#dailyRow')).toBeVisible();
  // השורה מוצגת לפני שהלוח נוצר ונשמר — מחכים לשמירה עצמה
  const savedPuzzle = () => page.evaluate(() => (JSON.parse(localStorage.getItem('sudoku.v1.save.daily')) || {}).puzzle);
  await expect.poll(savedPuzzle).toBeTruthy();
  const before = (await savedPuzzle()).join('');
  await page.locator('.tab[data-mode="9"]').click();
  await expect(page.locator('.difficulty-row')).toBeVisible();
  // היומי לא נשמר כ"מצב אחרון" — כניסה רגילה לסודוקו לא נוחתת עליו
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sudoku.v1.prefs')).mode)).not.toBe('daily');
  await page.locator('.tab[data-mode="daily"]').click();
  await expect(page.locator('#dailyRow')).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('sudoku.v1.save.daily')).puzzle.join(''));
  expect(after).toBe(before);
});
