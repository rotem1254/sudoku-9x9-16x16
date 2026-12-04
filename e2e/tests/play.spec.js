/* =============================================================================
 * play — מסלולי משחק שעוברים בין קבצים
 * -----------------------------------------------------------------------------
 * זום הלוח בסודוקו, גרירת אבנים ברמי קוב ופריסת לוח השש-בש חיים כל אחד
 * בקובץ משלו (js/board-zoom.js, js/rummikub/drag.js, js/backgammon/geometry.js).
 * כאן נבדק שהם עדיין מחוברים למשחק: שם שנשכח בדרך היה נופל רק כשהמסלול
 * הזה רץ — כלומר אצל שחקן.
 * =========================================================================== */
'use strict';

const { test, expect } = require('./fixtures');

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'עכבר וגלגלת — במחשב');
});

/** ה-scale וההזזה של שכבת הלוח, מתוך ה-transform שהזום כותב */
const stageTransform = (page) => page.locator('#boardStage').evaluate((n) => {
  const m = n.style.transform.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/);
  return m ? { x: +m[1], y: +m[2], s: +m[3] } : { x: 0, y: 0, s: 1 };
});

test('סודוקו 16×16: זום בכפתורים, בגלגלת, הזזה ואיפוס', async ({ page }) => {
  await page.goto('/sudoku');
  await expect(page.locator('#zoomControls')).toBeHidden();
  await page.locator('.tab[data-mode="16"]').click();
  await expect(page.locator('#board > [role="row"]')).toHaveCount(16, { timeout: 20_000 });
  await expect(page.locator('#zoomControls')).toBeVisible();

  await page.locator('[data-zoom="in"]').click();
  expect((await stageTransform(page)).s).toBeCloseTo(1.5);

  // Ctrl+גלגלת מקרב סביב הסמן
  const box = await page.locator('#boardViewport').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  const wheeled = await stageTransform(page);
  expect(wheeled.s).toBeCloseTo(1.5 * 1.12);

  // גרירה מזיזה, והלחיצה שבסופה לא בוחרת תא
  const selected = () => page.evaluate(() => {
    const c = document.querySelector('#board [aria-selected="true"]');
    return c ? c.dataset.i : null;
  });
  const before = await selected();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(cx + i * 16, cy + i * 12);
  await page.mouse.up();
  const panned = await stageTransform(page);
  expect(panned.x).not.toBe(wheeled.x);
  expect(panned.y).not.toBe(wheeled.y);
  expect(panned.x, 'הלוח לא בורח מהחלון').toBeLessThanOrEqual(0);
  expect(await selected(), 'גרירה איננה בחירה').toBe(before);

  // לחיצה רגילה כן בוחרת, ולחיצה כפולה מאפסת
  // תא שנראה כרגע — במרכז החלון של הלוח המוגדל
  const mid = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('.cell').dataset.i, { x: cx, y: cy });
  const cell = page.locator(`#board .cell[data-i="${mid}"]`);
  await cell.click();
  await expect(cell).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(350);
  await cell.dblclick();
  await expect.poll(async () => (await stageTransform(page)).s).toBe(1);

  // ההתרחקות חסומה ב-100%
  await page.locator('[data-zoom="out"]').click();
  expect((await stageTransform(page)).s).toBe(1);

  await page.locator('.tab[data-mode="9"]').click();
  await expect(page.locator('#zoomControls')).toBeHidden();
});

