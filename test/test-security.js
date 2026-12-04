/* =============================================================================
 * test/test-security.js — מדיניות האבטחה והמטמון (vercel.json)
 * -----------------------------------------------------------------------------
 *     node test/test-security.js
 *
 * ה-CSP אוסר כל סקריפט inline. זו ההגנה העיקרית מפני הזרקת קוד — וגם
 * מלכודת: סקריפט inline או onclick="" שמישהו יוסיף בעתיד יעבוד מקומית
 * (שם אין כותרות) וייכשל בשקט רק באתר האמיתי. הבדיקות כאן תופסות את זה
 * לפני הפריסה, וגם שומרות על ההבטחות של כותרות המטמון.
 * =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

const conf = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const rules = conf.headers || [];
const PROD = 'sudoku-9x9-16x16.vercel.app';

const conflicts = new Set();

/** הכותרות שבקשה מקבלת — מדמה את Vercel: כל הכללים התואמים, לפי הסדר. */
function headersFor(pathname, query, host) {
  const out = {};
  const ok = (c) => (c.type === 'query' ? c.key in query : c.type === 'host' ? new RegExp('^' + c.value + '$').test(host) : false);
  for (const r of rules) {
    if (!new RegExp('^' + r.source + '$').test(pathname)) continue;
    if (r.has && !r.has.every(ok)) continue;
    if (r.missing && r.missing.some(ok)) continue;
    for (const h of r.headers) {
      // שני כללים שקובעים את אותה כותרת = תוצאה שתלויה בסדר העדיפויות של
      // Vercel. הכללים כאן בנויים כך שזה לא קורה (has/missing משלימים)
      if (h.key in out && out[h.key] !== h.value) conflicts.add(h.key + ' ב-' + pathname);
      out[h.key] = h.value;
    }
  }
  return out;
}

const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
const jsFiles = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs); else if (e.name.endsWith('.js')) jsFiles.push(abs);
  }
})(path.join(ROOT, 'js'));
jsFiles.push(path.join(ROOT, 'sw.js'));

/* --------------------------------------------------------------------- */
section('דפים שה-CSP לא ישבור');

