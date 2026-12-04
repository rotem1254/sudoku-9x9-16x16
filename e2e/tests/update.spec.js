/* =============================================================================
 * update — הודעת "יש גרסה חדשה"
 * -----------------------------------------------------------------------------
 * פריסה מדומה: עותק של האתר בתיקייה זמנית, עם שרת משלו. "פריסה" = שינוי
 * בקובץ + bump-version, בדיוק כמו בקומיט אמיתי. שני התרחישים שחשובים:
 *   1. דף ישן פתוח בזמן פריסה — ההודעה מופיעה, ו"רענון" מביא את החדש
 *   2. כניסה רגילה אחרי פריסה — הדף כבר חדש, ואסור להציג הודעה (זו המלכודת:
 *      גם כאן ה-Service Worker מתחלף בזמן שהדף פתוח)
 * =========================================================================== */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { test, expect } = require('./fixtures');
const { start } = require('../server');

const ROOT = path.join(__dirname, '..', '..');
const SKIP = new Set(['.git', 'e2e', 'node_modules', 'test', '.github', '.claude']);

function copySite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'games-site-'));
  for (const name of fs.readdirSync(ROOT)) {
    if (!SKIP.has(name)) fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  }
  return dir;
}

let deploys = 0;
function deploy(dir) {
  fs.appendFileSync(path.join(dir, 'js', 'howto.js'), `\n/* deploy ${++deploys} */\n`);
  execFileSync(process.execPath, [path.join(dir, 'tools', 'bump-version.js')], { cwd: dir, stdio: 'ignore' });
}

const pageVersion = (page) => page.locator('meta[name="app-version"]').getAttribute('content');
const swVersion = (page) => page.evaluate(() => new Promise((resolve) => {
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => resolve(e.data);
  navigator.serviceWorker.controller.postMessage({ type: 'version' }, [ch.port2]);
}));
const checkForUpdate = (page) => page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));

test('דף ישן מקבל הודעה; דף חדש לא', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Service Worker — פעם אחת מספיקה');
  test.setTimeout(90_000);
  const dir = copySite();
  const server = await start({ root: dir });
  try {
    await page.goto(server.url + '/sudoku');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.waitForTimeout(500);
    await expect(page.locator('.update-bar'), 'התקנה ראשונה — אין מה לעדכן').toHaveCount(0);

    // 1. פריסה בזמן שהדף פתוח
    deploy(dir);
    const old = await pageVersion(page);
    await checkForUpdate(page);
    const bar = page.locator('.update-bar');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await expect(bar).toHaveAttribute('role', 'status');
    await Promise.all([page.waitForNavigation(), bar.getByRole('button', { name: 'רענון' }).click()]);
    expect(await pageVersion(page)).not.toBe(old);
    await expect(page.locator('.update-bar')).toHaveCount(0);

    // 2. פריסה, ואז כניסה רגילה
    deploy(dir);
    await page.reload();
    await expect.poll(async () => (await swVersion(page)) === (await pageVersion(page)), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(800);
    await expect(page.locator('.update-bar'), 'הדף כבר חדש — הודעה כאן הייתה שקרית').toHaveCount(0);

    // "לא עכשיו"
    deploy(dir);
    await checkForUpdate(page);
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await bar.getByRole('button', { name: 'לא עכשיו' }).click();
    await expect(page.locator('.update-bar')).toHaveCount(0);
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
