/* =============================================================================
 * sw-register.js — רישום ה-Service Worker
 * -----------------------------------------------------------------------------
 * מופרד לקובץ משלו כדי ששלושת הדפים יטענו את אותו קוד ולא שלושה עותקים.
 *
 * Service Worker פועל רק ב-https (או ב-localhost). בפתיחה מקומית מ-file://
 * הדפדפן חוסם אותו, ולכן יש בדיקת פרוטוקול — אחרת הקונסולה מתמלאת שגיאות
 * בכל פתיחה של הקובץ מהמחשב.
 * =========================================================================== */
(function () {
  'use strict';

  requestPersistence();

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;

  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {
      /* נכשל => האתר פשוט ימשיך לעבוד רק עם רשת */
    });
  });

  /*
   * אחסון קבוע: מבקשים מהדפדפן לא למחוק את ההתקדמות כשנגמר מקום או
   * כשהאתר לא בשימוש. הקובץ הזה נטען בכל דף, ולכן גם מי שנכנס ישר למשחק
   * מסימנייה מקבל את ההגנה.
   *
   * מבקשים רק כשיש באמת התקדמות לשמור. Chrome ו-Safari מחליטים בשקט, אבל
   * Firefox מציג חלון הרשאה — ושם הבקשה נעשית רק מכפתור בחלון הגיבוי
   * שבמרכז, כשהמשתמש ביקש בעצמו.
   */
  function requestPersistence() {
    var s = navigator.storage;
    if (!s || !s.persist || !s.persisted) return;
    if (/firefox/i.test(navigator.userAgent)) return;

    window.addEventListener('load', function () {
      var hasProgress = false;
      try {
        for (var i = 0; i < localStorage.length; i++) {
          if (/\.v\d+\.(save|stats)/.test(localStorage.key(i) || '')) { hasProgress = true; break; }
        }
      } catch (e) { return; }
      if (!hasProgress) return;

      s.persisted().then(function (p) { if (!p) return s.persist(); }).catch(function () {});
    });
  }
})();
