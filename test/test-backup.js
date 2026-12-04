/* =============================================================================
 * test/test-backup.js — בדיקות לגיבוי ולשחזור ההתקדמות
 * -----------------------------------------------------------------------------
 *     node test/test-backup.js
 *
 * גיבוי שמחזיר חצי מהנתונים גרוע מגיבוי שלא קיים: המשתמש סומך עליו.
 * לכן הבדיקות כאן מכוונות לשלוש הבטחות:
 *   1. כל מפתח שמשחק כלשהו כותב — נכלל (נבדק מול הקוד עצמו, לא מול רשימה)
 *   2. קובץ פגום או זר לא נוגע בכלום
 *   3. שחזור שנכשל באמצע מחזיר את המצב הקודם במלואו
 * =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
require(path.join(__dirname, '..', 'js', 'backup.js'));

const B = globalThis.Backup;

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

/** localStorage מדומה, עם מכסה אופציונלית בתווים. */
function makeStorage(init, quota) {
  const m = new Map(Object.entries(init || {}));
  const used = () => { let n = 0; m.forEach((v, k) => { n += k.length + v.length; }); return n; };
  return {
    get length() { return m.size; },
    key: (i) => Array.from(m.keys())[i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      v = String(v);
      const prev = m.get(k);
      m.set(k, v);
      if (quota != null && used() > quota) {
        if (prev === undefined) m.delete(k); else m.set(k, prev);
        const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e;
      }
    },
    removeItem: (k) => { m.delete(k); },
    dump: () => Object.fromEntries(m),
  };
}

const J = (o) => JSON.stringify(o);

/* --------------------------------------------------------------------- */

section('כל מפתח שהקוד כותב — נכלל בגיבוי');

{
  const ROOT = path.join(__dirname, '..');
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.name.endsWith('.js')) files.push(abs);
    }
  })(path.join(ROOT, 'js'));
  files.push(path.join(ROOT, 'index.html')); // שאריות — הסקריפט של המרכז עבר ל-js/hub.js

  /* כל מחרוזת בצורה 'משהו.v1.משהו' — כך כל המשחקים בונים את המפתחות */
  const found = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/['"]([a-z0-9]+\.v\d+\.[a-z0-9._]*)['"]/gi)) found.add(m[1]);
  }
  const keys = Array.from(found).filter((k) => k !== B.META_KEY);
  check('נמצאו מפתחות בקוד (הסריקה עצמה עובדת): ' + keys.length, keys.length >= 30);
  const missing = keys.filter((k) => !B.isAppKey(k + (k.endsWith('.') ? 'x' : '')));
  check('אין מפתח שלא מכוסה' + (missing.length ? ' — חסרים: ' + missing.join(', ') : ''), missing.length === 0);
  check('ההוראה "איך משחקים" נכללת', B.isAppKey('howto.seen.sudoku'));
  check('פרטי הגיבוי עצמו לא נכללים', !B.isAppKey(B.META_KEY));
  check('מפתח זר לא נכלל', !B.isAppKey('other-app.token') && !B.isAppKey('sudokux.v1.save'));
}

/* --------------------------------------------------------------------- */

section('יצירה');

{
  const s = makeStorage({
    'sudoku.v1.save.9': J({ values: [1, 2] }),
    'chess.v1.stats': J({ played: 3 }),
    'howto.seen.chess': '1',
    'hub.v1.backup': J({ last: 1 }),
    'unrelated': 'x',
  });
  const b = B.create(s, Date.UTC(2026, 11, 4, 10));
  check('מזהה אפליקציה ופורמט', b.app === 'games-hub' && b.format === 1);
  check('תאריך יצירה', b.created === '2026-12-04T10:00:00.000Z');
  check('בדיוק שלושת מפתחות האתר', J(Object.keys(b.data)) === J(['chess.v1.stats', 'howto.seen.chess', 'sudoku.v1.save.9']));
  check('הערכים נשמרים כמחרוזת גולמית', b.data['chess.v1.stats'] === J({ played: 3 }));
  check('שמות המשחקים בסדר התצוגה', J(B.gamesIn(b.data)) === J(['סודוקו', 'שחמט']));
  check('העדפות בלבד אינן "משחק עם התקדמות"', J(B.gamesIn({ 'sudoku.v1.prefs': J({ theme: 'dark' }) })) === J([]));
  check('שם קובץ עם תאריך', /^games-backup-\d{4}-\d{2}-\d{2}\.json$/.test(B.fileName(Date.UTC(2026, 11, 4, 10))));
}

/* --------------------------------------------------------------------- */

section('אימות קובץ');