test('רמי קוב: גרירה מהמגש לשולחן, בתוך המגש, וביטול', async ({ page }) => {
  await page.goto('/rummikub');
  const rack = page.locator('#rack .tile');
  await expect(rack).toHaveCount(14);
  const order = () => rack.evaluateAll((ts) => ts.map((t) => t.dataset.tile).join());

  const drag = async (from, to, dx = 0) => {
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    const tx = b.x + b.width / 2 + dx, ty = b.y + b.height / 2;
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(a.x + a.width / 2 + ((tx - a.x - a.width / 2) * i) / 8, a.y + a.height / 2 + ((ty - a.y - a.height / 2) * i) / 8);
    }
    await expect(page.locator('.drag-ghost')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.locator('.drag-ghost')).toHaveCount(0);
  };

  // בתוך המגש: האבן הראשונה עוברת לסוף (ב-RTL — הצד השמאלי)
  const start = await order();
  await drag(rack.first(), rack.last(), -20);
  const moved = await order();
  expect(moved).not.toBe(start);
  expect(moved.split(',').sort().join()).toBe(start.split(',').sort().join());

  // לשולחן: נוצר צירוף חדש
  const tile = await rack.nth(3).getAttribute('data-tile');
  await drag(rack.nth(3), page.locator('#table'));
  await expect(page.locator('#table .set')).toHaveCount(1);
  await expect(page.locator(`#table .tile[data-tile="${tile}"]`)).toHaveCount(1);
  await expect(rack).toHaveCount(13);

  await page.locator('[data-action="undo"]').click();
  await expect(page.locator('#table .tile')).toHaveCount(0);
  await expect(rack).toHaveCount(14);

  // הקשה (בלי גרירה) עדיין בוחרת; הקשה על אבן אחרת במגש מעבירה את הבחירה
  await rack.nth(0).click();
  await expect(rack.nth(0)).toHaveClass(/is-selected/);
  await rack.nth(0).click();
  await expect(page.locator('#rack .is-selected'), 'הקשה שנייה מבטלת').toHaveCount(0);
  await rack.nth(0).click();
  await rack.nth(5).click();
  await expect(page.locator('#rack .is-selected')).toHaveCount(1);
  await expect(rack.nth(5)).toHaveClass(/is-selected/);
});

test('שש-בש: הלוח נבנה לפי הגודל, והאבנים בתוכו', async ({ page }) => {
  const layout = () => page.evaluate(() => {
    const board = document.getElementById('board').getBoundingClientRect();
    const inside = (sel) => [...document.querySelectorAll(sel)].every((n) => {
      const r = n.getBoundingClientRect();
      return r.left >= board.left - 1 && r.right <= board.right + 1 && r.top >= board.top - 1 && r.bottom <= board.bottom + 1;
    });
    const u = parseFloat(document.getElementById('board').style.getPropertyValue('--u'));
    const xs = [...document.querySelectorAll('.bg-zone[data-zone^="p"]')].map((z) => [z.dataset.zone, Math.round(z.getBoundingClientRect().left)]);
    return {
      u, w: board.width, h: board.height,
      points: document.querySelectorAll('.bg-pt').length,
      checkers: document.querySelectorAll('.bg-ck').length,
      inside: inside('.bg-pt') && inside('.bg-ck') && inside('.bg-zone'),
      p0: Object.fromEntries(xs).p0, p11: Object.fromEntries(xs).p11,
    };
  });

  await page.goto('/backgammon');
  let l = await layout();
  expect(l.points).toBe(24);
  expect(l.checkers).toBe(30);
  expect(l.inside, 'נקודות, אבנים ואזורי מגע בתוך הלוח').toBe(true);
  expect(Math.round(l.w)).toBe(Math.round(l.u * 14.9));
  expect(l.p0, 'נקודה 1 בימין, נקודה 12 בשמאל').toBeGreaterThan(l.p11);

  // מסך צר יותר => יחידה קטנה יותר, והכול עדיין בפנים
  const wide = l.u;
  await page.setViewportSize({ width: 420, height: 860 });
  await expect.poll(async () => (await layout()).u).toBeLessThan(wide);
  // האבנים מחליקות למקומן החדש — מחכים שיגיעו
  await expect.poll(async () => (await layout()).inside).toBe(true);

  // לוח הפוך (הגדרה): נקודה 1 עוברת לשמאל
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('backgammon.v1.prefs') || '{}');
    localStorage.setItem('backgammon.v1.prefs', JSON.stringify({ ...p, mirror: true }));
  });
  await page.reload();
  await expect.poll(async () => (await layout()).inside).toBe(true);
  const m = await layout();
  expect(m.p0, 'בלוח הפוך — להפך').toBeLessThan(m.p11);
});
