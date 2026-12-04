/* =============================================================================
 * tools/bump-version.js — גרסאות נכסים אוטומטיות
 * -----------------------------------------------------------------------------
 * הרצה:  node tools/bump-version.js        (מעדכן)
 *        node tools/bump-version.js --check (בודק בלבד, יוצא 1 אם לא מעודכן)
 *
 * הבעיה: ה-?v= בדפי ה-HTML ו-VERSION ב-sw.js היו מספרים שצריך לזכור
 * להעלות ידנית. שכחה אחת = הגולש מקבל CSS ישן עם JS חדש.
 *
 * הפתרון: הגרסה של כל נכס היא 8 תווים מתוך ה-SHA-256 של תוכנו.
 *   - קובץ שלא השתנה שומר על אותה כתובת ולא נפסל מהמטמון לחינם
 *   - קובץ ששונה מקבל כתובת חדשה אוטומטית
 *   - הרצה חוזרת בלי שינויים אינה משנה כלום (אידמפוטנטי)
 *
 * בנוסף רשימת ה-PRECACHE ב-sw.js נבנית מהקבצים שקיימים בפועל, כך שקובץ
 * חדש נכנס לעבודה-ללא-רשת בלי לזכור לרשום אותו.
 * =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const CHECK_ONLY = process.argv.includes('--check');

/**
 * דפי ה-HTML שמקבלים כתובות מגורסאות — מתגלים אוטומטית.
 * רשימה ידנית כבר פספסה דף חדש פעם אחת, וזה בדיוק סוג התחזוקה
 * שהסקריפט הזה נועד לבטל.
 */
const PAGES = fs
  .readdirSync(ROOT)
  .filter((f) => f.endsWith('.html'))
  .sort();

/** תיקיות שאינן חלק מהאתר הפרוס. */
const SKIP_DIRS = new Set(['.git', '.vercel', 'node_modules', 'tools', 'test', 'e2e']);

/* --------------------------------------------------------------------- */

/** נכס אתר = קובץ בסיומת מוכרת, מחוץ לתיקיות שאינן נפרסות. */
const isAsset = (rel) =>
  rel !== 'sw.js' && // sw.js מנוהל ע"י הדפדפן ואינו נטען עם ?v=
  !rel.split('/').some((part) => part.startsWith('.') || SKIP_DIRS.has(part)) &&
  /\.(css|js|svg|png|webmanifest|woff2)$/.test(rel);

/**
 * רשימת הנכסים לקוחה מ-git ולא מסריקת הדיסק. סריקת דיסק אספה גם קבצים
 * שב-.gitignore (צילום מסך זמני בשם light.png נכנס כך ל-PRECACHE ולגרסה
 * הכוללת), כלומר ה-hash היה תלוי במחשב שהריץ את הסקריפט ולא בתוכן המאגר.
 * בלי git (עותק שהורד כ-zip) חוזרים לסריקת הדיסק.
 */
function collectAssets() {
  try {
    const out = require('child_process').execFileSync(
      'git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return out.split('\0').filter(Boolean)
      .filter((rel) => fs.existsSync(path.join(ROOT, rel)))
      .filter(isAsset);
  } catch (e) {
    return walk(ROOT, [], '').filter(isAsset);
  }
}

function walk(dir, out, base) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = base ? base + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out, rel);
    } else {
      out.push(rel);
    }
  }
  return out;
}

const hashOf = (rel) =>
  crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 8);

/* --------------------------------------------------------------------- */

const assets = collectAssets().sort();
const hashes = new Map(assets.map((a) => [a, hashOf(a)]));

/*
 * גם url() בתוך CSS (הגופנים) מקבל ?v=. בלי זה הגופן נשאר בכתובת קבועה,
 * ואי אפשר היה לתת לו מטמון ארוך (immutable ב-vercel.json) — גופן שהוחלף
 * לא היה מגיע למי שכבר ביקר. ה-hash של קובץ CSS מחושב *אחרי* העדכון,
 * כך שגופן חדש משנה גם את הכתובת של ה-CSS שמפנה אליו.
 */
