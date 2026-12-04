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

/* עכבר וגלגלת — במחשב. מה שבודק מגע ("במגע" בשם) — בטלפון בלבד */
test.beforeEach(({}, info) => {
  const touch = info.title.includes('במגע');
  test.skip(info.project.name !== (touch ? 'mobile' : 'desktop'), touch ? 'מגע — בטלפון' : 'עכבר וגלגלת — במחשב');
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

test('רמי קוב: כמה אבנים יחד — Ctrl+קליק, לחיצה ארוכה, גרירה של כולן', async ({ page }) => {
  await page.goto('/rummikub');
  const rack = page.locator('#rack .tile');
  await expect(rack).toHaveCount(14);
  const ids = async (...idx) => Promise.all(idx.map((i) => rack.nth(i).getAttribute('data-tile')));

  // Ctrl+קליק מוסיף לבחירה, ו-Ctrl+קליק שני מוריד
  await rack.nth(1).click();
  await rack.nth(4).click({ modifiers: ['Control'] });
  await rack.nth(7).click({ modifiers: ['Control'] });
  await expect(page.locator('#rack .is-selected')).toHaveCount(3);
  await rack.nth(7).click({ modifiers: ['Control'] });
  await expect(page.locator('#rack .is-selected')).toHaveCount(2);

  // לחיצה ארוכה מוסיפה, וה-click שבסופה לא מבטל אותה
  const held = rack.nth(10);
  const hb = await held.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.locator('#rack .is-selected')).toHaveCount(3);

  // גרירה של אחת הנבחרות לוקחת את שלושתן לצירוף חדש
  const picked = (await ids(1, 4, 10)).sort().join();
  const from = await rack.nth(4).boundingBox();
  const to = await page.locator('#table').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(from.x + from.width / 2 + ((to.x + to.width / 2 - from.x - from.width / 2) * i) / 8,
      from.y + from.height / 2 + ((to.y + to.height / 2 - from.y - from.height / 2) * i) / 8);
  }
  await expect(page.locator('.drag-ghost .tile')).toHaveCount(3);
  await expect(page.locator('.drag-count')).toHaveText('3');
  await expect(page.locator('#rack .tile.is-dragging')).toHaveCount(3);
  await page.mouse.up();

  await expect(page.locator('.drag-ghost')).toHaveCount(0);
  await expect(page.locator('#table .set')).toHaveCount(1);
  const onTable = await page.locator('#table .tile').evaluateAll((ts) => ts.map((t) => t.dataset.tile).sort().join());
  expect(onTable).toBe(picked);
  await expect(rack).toHaveCount(11);
  await expect(page.locator('#table .tile.is-fresh')).toHaveCount(3);

  // ביטול אחד מחזיר את שלושתן
  await page.locator('[data-action="undo"]').click();
  await expect(rack).toHaveCount(14);
  await expect(page.locator('#table .tile')).toHaveCount(0);

  // במקלדת: Shift+Enter מוסיף לבחירה, N מניח את כולן כצירוף חדש
  await page.locator('#table').click({ position: { x: 5, y: 5 } }); // פוקוס על הדף, בלי בחירה
  await page.keyboard.press('ArrowLeft'); // מדליק את הסמן
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+Enter');
  await expect(page.locator('#rack .is-selected')).toHaveCount(2);
  await page.keyboard.press('n');
  await expect(page.locator('#table .tile')).toHaveCount(2);
  await expect(rack).toHaveCount(12);
});

/*
 * במגע אין Ctrl: לחיצה ארוכה היא הדרך להוסיף לבחירה. page.mouse לא מדמה
 * את זה (pointerType הוא mouse), ולכן אירועי מגע אמיתיים דרך CDP. הבדיקה
 * הזו תפסה באג: ה-click שאחרי לחיצה ארוכה הגיע לפעמים אחרי ה-setTimeout(0)
 * שהיה אמור לבלוע אותו, וביטל את הבחירה
 */
test('רמי קוב במגע: שלוש לחיצות ארוכות וגרירה אחת', async ({ page, context }) => {
  await page.goto('/rummikub');
  const rack = page.locator('#rack .tile');
  await expect(rack).toHaveCount(14);
  const cdp = await context.newCDPSession(page);
  const center = async (loc) => {
    const r = await loc.boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });

  for (const i of [2, 5, 9]) {
    await touch('touchStart', await center(rack.nth(i)));
    await page.waitForTimeout(600);
    await touch('touchEnd');
    await page.waitForTimeout(80);
  }
  await expect(page.locator('#rack .is-selected')).toHaveCount(3);

  const p = await center(rack.nth(5));
  const tb = await page.locator('#table').boundingBox();
  const q = { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 };
  await touch('touchStart', p);
  for (let i = 1; i <= 10; i++) await touch('touchMove', { x: p.x + ((q.x - p.x) * i) / 10, y: p.y + ((q.y - p.y) * i) / 10 });
  await expect(page.locator('.drag-ghost .tile')).toHaveCount(3);
  await touch('touchEnd');

  await expect(page.locator('#table .tile')).toHaveCount(3);
  await expect(rack).toHaveCount(11);
});

/*
 * המגש חופשי: משבצות ולא שורה. אבן שנגררת למשבצת ריקה נוחתת בדיוק שם,
 * המשבצת שממנה יצאה נשארת ריקה, ושאר האבנים לא זזות
 */
test('רמי קוב: מגש חופשי — גרירה למשבצת ריקה, והקשה על משבצת', async ({ page }) => {
  await page.goto('/rummikub');
  const rack = page.locator('#rack .tile');
  await expect(rack).toHaveCount(14);
  const layout = () => page.locator('#rack > *').evaluateAll((ns) => ns.map((n) => (n.classList.contains('tile') ? n.dataset.tile : '_')).join());

  const before = (await layout()).split(',');
  const holes = page.locator('#rack .rack-slot');
  expect(await holes.count()).toBeGreaterThan(0);
  const targetSlot = Number(await holes.last().getAttribute('data-slot'));
  const moving = await rack.nth(2).getAttribute('data-tile');

  const a = await rack.nth(2).boundingBox();
  const b = await holes.last().boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + a.width / 2 + ((b.x - a.x) * i) / 8, a.y + a.height / 2 + ((b.y - a.y) * i) / 8);
  await expect(page.locator('#rack .rack-slot.is-slot-target')).toHaveCount(1);
  await page.mouse.up();

  const after = (await layout()).split(',');
  expect(after[targetSlot]).toBe(moving);
  expect(after[2], 'המשבצת שממנה יצאה נשארת ריקה').toBe('_');
  // כל השאר — בדיוק במקום
  before.forEach((t, i) => { if (i !== 2 && i !== targetSlot) expect(after[i]).toBe(t); });

  // הקשה: בוחרים אבן, מקישים על משבצת ריקה — והיא שם
  await rack.first().click();
  const tile = await rack.first().getAttribute('data-tile');
  const hole = page.locator('#rack .rack-slot').first();
  const holeSlot = await hole.getAttribute('data-slot');
  await hole.click();
  await expect(page.locator(`#rack .tile[data-slot="${holeSlot}"]`)).toHaveAttribute('data-tile', tile);

  // ביטול מחזיר את הסידור הקודם, כולל הרווח
  await page.locator('[data-action="undo"]').click();
  expect((await layout()).split(',')[targetSlot]).toBe(moving);

  // הסידור שורד רענון
  const kept = await layout();
  await page.reload();
  await expect(rack).toHaveCount(14);
  expect(await layout()).toBe(kept);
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
