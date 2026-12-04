/* =============================================================================
 * match — טורניר של כמה סבבים ברמי קוב
 * -----------------------------------------------------------------------------
 * לשחק סבב שלם עד הסוף לוקח עשרות תורות. במקום זה בונים משחק שמור שבו
 * במגש שלי יש בדיוק צירוף מנצח (אדום 11-12-13, 36 נקודות — מספיק לפתיחה),
 * ומשם הכול אמיתי: רמז בוחר אותו, "צירוף חדש", "סיים תור", ניצחון.
 * רץ בטלפון — שם טבלת הטורניר צפופה ביותר.
 *
 * "טורניר" ולא "סדרה": ברמי קוב סדרה היא 5-6-7 באותו צבע
 * =========================================================================== */
'use strict';

const { test, expect } = require('./fixtures');

/** משחק שמור של 2 שחקנים, שבו המגש שלי הוא רק אדום 11, 12, 13 */
async function seedWinningRound(page, rounds, history) {
  await page.goto('/rummikub');
  await expect(page.locator('#rack .tile')).toHaveCount(14);
  const data = await page.evaluate(({ rounds, history }) => {
    const T = window.RummikubTiles;
    const M = window.RummikubMatch;
    const g = new window.Rummikub({ players: 2, seed: 321, rules: { jokerLock: false } });
    const win = [T.makeTile(1, 11, 0), T.makeTile(1, 12, 0), T.makeTile(1, 13, 0)];
    // מוציאים את שלוש האבנים מאיפה שהן, ומחזירים את המגש הישן לבריכה
    g.racks[1] = g.racks[1].filter((t) => !win.includes(t));
    g.pool = g.pool.filter((t) => !win.includes(t)).concat(g.racks[0].filter((t) => !win.includes(t)));
    while (g.racks[1].length < 14) g.racks[1].push(g.pool.pop());
    g.racks[0] = win.slice();
    let m = M.create({ rounds, players: 2 });
    for (const [i, r] of (history || []).entries()) m = M.record(m, r.scores, r.winner, 1000 + i);
    return { save: g.serialize(), match: m };
  }, { rounds, history });

  /*
   * כותבים מדף אחר: דף רמי קוב שומר את המשחק שלו ב-pagehide, ורענון שלו
   * היה דורס את מה שכתבנו
   */
  await page.goto('/');
  await page.evaluate(({ data, rounds }) => {
    localStorage.setItem('rummikub.v1.save', JSON.stringify(data.save));
    localStorage.setItem('rummikub.v1.match', JSON.stringify(data.match));
    localStorage.removeItem('rummikub.v1.save.draft');
    const prefs = JSON.parse(localStorage.getItem('rummikub.v1.prefs') || '{}');
    prefs.matchRounds = rounds;
    localStorage.setItem('rummikub.v1.prefs', JSON.stringify(prefs));
  }, { data, rounds });
  await page.goto('/rummikub');
  await expect(page.locator('#rack .tile')).toHaveCount(3);
}

async function winRound(page) {
  await page.locator('[data-action="hint"]').click();
  await expect(page.locator('#rack .is-selected')).toHaveCount(3);
  await page.locator('.set-new').click();
  await expect(page.locator('#table .set')).toHaveCount(1);
  await page.locator('[data-action="commit"]').click();
  // רגע היציאה קודם, ואז הטבלה
  await expect(page.locator('.goout')).toBeVisible();
  await expect(page.locator('#overModal')).toBeVisible();
}

test('טורניר של 3: ניצחון בסבב, טבלה, והסבב הבא נפתח אצל היריב', async ({ page }) => {
  await seedWinningRound(page, 3);
  await expect(page.locator('#statMatchBox')).toBeVisible();
  await expect(page.locator('#statMatchLabel')).toHaveText('סבב 1/3');

  await winRound(page);
  await expect(page.locator('#overTitle')).toHaveText('סבב 1 מתוך 3');
  const rows = page.locator('.match-row:not(.match-head)');
  await expect(rows).toHaveCount(2);
  // המנצח ראשון בטבלה, ומקבל בדיוק מה שהמפסיד הפסיד
  await expect(rows.first()).toContainText('אתה');
  const [mine, theirs] = await rows.locator('.total').allTextContents();
  expect(Number(mine.replace('+', ''))).toBe(-Number(theirs.replace('−', '-')));
  await expect(page.locator('#btnOverNew')).toHaveText('לסבב הבא');

  // רענון אחרי הסיום לא סופר את הסבב שוב
  await page.reload();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rummikub.v1.match')));
  expect(saved.history).toHaveLength(1);

  // הסבב הבא כבר נפתח (רענון ממשיך הלאה). הפתיחה עברה ליריב —
  // והמגש שעל המסך הוא שלי, לא שלו
  await expect(page.locator('#statMatchLabel')).toHaveText('סבב 2/3');
  const game = await page.evaluate(() => JSON.parse(localStorage.getItem('rummikub.v1.save')));
  const onScreen = await page.locator('#rack .tile').evaluateAll((ts) => ts.map((t) => Number(t.dataset.tile)).sort((a, b) => a - b).join());
  expect(onScreen).toBe(game.racks[0].slice().sort((a, b) => a - b).join());
  await expect(page.locator('#statMatch')).toHaveText(mine);
  await expect(page.locator('.opp-total')).toHaveText(theirs);
});

test('טורניר שנגמר: הכותרת היא הטורניר, וסטטיסטיקות הטורנירים מתעדכנות', async ({ page }) => {
  // שני סבבים כבר נרשמו, וזה השלישי והאחרון
  await seedWinningRound(page, 3, [{ scores: [-20, 20], winner: 1 }, { scores: [15, -15], winner: 0 }]);
  await expect(page.locator('#statMatchLabel')).toHaveText('סבב 3/3');
  await winRound(page);
  await expect(page.locator('#overTitle')).toHaveText('ניצחת בטורניר!');
  await expect(page.locator('#btnOverNew')).toHaveText('טורניר חדש');

  await page.locator('#btnOverNew').click();
  await expect(page.locator('#statMatchLabel')).toHaveText('סבב 1/3');
  await expect(page.locator('#statMatch')).toHaveText('0');

  await page.locator('#btnStats').click();
  await expect(page.locator('#statsTable')).toContainText('טורנירים שהושלמו');
  await expect(page.locator('#statsTable')).toContainText('1 (100%)');
});

test('סבב אחד (ברירת המחדל): בלי שורת טורניר, כמו קודם', async ({ page }) => {
  await seedWinningRound(page, 1);
  await expect(page.locator('#statMatchBox')).toBeHidden();
  await expect(page.locator('.opp-total')).toHaveCount(0);
  await winRound(page);
  await expect(page.locator('.goout-title')).toHaveText('יצאת!');
  await expect(page.locator('#overTitle')).toHaveText('ניצחת!');
  await expect(page.locator('.match-table')).toHaveCount(0);
  await expect(page.locator('#btnOverNew')).toHaveText('משחק חדש');
});