{
  const good = J({ app: 'games-hub', format: 1, created: '2026-12-01T08:00:00.000Z',
    data: { 'g2048.v1.stats': J({ best: 2048 }), 'evil.key': J(1) } });
  const r = B.parse(good);
  check('קובץ תקין מתקבל', r.ok && r.count === 1);
  check('מפתח זר מסונן', r.ok && !('evil.key' in r.data));
  check('תאריך הגיבוי נקרא', r.ok && r.created === '2026-12-01T08:00:00.000Z');

  check('ריק נדחה', !B.parse('').ok);
  check('לא JSON נדחה', !B.parse('hello').ok);
  check('JSON של אפליקציה אחרת נדחה', !B.parse(J({ app: 'x', format: 1, data: {} })).ok);
  check('פורמט עתידי נדחה', !B.parse(J({ app: 'games-hub', format: 99, data: { 'chess.v1.stats': '{}' } })).ok);
  check('data שאינו אובייקט נדחה', !B.parse(J({ app: 'games-hub', format: 1, data: [] })).ok);
  check('ערך שאינו מחרוזת נדחה', !B.parse(J({ app: 'games-hub', format: 1, data: { 'chess.v1.stats': { a: 1 } } })).ok);
  check('ערך שאינו JSON תקין נדחה', !B.parse(J({ app: 'games-hub', format: 1, data: { 'chess.v1.stats': '{oops' } })).ok);
  check('גיבוי בלי שום מפתח של האתר נדחה', !B.parse(J({ app: 'games-hub', format: 1, data: { 'x.y': '1' } })).ok);
  check('תאריך פגום לא מפיל', B.parse(J({ app: 'games-hub', format: 1, created: 'nope', data: { 'chess.v1.stats': '{}' } })).created === null);
  check('לכל דחייה יש הודעה בעברית', /[א-ת]/.test(B.parse('hello').error));
}

/* --------------------------------------------------------------------- */

section('שחזור');

{
  const s = makeStorage({
    'chess.v1.save': J({ fen: 'old' }),
    'snake.v1.stats': J({ best: 5 }),
    'hub.v1.backup': J({ last: 7 }),
    'unrelated': 'keep me',
  });
  const r = B.restore(s, { 'chess.v1.save': J({ fen: 'new' }), 'tetris.v1.stats': J({ best: 9 }) });
  const d = s.dump();
  check('הצליח', r.ok);
  check('ערך קיים הוחלף', d['chess.v1.save'] === J({ fen: 'new' }));
  check('ערך חדש נוסף', d['tetris.v1.stats'] === J({ best: 9 }));
  check('מפתח של האתר שלא בגיבוי נמחק (החלפה מלאה, לא מיזוג)', !('snake.v1.stats' in d));
  check('מפתח זר לא נגע', d.unrelated === 'keep me');
  check('פרטי הגיבוי לא נמחקו', d['hub.v1.backup'] === J({ last: 7 }));
}

{
  /* המכסה מספיקה למצב הנוכחי אבל לא לגיבוי הגדול */
  const before = { 'chess.v1.save': J({ fen: 'mine' }), 'snake.v1.stats': J({ best: 5 }) };
  const s = makeStorage(before, 120);
  const big = { 'chess.v1.save': J({ fen: 'x'.repeat(40) }), 'poker.v1.save': J({ y: 'z'.repeat(60) }) };
  const r = B.restore(s, big);
  check('שחזור שחורג מהמכסה נכשל', !r.ok && /מקום/.test(r.error));
  check('והמצב הקודם חזר במלואו', J(s.dump()) === J(before));
}

/* --------------------------------------------------------------------- */

section('תזכורת לגבות');

{
  const DAY = 864e5;
  const now = Date.UTC(2026, 11, 4);
  const empty = makeStorage({ 'sudoku.v1.prefs': J({ theme: 'dark' }) });
  check('בלי התקדמות — אין תזכורת (רק הגדרות)', !B.shouldRemind(empty, { now }));

  const s = makeStorage({ 'chess.v1.stats': J({ played: 1 }) });
  check('התקדמות שלא גובתה — תזכורת', B.shouldRemind(s, { now }));
  check('אחסון קבוע — אין תזכורת', !B.shouldRemind(s, { now, persisted: true }));

  B.writeMeta(s, { last: now - 3 * DAY });
  check('גיבוי מלפני 3 ימים — אין תזכורת', !B.shouldRemind(s, { now }));
  B.writeMeta(s, { last: now - 20 * DAY });
  check('גיבוי מלפני 20 יום — תזכורת', B.shouldRemind(s, { now }));
  B.writeMeta(s, { snoozed: now - DAY });
  check('"לא עכשיו" מלפני יום — אין תזכורת', !B.shouldRemind(s, { now }));
  check('פרטי גיבוי פגומים לא מפילים', (() => { const t = makeStorage({ 'hub.v1.backup': '{bad', 'chess.v1.stats': '{}' }); return B.shouldRemind(t, { now }); })());
}

{
  const now = new Date(2026, 11, 4, 12).getTime();
  check('היום', B.agoText(new Date(2026, 11, 4, 1).getTime(), now) === 'היום');
  check('אתמול — גם אם עברו פחות מ-24 שעות', B.agoText(new Date(2026, 11, 3, 23).getTime(), now) === 'אתמול');
  check('לפני 5 ימים', B.agoText(new Date(2026, 10, 29, 12).getTime(), now) === 'לפני 5 ימים');
  check('אף פעם', B.agoText(0, now) === null);
}

/* --------------------------------------------------------------------- */

console.log('\n' + passed + ' עברו, ' + failed + ' נכשלו');
process.exit(failed ? 1 : 0);
