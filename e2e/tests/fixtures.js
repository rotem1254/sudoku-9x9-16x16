/* =============================================================================
 * e2e/tests/fixtures.js — מה שמשותף לכל הבדיקות
 * -----------------------------------------------------------------------------
 * כל בדיקה מקבלת `page` ששומר אוטומטית שלושה סוגי תקלות, ונכשלת בסופה אם
 * היה אחד מהם — גם אם הבדיקה עצמה לא חיפשה אותו:
 *   - שגיאת JS שלא נתפסה
 *   - console.error
 *   - הפרת CSP (סקריפט inline, משאב מדומיין אחר) — אלה לא נראות בשום
 *     מקום אחר, ובאתר האמיתי פשוט "משהו לא עובד"
 *
 * בדיקה שמצפה לשגיאה (דף 404 מחזיר 404) מסננת אותה ב-allowErrors.
 * =========================================================================== */
'use strict';

const base = require('@playwright/test');

const GAMES = ['sudoku', 'solitaire', 'rummikub', 'blockblast', '2048', 'bubbles', 'mahjong',
  'tetris', 'snake', 'chess', 'blackjack', 'poker', 'backgammon'];

const test = base.test.extend({
  /** תבניות של שגיאות צפויות (מחרוזת או RegExp) */
  allowErrors: [[], { option: true }],

  /** בלי חלון "איך משחקים" שנפתח בביקור הראשון — אלא אם בדיקה רוצה אותו */
  skipHowTo: [true, { option: true }],

  page: async ({ page, allowErrors, skipHowTo }, use) => {
    const problems = [];
    const allowed = (msg) => allowErrors.some((a) => (a instanceof RegExp ? a.test(msg) : msg.includes(a)));
    page.on('pageerror', (e) => problems.push('JS: ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !allowed(m.text())) problems.push('console: ' + m.text());
      // אזהרה על הכותרות עצמן (תכונה לא מוכרת ב-Permissions-Policy וכד')
      // היא באג בתצורה, גם אם הדף עובד
      if (m.type() === 'warning' && /Permissions-Policy|Content Security Policy|Content-Security-Policy/i.test(m.text())) problems.push('header: ' + m.text());
    });
    await page.exposeFunction('__cspViolation', (msg) => problems.push('CSP: ' + msg));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolation(e.violatedDirective + ' ' + e.blockedURI + ' @' + (e.sourceFile || '').split('/').pop() + ':' + e.lineNumber);
      });
    });
    if (skipHowTo) {
      await page.addInitScript((games) => {
        try { for (const g of games) localStorage.setItem('howto.seen.' + g, '1'); } catch (e) { /* דף שגיאה */ }
      }, GAMES);
    }

    await use(page);

    base.expect(problems, 'שגיאות JS / console / CSP בזמן הבדיקה').toEqual([]);
  },
});

module.exports = { test, expect: base.expect, GAMES };
