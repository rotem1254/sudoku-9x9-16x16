/* =============================================================================
 * test/test-local-store.js — האחסון המשותף לכל המשחקים
 * -----------------------------------------------------------------------------
 *     node test/test-local-store.js
 *
 * 12 משחקים שומרים דרכו, ולכן כל הבטחה שלו נבדקת: אחסון חסום, מכסה מלאה,
 * JSON פגום — המשחק ממשיך, והקריאה מחזירה את ברירת המחדל.
 * =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'js', 'local-store.js');
let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

function memory(quota) {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (quota != null && String(v).length > quota) {
        const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
      }
      m.set(k, String(v));
    },
    removeItem: (k) => { m.delete(k); },
  };
}

/** טוען את המודול מחדש מול localStorage נתון (הבדיקה אם הוא זמין רצה בטעינה) */
function load(ls) {
  if (ls === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = ls;
  delete require.cache[FILE];
  return require(FILE);
}

section('אחסון תקין');
{
  const ls = memory();
  const s = load(ls);
  check('זמין', s.ok === true);
  check('בדיקת הזמינות לא משאירה שאריות', ls.m.size === 0);
  check('כתיבה מחזירה true', s.write('a.v1', { n: 1, list: [1, 2] }) === true);
  check('נשמר כ-JSON', ls.m.get('a.v1') === '{"n":1,"list":[1,2]}');
  const r = s.read('a.v1', null);
  check('קריאה מחזירה את הערך', r && r.n === 1 && r.list.length === 2);
  check('מפתח חסר → ברירת מחדל', s.read('missing', 7) === 7);
  s.remove('a.v1');
  check('מחיקה', !ls.m.has('a.v1') && s.read('a.v1', 'x') === 'x');
  check('גם window.LocalStore מוגדר', globalThis.LocalStore === s);
}

section('JSON פגום');
{
  const ls = memory();
  const s = load(ls);
  ls.m.set('bad', '{nope');
  check('קריאה של ערך פגום → ברירת מחדל, בלי חריגה', s.read('bad', 'fb') === 'fb');
  ls.m.set('empty', '');
  check('מחרוזת ריקה → ברירת מחדל', s.read('empty', 3) === 3);
}

section('מכסה מלאה');
{
  const ls = memory(20);
  const s = load(ls);
  check('עדיין "זמין" (הבדיקה קטנה)', s.ok === true);
  let threw = false;
  let res;
  try { res = s.write('big', 'x'.repeat(100)); } catch (e) { threw = true; }
  check('כתיבה גדולה לא זורקת', !threw);
  check('ומחזירה false', res === false);
  check('ולא נשמרה', !ls.m.has('big'));
}

section('אחסון חסום (גלישה פרטית / הגדרות)');
{
  const blocked = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('SecurityError'); },
    removeItem() { throw new Error('SecurityError'); },
  };
  const s = load(blocked);
  check('לא זמין', s.ok === false);
  let threw = false;
  let r, w;
  try { r = s.read('k', 'fb'); w = s.write('k', 1); s.remove('k'); } catch (e) { threw = true; }
  check('אף פעולה לא זורקת', !threw);
  check('קריאה → ברירת מחדל', r === 'fb');
  check('כתיבה → false', w === false);
}

section('אין localStorage בכלל');
{
  const s = load(undefined);
  check('לא זמין, בלי חריגה בטעינה', s.ok === false);
  check('קריאה → ברירת מחדל', s.read('k', 5) === 5);
}

section('כל המשחקים משתמשים בעותק המשותף');
{
  const root = path.join(__dirname, '..');
  const games = fs.readdirSync(path.join(root, 'js'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, 'js', d.name, 'ui.js')))
    .map((d) => d.name);
  for (const g of games) {
    const src = fs.readFileSync(path.join(root, 'js', g, 'ui.js'), 'utf8');
    if (!/\bstore\.(read|write|remove)\(/.test(src)) continue;
    const page = fs.readFileSync(path.join(root, g + '.html'), 'utf8');
    const iStore = page.indexOf('js/local-store.js');
    const iUi = page.indexOf('js/' + g + '/ui.js');
    check(g + ': בלי עותק פרטי, והסקריפט נטען לפני המשחק',
      /const store = window\.LocalStore;/.test(src) && !/const store = \{/.test(src) && iStore > 0 && iStore < iUi);
  }
}

console.log(`\n${passed} עברו, ${failed} נכשלו`);
process.exit(failed ? 1 : 0);
