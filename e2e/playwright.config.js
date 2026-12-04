/* =============================================================================
 * e2e/playwright.config.js
 * -----------------------------------------------------------------------------
 *     cd e2e && npm ci && npx playwright install chromium && npx playwright test
 *
 * הבדיקות רצות מול e2e/server.js — שרת שמתנהג כמו Vercel (cleanUrls, 404,
 * והכותרות מ-vercel.json כולל ה-CSP של הכתובת הראשית). ברירת המחדל היא
 * טלפון: רוב השחקנים משחקים בטלפון, והפריסה שם הצפופה ביותר.
 * =========================================================================== */
'use strict';

const { defineConfig, devices } = require('@playwright/test');

const PORT = 4173;

module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:' + PORT,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'mobile',
      // Pixel 7 ולא iPhone: ב-CI מותקן רק Chromium, ו-iPhone מוגדר ל-WebKit
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
      // במחשב — רק מה שתלוי בפריסה ובמקלדת
      testMatch: /(a11y|keyboard|smoke|play)\.spec\.js/,
    },
  ],
  webServer: {
    command: 'node server.js --port ' + PORT,
    url: 'http://localhost:' + PORT + '/',
    reuseExistingServer: !process.env.CI,
  },
});
