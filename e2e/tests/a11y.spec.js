/* =============================================================================
 * a11y — אפס הפרות axe בכל דף
 * -----------------------------------------------------------------------------
 * כל דף, בערכה בהירה וכהה (צבעים שעוברים ניגודיות באחת נכשלים לעתים
 * בשנייה), ובטלפון גם עם חלון "איך משחקים" פתוח — שם יש אזור גלילה
 * שצריך להיות נגיש במקלדת. הרף הוא אפס: הפרה חדשה נכשלת מיד, ולא
 * מצטרפת בשקט לרשימה של "ידועות".
 * =========================================================================== */
'use strict';

const AxeBuilder = require('@axe-core/playwright').default;
const { test, expect, GAMES } = require('./fixtures');

const PAGES = ['/', ...GAMES.map((g) => '/' + g), '/no/such/page'];

/** תקציר קריא של ההפרות — שם הכלל, חומרה, והאלמנטים הראשונים */
const summary = (violations) => violations.map((v) =>
  `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);

async function scan(page) {
  // אנימציות כניסה (שקיפות חלקית) נותנות קריאות ניגודיות שגויות
  await page.waitForTimeout(900);
  const { violations } = await new AxeBuilder({ page }).analyze();
  return summary(violations);
}

for (const scheme of ['light', 'dark']) {
  test.describe(`ערכה ${scheme === 'light' ? 'בהירה' : 'כהה'}`, () => {
    test.use({ colorScheme: scheme, allowErrors: ['404'] });

    for (const path of PAGES) {
      test(`axe: ${path}`, async ({ page }) => {
        await page.goto(path);
        expect(await scan(page)).toEqual([]);
      });
    }
  });
}

test.describe('חלון "איך משחקים" פתוח (ביקור ראשון)', () => {
  test.use({ skipHowTo: false });

  for (const game of GAMES) {
    test(`axe: ${game} + הוראות`, async ({ page }, info) => {
      test.skip(info.project.name !== 'mobile', 'מספיק בפריסה אחת');
      await page.goto('/' + game);
      await expect(page.locator('#helpModal')).toBeVisible();
      expect(await scan(page)).toEqual([]);
    });
  }
});