const cssOut = new Map();
for (const css of assets.filter((a) => a.endsWith('.css'))) {
  const src = fs.readFileSync(path.join(ROOT, css), 'utf8');
  const out = src.replace(/url\((['"]?)([^'")?#:]+)(\?v=[^'")]*)?\1\)/g, (full, q, ref) => {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(css), ref));
    if (!hashes.has(target) || target.endsWith('.css')) return full;
    return `url(${q}${ref}?v=${hashes.get(target)}${q})`;
  });
  cssOut.set(css, out);
  hashes.set(css, crypto.createHash('sha256').update(out).digest('hex').slice(0, 8));
}

/** גרסה כוללת — משתנה אם *משהו* השתנה. משמשת כשם המטמון ב-sw.js. */
const globalVersion = crypto
  .createHash('sha256')
  .update(assets.map((a) => a + ':' + hashes.get(a)).join('\n'))
  .digest('hex')
  .slice(0, 8);

const changes = [];

function write(rel, next) {
  const abs = path.join(ROOT, rel);
  const prev = fs.readFileSync(abs, 'utf8');
  if (prev === next) return false;
  changes.push(rel);
  if (!CHECK_ONLY) fs.writeFileSync(abs, next);
  return true;
}

cssOut.forEach((out, css) => write(css, out));

/* ------------------------- עדכון דפי ה-HTML -------------------------- */

for (const page of PAGES) {
  let html = fs.readFileSync(path.join(ROOT, page), 'utf8');

  // כל href/src שמצביע לנכס מקומי מוכר מקבל את ה-hash שלו.
  // כתובות חיצוניות, data: ועוגנים אינם תואמים ולכן לא נגעים.
  html = html.replace(/(href|src)="([^":?#]+)(\?v=[^"]*)?"/g, (full, attr, file) => {
    // גם נתיב מוחלט (/css/theme.css) — דף 404 מוגש בכל עומק כתובת, ושם
    // נתיב יחסי היה מצביע לתיקייה שלא קיימת
    const key = file.replace(/^\.?\//, '');
    if (!hashes.has(key)) return full;
    return `${attr}="${file}?v=${hashes.get(key)}"`;
  });

  // הגרסה הכוללת בכל דף — sw-register.js משווה אותה לגרסה של ה-Service
  // Worker כדי לדעת אם להציע רענון
  const meta = `<meta name="app-version" content="${globalVersion}">`;
  if (/<meta name="app-version" content="[^"]*">/.test(html)) {
    html = html.replace(/<meta name="app-version" content="[^"]*">/, meta);
  } else {
    html = html.replace(/(<meta charset="[^"]*">)/i, `$1\n  ${meta}`);
  }

  write(page, html);
}

/* ---------------------------- עדכון sw.js ---------------------------- */

let sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${globalVersion}';`);

// PRECACHE נבנה מהקבצים שקיימים בפועל. נכסים נשמרים בכתובת המגורסת
// בדיוק כפי שהדפים מבקשים אותם (?v=hash): ה-fetch handler משווה כתובת
// מגורסת במדויק, ולכן רשומה בלי ?v= לא הייתה נמצאת כשאין רשת — ודף שלא
// ביקרו בו קודם נטען בלי CSS ו-JS. בקשה בלי ?v= (גופנים מתוך CSS,
// אייקונים מה-manifest) מוצאת אותם בכל זאת, כי שם ההשוואה היא ignoreSearch.
const precache = ['./']
  .concat(PAGES)
  .concat(assets.map((a) => a + '?v=' + hashes.get(a)));
const list = precache.map((p) => `  '${p}',`).join('\n');
sw = sw.replace(/const PRECACHE = \[[\s\S]*?\n\];/, `const PRECACHE = [\n${list}\n];`);

write('sw.js', sw);

/* -------------------------------- דיווח ------------------------------ */

console.log(`נכסים: ${assets.length} · גרסה כוללת: ${globalVersion}`);

if (!changes.length) {
  console.log('הכול מעודכן.');
  process.exit(0);
}

if (CHECK_ONLY) {
  console.error('לא מעודכן. יש להריץ: node tools/bump-version.js');
  changes.forEach((c) => console.error('  - ' + c));
  process.exit(1);
}

console.log('עודכנו:');
changes.forEach((c) => console.log('  - ' + c));
