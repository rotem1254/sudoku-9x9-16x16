/* =============================================================================
 * test/test-daily.js — בדיקות לאתגר היומי
 * -----------------------------------------------------------------------------
 *     node test/test-daily.js
 *
 * "אותו לוח לכולם" היא הבטחה שאין שרת שמקיים אותה — רק דטרמיניזם. לכן:
 *   1. הלוח של תאריך קבוע נעול כאן. שינוי במחולל שמשנה את הלוחות היומיים
 *      ייכשל, ומי שמשנה יחליט במודע (ויעדכן את הערך).
 *   2. הרצף נבדק על הגבולות שבהם קל לטעות: יום שעוד לא נפתר, חור ברצף,
 *      מעבר חודש ושעון קיץ.
 * =========================================================================== */
'use strict';

const path = require('path');
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
require(path.join(__dirname, '..', 'js', 'daily.js'));

const Core = globalThis.SudokuCore;
const Game = globalThis.SudokuGame;
const D = globalThis.SudokuDaily;

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

(async () => {
  /* ------------------------------------------------------------------- */
  section('תאריכים ולוח זמנים');

  check('מפתח תאריך מקומי', D.dateKey(new Date(2026, 11, 4, 23, 59)) === '2026-12-04');
  check('האתגר הראשון הוא #1', D.number('2026-12-04') === 1);
  check('ספירה לאורך מעבר שנה', D.number('2027-01-01') === 29);
  check('יום קודם — מעבר חודש', D.prevKey('2027-03-01') === '2027-02-28');
  check('יום קודם — שנה מעוברת', D.prevKey('2028-03-01') === '2028-02-29');
  check('יום קודם — ליל שעון קיץ', D.prevKey('2027-03-27') === '2027-03-26');
  check('4.12.2026 הוא יום שישי — קשה', D.dayName('2026-12-04') === 'יום שישי' && D.difficultyFor('2026-12-04') === 'hard');
  check('שבת — מומחה', D.difficultyFor('2026-12-05') === 'expert');
  check('ראשון — קל', D.difficultyFor('2026-12-06') === 'easy');
  check('זרעים שונים לימים שונים', D.seedFor('2026-12-04') !== D.seedFor('2026-12-05'));

  /* ------------------------------------------------------------------- */
  section('אותו לוח לכולם');

  const a = await D.generate('2026-12-04');
  const b = await D.generate('2026-12-04');
  check('שתי יצירות של אותו יום זהות', a.puzzle.join('') === b.puzzle.join(''));
  check('הלוח נעול (שינוי במחולל ישנה את האתגרים של כולם)',
    a.puzzle.join('') === '804000000009003600000470052000098000000260483000004100903500008041000000005130040');
  check('9×9 קלאסי ברמת היום', a.size === 9 && a.variant === 'classic' && a.difficulty === 'hard');
  check('מסומן כיומי', a.daily === '2026-12-04');
  check('פתרון יחיד', Core.hasUniqueSolution(Int32Array.from(a.puzzle), 9, 200000));
  const c = await D.generate('2026-12-05');
  check('יום אחר — לוח אחר', c.puzzle.join('') !== a.puzzle.join(''));

  /* בלי deterministic, תקציב זמן קצר עוצר את ההסרה מוקדם — כך נראה
     טלפון איטי. עם deterministic הוא מגיע לאותו לוח בדיוק */
  const realNow = Date.now;
  let t = 0;
  Date.now = () => (t += 5000);
  try {
    const slowFree = await Core.generatePuzzle(9, 'hard', { seed: D.seedFor('2026-12-04') });
    const slowDet = await Core.generatePuzzle(9, 'hard', { seed: D.seedFor('2026-12-04'), deterministic: true });
    check('מכשיר איטי בלי deterministic — לוח אחר (זו הבעיה)', slowFree.puzzle.join('') !== a.puzzle.join(''));
    check('מכשיר איטי עם deterministic — אותו לוח', slowDet.puzzle.join('') === a.puzzle.join(''));
  } finally {
    Date.now = realNow;
  }

  /* ------------------------------------------------------------------- */
  section('סימוני רמזים וטעויות במשחק');

  {
    const g = new Game(a);
    const empty = a.puzzle.findIndex((v) => v === 0);
    const wrong = (a.solution[empty] % 9) + 1;
    g.setValue(empty, wrong);
    g.erase(empty);
    check('טעות נשארת מסומנת גם אחרי מחיקה', g.marks[empty] === 2);
    g.undo();
    check('וגם אחרי ביטול', g.marks[empty] === 2);
    const r = g.hint(empty);
    check('רמז מסומן', r.ok && (g.marks[empty] & 1) === 1);
    const back = Game.deserialize(JSON.parse(JSON.stringify(g.serialize())));
    check('הסימונים והתאריך נשמרים ונטענים', back.marks[empty] === 3 && back.daily === '2026-12-04');

    g.restart({ keepScore: true });
    check('התחלה מחדש ביומי שומרת טעויות, רמזים וסימונים',
      g.mistakes === 1 && g.hintsUsed === 1 && g.marks[empty] === 3 && g.values[empty] === 0);
    g.solveAll();
    g.restart({ keepScore: true });
    check('מי שהמחשב פתר לו נשאר מסומן גם אחרי התחלה מחדש ביומי', g.solvedByComputer && !g.finished);
    g.restart();
    check('התחלה מחדש רגילה מאפסת הכול', g.mistakes === 0 && g.marks[empty] === 0 && !g.solvedByComputer);
  }

  /* ------------------------------------------------------------------- */
  section('רשת השיתוף');

  {
    const marks = new Uint8Array(81);
    marks[0] = 1;            // תיבה 0 (שמאל-למעלה) — רמז
    marks[4 * 9 + 4] = 2;    // תיבה 4 (מרכז) — טעות
    marks[8 * 9 + 8] = 3;    // תיבה 8 — גם וגם: טעות גוברת
    check('צבע לכל תיבה', D.boxGrid(marks) === 'ygg/grg/ggr');
    const text = D.shareText('2026-12-04', { t: 462, d: 'hard', g: 'ygg/grg/ggr' }, { streak: 3, url: 'https://x/sudoku?daily' });
    const lines = text.split('\n');
    check('כותרת עם מספר ורמה', lines[0] === 'סודוקו יומי #1 · קשה');
    check('זמן ורצף', lines[1].includes('07:42') && lines[1].includes('🔥 3'));
    check('שלוש שורות ריבועים, עטופות LRM', lines.slice(2, 5).every((l) => l.startsWith('‎') && l.endsWith('‎')));
    check('השורה הראשונה: צהוב ואז שני ירוקים', lines[2] === '‎🟨🟩🟩‎');
    check('קישור בסוף', lines[5] === 'https://x/sudoku?daily');
    check('רצף של יום אחד לא מוצג', !D.shareText('2026-12-04', { t: 1, d: 'easy' }, { streak: 1 }).includes('🔥'));
  }

  /* ------------------------------------------------------------------- */
  section('רצף');

  {
    const s = memStorage();
    const h = D.load(s);
    check('היסטוריה ריקה', D.streak(h, '2026-12-10') === 0 && h.best === 0);

    D.record(h, '2026-12-07', { seconds: 100 });
    D.record(h, '2026-12-08', { seconds: 100 });
    const r9 = D.record(h, '2026-12-09', { seconds: 100, mistakes: 2 });
    check('שלושה ימים ברצף', r9.streak === 3 && r9.first);
    check('היום עוד לא נפתר — הרצף של אתמול עדיין חי', D.streak(h, '2026-12-10') === 3);
    check('יום שלם בלי פתרון — הרצף נשבר', D.streak(h, '2026-12-11') === 0);

    const again = D.record(h, '2026-12-09', { seconds: 5 });
    check('פתרון חוזר באותו יום לא דורס את הזמן', !again.first && h.days['2026-12-09'].t === 100);

    D.record(h, '2026-12-11', { seconds: 50 });
    check('אחרי חור — רצף חדש מתחיל מ-1', D.streak(h, '2026-12-11') === 1);
    check('השיא נשמר', h.best === 3);

    D.save(s, h);
    const back = D.load(s);
    check('נשמר ונטען', D.solvedCount(back) === 4 && back.best === 3);

    s.setItem(D.STORE_KEY, '{broken');
    check('היסטוריה פגומה לא מפילה', D.solvedCount(D.load(s)) === 0);

    const big = { v: 1, days: {}, best: 0 };
    let k = '2027-12-31';
    for (let i = 0; i < 450; i++) { big.days[k] = { t: 1 }; k = D.prevKey(k); }
    D.record(big, '2028-01-01', { seconds: 1 });
    check('ההיסטוריה נגזמת ל-400 ימים — והשיא לא נפגע', D.solvedCount(big) === 400 && big.best === 451);
  }

  console.log('\n' + passed + ' עברו, ' + failed + ' נכשלו');
  process.exit(failed ? 1 : 0);
})();
