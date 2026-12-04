/* =============================================================================
 * daily.js — האתגר היומי
 * -----------------------------------------------------------------------------
 * ללא תלות ב-DOM, ולכן נבדק ב-Node (test/test-daily.js). נטען גם בסודוקו
 * וגם במרכז — שם בלי מנוע הסודוקו, רק כדי להציג רצף ומצב.
 *
 * הרעיון: לוח אחד ביום, זהה לכל מי שפותח את האתר. אין שרת, ולכן הזהות
 * נשענת על דטרמיניזם מלא: הזרע נגזר מהתאריך, והמחולל רץ בלי תקציב זמן
 * (שהיה עוצר מוקדם יותר בטלפון איטי ומייצר לוח אחר מאותו זרע).
 * בדיקה ב-test-daily.js נועלת את הלוח של תאריך קבוע — שינוי במחולל שמשנה
 * את הלוחות היומיים ייכשל שם במקום לעבור בשקט.
 *
 * התאריך הוא התאריך המקומי של המכשיר: אתגר חדש נפתח בחצות אצל השחקן.
 * =========================================================================== */
(function (global) {
  'use strict';

  /** היום הראשון — אתגר #1. */
  const EPOCH = '2026-12-04';

  /** רמת הקושי לפי יום בשבוע: מתחילים בקל ומטפסים עד מומחה בשבת. */
  const SCHEDULE = ['easy', 'easy', 'medium', 'medium', 'hard', 'hard', 'expert'];

  const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const DIFF_LABELS = { easy: 'קל', medium: 'בינוני', hard: 'קשה', expert: 'מומחה' };

  /** מפתח ההיסטוריה ב-localStorage (נכלל בגיבוי — קידומת sudoku.v1.). */
  const STORE_KEY = 'sudoku.v1.daily.stats';

  /** כמה ימים לשמור בהיסטוריה. הרצף השיא נשמר בנפרד ולא הולך לאיבוד. */
  const KEEP_DAYS = 400;

  /* --------------------------------------------------------------------- */
  /* תאריכים                                                                */
  /* --------------------------------------------------------------------- */

  const pad = (n) => String(n).padStart(2, '0');

  /** 'YYYY-MM-DD' לפי השעון המקומי. */
  function dateKey(date) {
    const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /** מספר ימים מאז 1970 — בחשבון UTC, כדי ששעון קיץ לא יזיז יום. */
  function dayIndex(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 864e5);
  }

  function keyOfIndex(idx) {
    const d = new Date(idx * 864e5);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  const prevKey = (key) => keyOfIndex(dayIndex(key) - 1);
  const weekday = (key) => new Date(dayIndex(key) * 864e5).getUTCDay();

  /** מספר האתגר: #1 ביום ההשקה. */
  const number = (key) => dayIndex(key) - dayIndex(EPOCH) + 1;

  const difficultyFor = (key) => SCHEDULE[weekday(key)];
  const dayName = (key) => 'יום ' + DAY_NAMES[weekday(key)];

  /** FNV-1a — זרע 32 ביט יציב מתוך מחרוזת. */
  function hash32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  const seedFor = (key) => hash32('sudoku-daily:' + key);

  /* --------------------------------------------------------------------- */
  /* הלוח                                                                    */
  /* --------------------------------------------------------------------- */

  /** הלוח של יום מסוים — זהה בכל מכשיר. דורש את SudokuCore. */
  async function generate(key, opts) {
    const Core = global.SudokuCore;
    const data = await Core.generatePuzzle(9, difficultyFor(key), Object.assign({}, opts, {
      seed: seedFor(key),
      deterministic: true,
      variant: 'classic',
    }));
    data.daily = key;
    return data;
  }

  /* --------------------------------------------------------------------- */
  /* היסטוריה ורצף                                                           */
  /* --------------------------------------------------------------------- */

  function load(storage) {
    try {
      const h = JSON.parse(storage.getItem(STORE_KEY));
      if (h && typeof h === 'object' && h.days && typeof h.days === 'object') return h;
    } catch (e) { /* פגום — מתחילים מחדש */ }
    return { v: 1, days: {}, best: 0 };
  }

  function save(storage, h) {
    try { storage.setItem(STORE_KEY, JSON.stringify(h)); return true; } catch (e) { return false; }
  }

  /** רצף ימים פתורים שמסתיים ביום key (כולל). */
  function runEndingAt(h, key) {
    let n = 0;
    let k = key;
    while (h.days[k]) { n++; k = prevKey(k); }
    return n;
  }

  /**
   * הרצף הנוכחי. אם היום עוד לא נפתר, הרצף של אתמול עדיין "חי" —
   * השחקן לא הפסיד אותו עד שהיום נגמר.
   */
  function streak(h, today) {
    const t = today || dateKey();
    return h.days[t] ? runEndingAt(h, t) : runEndingAt(h, prevKey(t));
  }

  /**
   * רושם פתרון. פתרון ראשון של היום הוא שנחשב; פתרון חוזר לא משנה אותו.
   * @returns {{entry:object, streak:number, best:number, first:boolean}}
   */
  function record(h, key, result) {
    const first = !h.days[key];
    if (first) {
      h.days[key] = {
        t: Math.max(0, Math.round(result.seconds || 0)),
        d: difficultyFor(key),
        m: result.mistakes || 0,
        h: result.hints || 0,
        g: result.grid || '',
      };
    }
    const s = runEndingAt(h, key);
    h.best = Math.max(h.best || 0, s);

    // גיזום: שומרים רק את KEEP_DAYS האחרונים
    const keys = Object.keys(h.days).sort();
    if (keys.length > KEEP_DAYS) keys.slice(0, keys.length - KEEP_DAYS).forEach((k) => delete h.days[k]);

    return { entry: h.days[key], streak: s, best: h.best, first };
  }

  const solvedCount = (h) => Object.keys(h.days).length;

  /* --------------------------------------------------------------------- */
  /* שיתוף                                                                   */
  /* --------------------------------------------------------------------- */

  /**
   * רשת 3×3 של ריבועים — אחד לכל תיבה בלוח: ירוק נקי, צהוב אם נעזרו
   * ברמז, אדום אם הייתה בה טעות. כמו ב-Wordle: מספר מה קרה בלי לגלות
   * את הפתרון.
   *
   * @param {ArrayLike<number>} marks לכל תא: 1 = רמז, 2 = טעות (ביטים)
   */
  function boxGrid(marks) {
    const rows = [];
    for (let br = 0; br < 3; br++) {
      let row = '';
      for (let bc = 0; bc < 3; bc++) {
        let m = 0;
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) m |= marks[(br * 3 + r) * 9 + bc * 3 + c] || 0;
        }
        row += m & 2 ? 'r' : m & 1 ? 'y' : 'g';
      }
      rows.push(row);
    }
    return rows.join('/');
  }

  const EMOJI = { g: '🟩', y: '🟨', r: '🟥' };
  const LRM = '‎';

  const clock = (sec) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    return (m < 10 ? '0' : '') + m + ':' + pad(s % 60);
  };

  /**
   * טקסט השיתוף. כל שורת ריבועים עטופה בסימני LRM: בהודעה עברית (RTL)
   * תווים ניטרליים כמו אימוג'י מסודרים מימין לשמאל, והרשת הייתה מתהפכת.
   */
  function shareText(key, entry, opts) {
    const o = opts || {};
    const lines = [
      'סודוקו יומי #' + number(key) + ' · ' + DIFF_LABELS[entry.d],
      '⏱️ ' + LRM + clock(entry.t) + LRM + (o.streak > 1 ? '  🔥 ' + o.streak : ''),
    ];
    if (entry.g) {
      entry.g.split('/').forEach((row) => {
        lines.push(LRM + row.split('').map((c) => EMOJI[c] || '⬜').join('') + LRM);
      });
    }
    if (o.url) lines.push(o.url);
    return lines.join('\n');
  }

  global.SudokuDaily = {
    EPOCH, SCHEDULE, STORE_KEY, DIFF_LABELS,
    dateKey, dayIndex, prevKey, number, difficultyFor, dayName, seedFor,
    generate, load, save, streak, record, solvedCount, boxGrid, shareText, clock,
  };
})(typeof window !== 'undefined' ? window : globalThis);
