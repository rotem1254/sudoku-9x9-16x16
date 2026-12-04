/* =============================================================================
 * local-store.js — localStorage שלא מפיל את המשחק
 * -----------------------------------------------------------------------------
 * גלישה פרטית, אחסון חסום, מכסה מלאה או JSON פגום — בכל אחד מהם המשחק
 * ממשיך, פשוט בלי לשמור. עד כה הקוד הזה הועתק לכל משחק בנפרד (12 עותקים
 * זהים); עכשיו כולם משתמשים באותו אחד.
 *
 *   const store = window.LocalStore;
 *   store.read(key, fallback)   הערך השמור, או fallback
 *   store.write(key, value)     true אם נשמר
 *   store.remove(key)
 *   store.ok                    האם האחסון זמין בכלל
 *
 * (לסודוקו יש שכבה משלה, js/storage.js, עם מפתחות לכל גודל לוח.)
 * =========================================================================== */
(function (global) {
  'use strict';

  function probe() {
    try {
      const ls = global.localStorage;
      ls.setItem('__p', '1');
      ls.removeItem('__p');
      return true;
    } catch (e) {
      return false;
    }
  }

  const store = {
    ok: probe(),
    read(key, fallback) {
      if (!store.ok) return fallback;
      try {
        const raw = global.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    },
    write(key, value) {
      if (!store.ok) return false;
      try {
        global.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false; // גם QuotaExceededError
      }
    },
    remove(key) {
      if (!store.ok) return;
      try { global.localStorage.removeItem(key); } catch (e) {}
    },
  };

  global.LocalStore = store;
  if (typeof module !== 'undefined' && module.exports) module.exports = store;
})(typeof window !== 'undefined' ? window : globalThis);
