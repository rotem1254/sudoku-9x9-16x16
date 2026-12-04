/* =============================================================================
 * e2e/server.js — שרת מקומי שמתנהג כמו Vercel
 * -----------------------------------------------------------------------------
 *     node e2e/server.js [--port 4173] [--root ..] [--host <שם>]
 *
 * http.server של פייתון מגיש קבצים, אבל לא כמו האתר האמיתי — ושלושה באגים
 * בפרויקט הזה נבעו בדיוק מההבדל:
 *   - cleanUrls: ‏sudoku.html מחזיר 308 אל ‎/sudoku (שבר בעבר את העבודה
 *     ללא רשת לגמרי)
 *   - דף 404 משלנו, בכל עומק כתובת
 *   - הכותרות מ-vercel.json, ובראשן ה-CSP: סקריפט inline שעובד מקומית
 *     נחסם רק באתר
 *
 * לכן הבדיקות רצות מול השרת הזה. הכותרות נקראות מ-vercel.json עצמו בכל
 * בקשה — אין עותק שני שיכול להתיישן. --host קובע לאיזה מארח הבקשות
 * "מגיעות" (ברירת המחדל: הכתובת הראשית, כלומר ה-CSP הקפדני).
 *
 * אפשר גם להפעיל מתוך בדיקה: ‏const s = await start({ port, root }) …
 * ‏await s.close() — כך בדיקת העבודה-ללא-רשת "מכבה את השרת" באמת.
 * =========================================================================== */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PROD_HOST = 'sudoku-9x9-16x16.vercel.app';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

/** האם תנאי has/missing של Vercel מתקיים. */
function matches(cond, url, host) {
  const re = (v) => new RegExp('^' + v + '$');
  if (cond.type === 'query') {
    const v = url.searchParams.get(cond.key);
    return v !== null && (cond.value === undefined || re(cond.value).test(v));
  }
  if (cond.type === 'host') return re(cond.value).test(host);
  return false;
}

/** הכותרות של בקשה: כל הכללים התואמים ב-vercel.json, לפי הסדר. */
function headersFor(root, url, host) {
  const conf = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const out = {};
  for (const r of conf.headers || []) {
    if (!new RegExp('^' + r.source + '$').test(url.pathname)) continue;
    if (r.has && !r.has.every((c) => matches(c, url, host))) continue;
    if (r.missing && r.missing.some((c) => matches(c, url, host))) continue;
    for (const h of r.headers) out[h.key] = h.value;
  }
  return out;
}

function start(opts = {}) {
  const root = path.resolve(opts.root || path.join(__dirname, '..'));
  const host = opts.host || PROD_HOST;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    let p = decodeURIComponent(url.pathname);

    // cleanUrls: ‏‎/x.html ← 308 ← ‏‎/x, ו-‎/index.html ← ‎/
    if (p.endsWith('.html')) {
      res.writeHead(308, { Location: p.replace(/\/index\.html$/, '/').replace(/\.html$/, '') + url.search });
      return res.end();
    }
    if (p.endsWith('/')) p += 'index.html';
    else if (!path.extname(p)) p += '.html';

    const file = path.join(root, p);
    let status = 200;
    let body;
    let type;
    if (!file.startsWith(root) || p.split('/').some((s) => s.startsWith('.'))) {
      status = 404;
    } else {
      try { body = fs.readFileSync(file); type = TYPES[path.extname(file)] || 'application/octet-stream'; }
      catch (e) { status = 404; }
    }
    if (status === 404) { body = fs.readFileSync(path.join(root, '404.html')); type = TYPES['.html']; }

    const headers = Object.assign({ 'Content-Type': type }, headersFor(root, url, host));
    if (/gzip/.test(req.headers['accept-encoding'] || '') && /text|javascript|json|svg|xml/.test(type)) {
      body = zlib.gzipSync(body);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(status, headers);
    res.end(body);
  });

  return new Promise((resolve) => {
    server.listen(opts.port || 0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        port,
        url: 'http://localhost:' + port,
        /** סוגר גם חיבורים פתוחים — אחרת הדפדפן ממשיך לקבל תשובות */
        close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
      });
    });
  });
}

module.exports = { start, headersFor, PROD_HOST };

if (require.main === module) {
  const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
  start({ port: Number(arg('port', 4173)), root: arg('root'), host: arg('host') })
    .then((s) => console.log('serving ' + s.url));
}
