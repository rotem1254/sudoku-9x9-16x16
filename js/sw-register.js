/* =============================================================================
 * sw-register.js — רישום ה-Service Worker
 * -----------------------------------------------------------------------------
 * מופרד לקובץ משלו כדי שכל הדפים יטענו את אותו קוד ולא עותק בכל דף.
 * כאן גם ההודעה "יש גרסה חדשה" — ראו למטה.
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
    navigator.serviceWorker.register('sw.js').then(watchForUpdates).catch(function () {
      /* נכשל => האתר פשוט ימשיך לעבוד רק עם רשת */
    });
  });

  /* ------------------------------------------------------------------- */
  /* "יש גרסה חדשה"                                                        */
  /* ------------------------------------------------------------------- */

  /*
   * ה-Service Worker החדש נכנס לתוקף מיד (skipWaiting), אבל דף שכבר פתוח
   * ממשיך להריץ את הקוד הישן. בלי הודעה, מי שמשאיר משחק פתוח (או אפליקציה
   * מותקנת) נשאר על הגרסה הישנה ימים — ונכס שנטען מאוחר יותר עלול להגיע
   * בגרסה החדשה ולא להתאים לשאר.
   *
   * ההחלפה עצמה לא מספיקה כדי להחליט: מי שפותח את האתר אחרי עדכון מקבל
   * דף *חדש* מהרשת, ובאותה טעינה גם ה-Service Worker מתעדכן. לכן משווים
   * גרסאות — הדף נושא את שלו (meta app-version, נכתב ע"י bump-version.js)
   * וה-Service Worker מדווח על שלו. הודעה רק כשהן שונות.
   */
  var PAGE_VERSION = (document.querySelector('meta[name="app-version"]') || {}).content;
  var controlled = !!navigator.serviceWorker.controller;

  navigator.serviceWorker.addEventListener('controllerchange', function () {
    // ההתקנה הראשונה רק "לוקחת" את הדף — שום דבר לא השתנה
    if (!controlled) { controlled = true; return; }
    askVersion(navigator.serviceWorker.controller, function (v) {
      if (v && PAGE_VERSION && v !== PAGE_VERSION) showUpdate();
    });
  });

  function askVersion(sw, done) {
    if (!sw || !window.MessageChannel) return done(null);
    var ch = new MessageChannel();
    var timer = setTimeout(function () { done(null); }, 3000);
    ch.port1.onmessage = function (e) { clearTimeout(timer); done(e.data); };
    sw.postMessage({ type: 'version' }, [ch.port2]);
  }

  /*
   * הדפדפן בודק עדכון רק במעבר בין דפים. משחק או אפליקציה מותקנת יכולים
   * להישאר פתוחים ימים — לכן בודקים גם כשחוזרים ללשונית (לכל היותר פעם
   * בחצי שעה).
   */
  function watchForUpdates(reg) {
    var last = Date.now();
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30 * 60 * 1000) return;
      last = Date.now();
      reg.update().catch(function () {});
    });
  }

  var bar = null;
  function showUpdate() {
    if (bar) return;
    bar = document.createElement('div');
    bar.className = 'update-bar';
    bar.setAttribute('role', 'status');
    bar.innerHTML =
      '<span class="update-bar-text">יש גרסה חדשה של האתר</span>' +
      '<button type="button" class="update-bar-btn">רענון</button>' +
      '<button type="button" class="update-bar-close" aria-label="לא עכשיו">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    // רענון לא מאבד כלום: כל המשחקים שומרים את המצב בכל מהלך
    bar.querySelector('.update-bar-btn').addEventListener('click', function () { location.reload(); });
    bar.querySelector('.update-bar-close').addEventListener('click', function () {
      bar.classList.add('is-leaving');
      setTimeout(function () { bar.remove(); }, 250);
    });
    document.body.appendChild(bar);
  }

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
