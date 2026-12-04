/* =============================================================================
 * backup.js — גיבוי ושחזור של ההתקדמות
 * -----------------------------------------------------------------------------
 * ללא תלות ב-DOM, ולכן נבדק ב-Node (test/test-backup.js).
 *
 * הבעיה: כל ההתקדמות — משחקים שמורים, שיאים, הגדרות — יושבת ב-localStorage
 * של הדפדפן ובשום מקום אחר. ובאייפון Safari מוחק אחסון של אתר שלא ביקרו
 * בו 7 ימים (אלא אם הוא נוסף למסך הבית). מחיקת נתוני גלישה, החלפת טלפון
 * או מעבר למחשב אחר — וכל השיאים נעלמים בלי דרך חזרה.
 *
 * הפתרון: קובץ JSON אחד שמכיל את כל המפתחות של האתר, ושחזור שמאמת אותו
 * לפני שהוא נוגע במשהו. אם הכתיבה נכשלת באמצע (מכסה מלאה), המצב הקודם
 * חוזר במלואו — אין מצב ביניים שבו חצי מהמשחקים מהגיבוי וחצי מהמכשיר.
 * =========================================================================== */
(function (global) {
  'use strict';

  const APP = 'games-hub';
  const FORMAT = 1;

  /** כמה זמן גיבוי נחשב "טרי". אחריו מוצגת תזכורת במרכז. */
  const STALE_DAYS = 14;

  /** פרטי הגיבוי עצמו (מתי נשמר לאחרונה) — לא נכללים בקובץ. */
  const META_KEY = 'hub.v1.backup';

  /**
   * המשחקים, לפי קידומת המפתחות שלהם ב-localStorage. הסדר הוא סדר
   * ההצגה בחלון השחזור. בדיקה ב-test-backup.js סורקת את הקוד ומוודאת
   * שכל מפתח שמשחק כותב מכוסה כאן — משחק חדש שלא יירשם ייכשל בבדיקה,
   * ולא ייעלם בשקט מהגיבויים.
   */
  const GAMES = [
    ['sudoku', 'סודוקו'],
    ['solitaire', 'סוליטר'],
    ['rummikub', 'רמי קוב'],
    ['blockblast', 'בלוק בלאסט'],
    ['g2048', '2048'],
    ['bubbles', 'באבלס'],
    ['mahjong', 'מהג׳ונג'],
    ['tetris', 'טטריס'],
    ['snake', 'סנייק'],
    ['chess', 'שחמט'],
    ['blackjack', 'בלאקג׳ק'],
    ['poker', 'פוקר'],
    ['backgammon', 'שש-בש'],
  ];

  const GAME_KEY = new RegExp('^(' + GAMES.map((g) => g[0]).join('|') + ')\\.v\\d+\\.');
  const OTHER_KEY = /^howto\.seen\./;

  /** האם המפתח שייך לאתר (ולכן נכלל בגיבוי ומותר בשחזור). */
  const isAppKey = (key) => GAME_KEY.test(key) || OTHER_KEY.test(key);

  /** גבול עליון לקובץ שחזור — הרבה מעל מה שהאתר כותב, הרבה מתחת למכסה. */
  const MAX_BYTES = 4 * 1024 * 1024;

  /* --------------------------------------------------------------------- */

  function appKeys(storage) {
    const out = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k != null && isAppKey(k)) out.push(k);
    }
    return out.sort();
  }

  /** תמונת מצב של כל מפתחות האתר: { key: raw string }. */
  function snapshot(storage) {
    const data = {};
    appKeys(storage).forEach((k) => {
      const v = storage.getItem(k);
      if (v != null) data[k] = v;
    });
    return data;
  }

  /** בונה את אובייקט הגיבוי. now מוזרק כדי שהבדיקות יהיו דטרמיניסטיות. */
  function create(storage, now) {
    return {
      app: APP,
      format: FORMAT,
      created: new Date(now == null ? Date.now() : now).toISOString(),
      data: snapshot(storage),
    };
  }

  /** שם קובץ קריא, עם תאריך מקומי: games-backup-2026-12-04.json */
  function fileName(now) {
    const d = new Date(now == null ? Date.now() : now);
    const pad = (n) => String(n).padStart(2, '0');
    return 'games-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  }

  /** מפתח של התקדמות אמיתית (משחק שמור או שיאים), להבדיל מהעדפות. */
  const isProgressKey = (key) => GAME_KEY.test(key) && /\.(save|stats)(\.|$)/.test(key);

  /**
   * אילו משחקים יש בהם התקדמות — לשמות בחלון האישור. העדפות לא נספרות:
   * ערכת הנושא של כל האתר נשמרת תחת sudoku.v1.prefs, ובלי ההבחנה הזו
   * סודוקו היה מופיע כ"משחק עם התקדמות" אצל מי שמעולם לא שיחק בו.
   */
  function gamesIn(data) {
    const ids = new Set();
    Object.keys(data || {}).forEach((k) => {
      const m = isProgressKey(k) && GAME_KEY.exec(k);
      if (m) ids.add(m[1]);
    });
    return GAMES.filter((g) => ids.has(g[0])).map((g) => g[1]);
  }

  /** גודל משוער בבתים (UTF-16, כמו שהדפדפן סופר את המכסה). */
  function sizeOf(data) {
    let n = 0;
    Object.keys(data || {}).forEach((k) => { n += (k.length + String(data[k]).length) * 2; });
    return n;
  }

  /* --------------------------------------------------------------------- */
  /* אימות                                                                   */
  /* --------------------------------------------------------------------- */

  /**
   * מפענח ומאמת טקסט של קובץ גיבוי. לא נוגע באחסון.
   * @returns {{ok:true, data:Object, created:string, games:string[], count:number}
   *          |{ok:false, error:string}}
   */
  function parse(text) {
    if (typeof text !== 'string' || !text.trim()) return fail('הקובץ ריק.');
    if (text.length > MAX_BYTES) return fail('הקובץ גדול מדי לגיבוי של האתר.');

    let obj;
    try { obj = JSON.parse(text); } catch (e) { return fail('זה לא קובץ גיבוי — לא ניתן לקרוא אותו.'); }

    if (!obj || typeof obj !== 'object' || obj.app !== APP) {
      return fail('זה לא קובץ גיבוי של מרכז המשחקים.');
    }
    if (typeof obj.format !== 'number' || obj.format > FORMAT) {
      return fail('הגיבוי נוצר בגרסה חדשה יותר של האתר. רעננו את הדף ונסו שוב.');
    }
    if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) {
      return fail('קובץ הגיבוי פגום.');
    }

    const data = {};
    for (const k of Object.keys(obj.data)) {
      const v = obj.data[k];
      // מפתח זר מתעלמים ממנו בשקט; ערך פגום פוסל את כל הקובץ —
      // עדיף לא לשחזר מאשר לשחזר משחק שיקרוס בטעינה
      if (!isAppKey(k)) continue;
      if (typeof v !== 'string') return fail('קובץ הגיבוי פגום.');
      try { JSON.parse(v); } catch (e) { return fail('קובץ הגיבוי פגום.'); }
      data[k] = v;
    }

    const count = Object.keys(data).length;
    if (!count) return fail('אין בקובץ הזה התקדמות לשחזר.');

    const created = typeof obj.created === 'string' && !isNaN(Date.parse(obj.created)) ? obj.created : null;
    return { ok: true, data, created, games: gamesIn(data), count };
  }

  function fail(error) { return { ok: false, error }; }

  /* --------------------------------------------------------------------- */
  /* שחזור                                                                   */
  /* --------------------------------------------------------------------- */

  /**
   * מחליף את כל מפתחות האתר בנתוני הגיבוי — הכול או כלום.
   * מפתחות שאינם של האתר לא נוגעים בהם.
   * @returns {{ok:true}|{ok:false, error:string}}
   */
  function restore(storage, data) {
    const before = snapshot(storage);

    const writeAll = (src) => {
      appKeys(storage).forEach((k) => storage.removeItem(k));
      Object.keys(src).forEach((k) => storage.setItem(k, src[k]));
    };

    try {
      writeAll(data);
      return { ok: true };
    } catch (e) {
      try { writeAll(before); } catch (e2) { /* לא נשאר מה לעשות */ }
      return fail('אין מספיק מקום בדפדפן לשחזור. ההתקדמות הקיימת נשארה כמו שהייתה.');
    }
  }

  /* --------------------------------------------------------------------- */
  /* מתי גובה לאחרונה                                                        */
  /* --------------------------------------------------------------------- */

  function readMeta(storage) {
    try { return JSON.parse(storage.getItem(META_KEY)) || {}; } catch (e) { return {}; }
  }

  function writeMeta(storage, patch) {
    const meta = Object.assign(readMeta(storage), patch);
    try { storage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* לא קריטי */ }
    return meta;
  }

  const DAY = 24 * 60 * 60 * 1000;

  /**
   * האם להציג תזכורת לגבות. רק כשיש באמת מה לאבד, כשהאחסון אינו קבוע,
   * וכשהגיבוי האחרון (או הדחייה האחרונה) ישנים מ-STALE_DAYS.
   */
  function shouldRemind(storage, opts) {
    const o = opts || {};
    if (o.persisted) return false;
    if (!appKeys(storage).some(isProgressKey)) return false;
    const meta = readMeta(storage);
    const last = Math.max(meta.last || 0, meta.snoozed || 0);
    const now = o.now == null ? Date.now() : o.now;
    return now - last > STALE_DAYS * DAY;
  }

  /** "היום", "אתמול", "לפני 5 ימים" — לשורת הסטטוס. */
  function agoText(ts, now) {
    if (!ts) return null;
    const n = now == null ? Date.now() : now;
    const startOf = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const days = Math.round((startOf(n) - startOf(ts)) / DAY);
    if (days <= 0) return 'היום';
    if (days === 1) return 'אתמול';
    if (days === 2) return 'שלשום';
    return 'לפני ' + days + ' ימים';
  }

  global.Backup = {
    APP, FORMAT, META_KEY, STALE_DAYS, GAMES,
    isAppKey, isProgressKey, appKeys, snapshot, create, fileName, gamesIn, sizeOf,
    parse, restore, readMeta, writeMeta, shouldRemind, agoText,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