for (const page of pages) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const inline = (html.match(/<script\b(?![^>]*\bsrc=)[^>]*>/g) || []);
  const handlers = html.match(/\son[a-z]+\s*=\s*["']/gi) || [];
  const jsUrls = html.match(/(href|src)\s*=\s*["']\s*javascript:/gi) || [];
  const external = html.match(/(?:src|href)="(https?:)?\/\/[^"]+"/g) || [];
  // מותר: קישורים קנוניים ותגיות שיתוף (meta/link) — לא נטענים כקוד
  const loaded = external.filter((m) => !/canonical|og:|twitter:/.test(html.slice(Math.max(0, html.indexOf(m) - 80), html.indexOf(m))));
  check(`${page}: אין <script> inline`, inline.length === 0);
  check(`${page}: אין on…="" בתוך ה-HTML`, handlers.length === 0);
  check(`${page}: אין javascript: בכתובות`, jsUrls.length === 0);
  check(`${page}: לא נטען שום קוד או עיצוב מאתר אחר`, loaded.length === 0);
}

{
  const bad = jsFiles.filter((f) => /\beval\s*\(|new Function\s*\(|set(?:Timeout|Interval)\s*\(\s*['"`]/.test(fs.readFileSync(f, 'utf8')));
  check('אין eval / new Function / setTimeout עם מחרוזת' + (bad.length ? ' — ' + bad.map((f) => path.relative(ROOT, f)).join(', ') : ''), bad.length === 0);
  const onAttr = jsFiles.filter((f) => /innerHTML[^;]*\son[a-z]+=/.test(fs.readFileSync(f, 'utf8')));
  check('אין on…="" בתוך innerHTML' + (onAttr.length ? ' — ' + onAttr.map((f) => path.relative(ROOT, f)).join(', ') : ''), onAttr.length === 0);
}

/* --------------------------------------------------------------------- */
section('כותרות אבטחה');

for (const [label, host] of [['באתר', PROD], ['בתצוגה מקדימה', 'x-git-branch.vercel.app']]) {
  const h = headersFor('/sudoku', {}, host);
  const csp = h['Content-Security-Policy'] || '';
  const dir = (name) => (csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(name + ' ')) || '');
  check(`${label}: יש CSP`, !!csp);
  check(`${label}: script-src בלי unsafe-inline ובלי unsafe-eval`, /^script-src 'self'/.test(dir('script-src')) && !/unsafe/.test(dir('script-src')));
  check(`${label}: אין הטמעה באתר אחר (frame-ancestors 'none')`, dir('frame-ancestors') === "frame-ancestors 'none'");
  check(`${label}: object-src 'none' ו-base-uri 'self'`, dir('object-src') === "object-src 'none'" && dir('base-uri') === "base-uri 'self'");
  check(`${label}: nosniff, X-Frame-Options, Referrer-Policy`, h['X-Content-Type-Options'] === 'nosniff' && h['X-Frame-Options'] === 'DENY' && !!h['Referrer-Policy']);
}
{
  const prod = headersFor('/', {}, PROD)['Content-Security-Policy'];
  check('באתר עצמו ה-CSP לא מתיר שום דומיין חיצוני', !/https?:|wss?:/.test(prod.replace('upgrade-insecure-requests', '')));
  check('Permissions-Policy חוסם מצלמה, מיקרופון ומיקום', /camera=\(\)/.test(headersFor('/', {}, PROD)['Permissions-Policy']) && /microphone=\(\)/.test(headersFor('/', {}, PROD)['Permissions-Policy']) && /geolocation=\(\)/.test(headersFor('/', {}, PROD)['Permissions-Policy']));
}

/* --------------------------------------------------------------------- */
section('מטמון');

const cc = (p, q) => headersFor(p, q || {}, PROD)['Cache-Control'];
check('נכס עם ?v= — שנה, immutable', cc('/css/theme.css', { v: 'abc' }) === 'public, max-age=31536000, immutable');
check('גופן עם ?v= — שנה', /immutable/.test(cc('/fonts/rubik-hebrew.woff2', { v: 'abc' })));
check('נכס בלי ?v= — בדיקה מחדש בכל טעינה', /must-revalidate/.test(cc('/css/theme.css')));
check('דף (כתובת נקייה) — בדיקה מחדש בכל טעינה', /must-revalidate/.test(cc('/sudoku')) && /max-age=0/.test(cc('/sudoku')));
check('sw.js — לעולם לא נשמר לזמן ארוך', /max-age=0/.test(cc('/sw.js')));

/*
 * immutable בטוח רק אם *כל* הפניה לנכס נושאת ?v= שמשתנה עם התוכן. אחרת
 * קובץ שהשתנה לא יגיע לעולם למי שכבר ביקר.
 */
{
  const missing = [];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
    for (const m of html.matchAll(/(?:href|src)="(\/?(?:css|js|fonts)\/[^"]+)"/g)) if (!/\?v=[0-9a-f]{8}$/.test(m[1])) missing.push(page + ': ' + m[1]);
  }
  for (const css of fs.readdirSync(path.join(ROOT, 'css'))) {
    const src = fs.readFileSync(path.join(ROOT, 'css', css), 'utf8');
    for (const m of src.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) if (!/^data:/.test(m[2]) && !/\?v=[0-9a-f]{8}$/.test(m[2])) missing.push('css/' + css + ': ' + m[2]);
  }
  check('כל הפניה ל-CSS, JS וגופן נושאת ?v=' + (missing.length ? ' — חסר: ' + missing.slice(0, 5).join(', ') : ''), missing.length === 0);
}

check('אף כותרת לא נקבעת בשני כללים סותרים' + (conflicts.size ? ' — ' + Array.from(conflicts).join(', ') : ''), conflicts.size === 0);

/* --------------------------------------------------------------------- */
section('הודעת "יש גרסה חדשה"');

{
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const v = (sw.match(/const VERSION = '([0-9a-f]+)'/) || [])[1];
  const off = pages.filter((p) => !fs.readFileSync(path.join(ROOT, p), 'utf8').includes(`<meta name="app-version" content="${v}">`));
  check('כל דף נושא את הגרסה של ה-Service Worker' + (off.length ? ' — לא: ' + off.join(', ') : ''), !!v && off.length === 0);
  check('ה-Service Worker עונה על שאלת הגרסה', /type === 'version'/.test(sw) && /postMessage\(VERSION\)/.test(sw));
}

console.log('\n' + passed + ' עברו, ' + failed + ' נכשלו');
process.exit(failed ? 1 : 0);
