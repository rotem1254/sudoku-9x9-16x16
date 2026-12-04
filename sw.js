/* =============================================================================
 * sw.js — Service Worker
 * -----------------------------------------------------------------------------
 * בלי הקובץ הזה הטענה "עובד גם בלי חיבור לאינטרנט" פשוט לא נכונה: האתר
 * נשען היה על מטמון הדפדפן בלבד, ו-vercel.json מגדיר must-revalidate —
 * כלומר בלי רשת הדפדפן דווקא נכשל.
 *
 * אסטרטגיה:
 *   ניווט (בקשת דף)  — קודם רשת, ובנפילה מהמטמון. כך עדכון נתפס מיד,
 *                        ובלי רשת עדיין נכנסים למשחק.
 *   נכסים (css/js/…) — קודם מטמון, ורענון ברקע. טעינה מיידית, והגרסה
 *                        הבאה נקלטת לפעם הבאה.
 *
 * כתובת עם חותם ?v= נבדקת במדויק, כדי שחותם חדש לא ייענה מהמטמון של
 * החותם הישן. בלי זה חתימת התוכן חסרת משמעות. פירוט ליד הטיפול בנכסים.
 * =========================================================================== */
'use strict';

/* נוצר אוטומטית ע"י tools/bump-version.js — לא לערוך ידנית.
   ה-hash מחושב מתוכן כל הנכסים, ולכן הוא משתנה בדיוק כשמשהו משתנה. */
const VERSION = 'e4d38659';
const CACHE = 'games-' + VERSION;

/** נוצר אוטומטית מהקבצים שקיימים בפועל — לא לערוך ידנית. */
const PRECACHE = [
  './',
  '2048.html',
  '404.html',
  'backgammon.html',
  'blackjack.html',
  'blockblast.html',
  'bubbles.html',
  'chess.html',
  'index.html',
  'mahjong.html',
  'poker.html',
  'rummikub.html',
  'snake.html',
  'solitaire.html',
  'sudoku.html',
  'tetris.html',
  'css/2048.css?v=59310f13',
  'css/backgammon.css?v=908de26f',
  'css/blackjack.css?v=d7831998',
  'css/blockblast.css?v=e7c2ba4c',
  'css/bubbles.css?v=02fd01c0',
  'css/cards.css?v=b851b26c',
  'css/chess.css?v=77113ccc',
  'css/hub.css?v=43ea62db',
  'css/mahjong.css?v=1fdc6230',
  'css/poker.css?v=04e3989e',
  'css/rummikub.css?v=d0c466d9',
  'css/snake.css?v=a97fd242',
  'css/solitaire.css?v=b7888636',
  'css/sudoku.css?v=475e83e2',
  'css/tetris.css?v=c5f994f5',
  'css/theme.css?v=b9722551',
  'fonts/rubik-hebrew.woff2?v=197b6dbe',
  'fonts/rubik-latin.woff2?v=691cd1d9',
  'icon.svg?v=eb3fe95c',
  'icons/apple-touch-icon.png?v=33891005',
  'icons/icon-192.png?v=48c69b72',
  'icons/icon-512.png?v=51f0a16d',
  'js/2048/engine.js?v=941fe738',
  'js/2048/ui.js?v=f363706a',
  'js/a11y-grid.js?v=f4d99d8c',
  'js/announce.js?v=b637ed5a',
  'js/backgammon/ai.js?v=8f4fdc2b',
  'js/backgammon/engine.js?v=7beee2ea',
  'js/backgammon/geometry.js?v=ac8bfb72',
  'js/backgammon/ui.js?v=44eb261d',
  'js/backgammon/weights.js?v=de5b6701',
  'js/backup-ui.js?v=3358f0e5',
  'js/backup.js?v=4b66dabb',
  'js/blackjack/engine.js?v=599fe742',
  'js/blackjack/ui.js?v=9a2b25f6',
  'js/blockblast/deal.js?v=55be3462',
  'js/blockblast/engine.js?v=9ded3782',
  'js/blockblast/game.js?v=06d25d56',
  'js/blockblast/ui.js?v=a1ef5e0d',
  'js/board-zoom.js?v=2f75d21e',
  'js/bubbles/engine.js?v=a1c48430',
  'js/bubbles/ui.js?v=7b75212f',
  'js/chess/ai.js?v=21a350b3',
  'js/chess/engine.js?v=c262cc20',
  'js/chess/pieces.js?v=df0c40b3',
  'js/chess/ui.js?v=1e1472ec',
  'js/core.js?v=8d654526',
  'js/daily.js?v=4a8dd14d',
  'js/game.js?v=ca37d4be',
  'js/haptics.js?v=88d431f4',
  'js/howto.js?v=1ebd845d',
  'js/hub.js?v=359ff60b',
  'js/local-store.js?v=a7b2be31',
  'js/mahjong/engine.js?v=4cdc70a1',
  'js/mahjong/faces.js?v=de8a2f34',
  'js/mahjong/ui.js?v=7eba97d0',
  'js/modal.js?v=66375e94',
  'js/playing-cards.js?v=4161f8e5',
  'js/poker/ai.js?v=806a8418',
  'js/poker/engine.js?v=7f031ddc',
  'js/poker/ui.js?v=45ceb7bb',
  'js/rummikub/ai.js?v=933c24cf',
  'js/rummikub/drag.js?v=e3c5b494',
  'js/rummikub/engine.js?v=2556391d',
  'js/rummikub/match.js?v=34308b27',
  'js/rummikub/moves.js?v=33beedda',
  'js/rummikub/rack-layout.js?v=97814014',
  'js/rummikub/solver.js?v=700c5dc7',
  'js/rummikub/ui.js?v=457e127e',
  'js/snake/engine.js?v=466a4e16',
  'js/snake/ui.js?v=3b693f11',
  'js/solitaire/engine.js?v=028d9eef',
  'js/solitaire/ui.js?v=3836a776',
  'js/sound.js?v=9f3fcaa6',
  'js/storage.js?v=38272ed6',
  'js/sw-register.js?v=9d32935b',
  'js/table-fx.js?v=b7942b8f',
  'js/tetris/engine.js?v=c1343ef4',
  'js/tetris/ui.js?v=74ff7081',
  'js/theme-init.js?v=c7f3c5c5',
  'js/ui-math.js?v=28bacf43',
  'js/ui.js?v=4846d7da',
  'manifest.webmanifest?v=13a3ee58',
];

/* ------------------------------ דפים ------------------------------ *
 * Vercel מוגדר עם cleanUrls, ולכן sudoku.html מחזיר 308 אל /sudoku.
 * שתי בעיות נבעו מזה, ויחד הן שברו לגמרי עבודה ללא רשת בכל משחק:
 *
 *   1. cache.add() עוקב אחרי ההפניה ושומר תגובה שדגל redirected שלה דלוק.
 *      דפדפן מסרב להציג תגובה כזו לניווט ("a redirected response was used
 *      for a request whose redirect mode is not follow") — ERR_FAILED.
 *   2. אחרי ההפניה הדף נטען בכתובת /sudoku, שלא הייתה במטמון כלל.
 *
 * לכן כל דף נשמר כתגובה "נקייה" (גוף וכותרות בלבד, בלי היסטוריית
 * הפניות), ותחת שני השמות: sudoku.html וגם sudoku.
 * ------------------------------------------------------------------- */

const isPage = (url) => url === './' || url.endsWith('.html');

/** השם השני של אותו דף: sudoku.html <-> sudoku, index.html <-> /. */
function aliasOf(href) {
  const u = new URL(href, self.location.href);
  u.search = '';
  if (u.pathname.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -'index.html'.length);
  else if (u.pathname.endsWith('/')) u.pathname += 'index.html';
  else if (u.pathname.endsWith('.html')) u.pathname = u.pathname.slice(0, -'.html'.length);
  else if (!/\.[a-z0-9]+$/i.test(u.pathname)) u.pathname += '.html';
  else return null;
  return u.href;
}

/** תגובה שמותר להגיש לניווט: בלי redirected, בלי opaqueredirect. */
async function cleanPage(res) {
  if (!res || !res.ok || res.type === 'opaqueredirect') return null;
  if (!res.redirected) return res;
  return new Response(await res.blob(), {
    status: 200,
    statusText: 'OK',
    headers: res.headers,
  });
}

async function storePage(cache, href, res) {
  const clean = await cleanPage(res);
  if (!clean) return;
  const alias = aliasOf(href);
  const url = new URL(href, self.location.href);
  url.search = '';
  await cache.put(url.href, clean.clone());
  if (alias) await cache.put(alias, clean.clone());
}

async function matchPage(href) {
  const hit =
    (await caches.match(href, { ignoreSearch: true })) ||
    (aliasOf(href) && (await caches.match(aliasOf(href), { ignoreSearch: true })));
  // רשומה ישנה שנשמרה עם redirected עדיין לא ניתנת להגשה — מנקים בדרך
  return (await cleanPage(hit)) || (await caches.match('index.html', { ignoreSearch: true }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // addAll נכשל כולו אם קובץ בודד נכשל, ולכן כל אחד נשמר בנפרד
      .then((cache) =>
        Promise.all(
          PRECACHE.map((url) => {
            const req = new Request(url, { cache: 'reload' });
            if (!isPage(url)) return cache.add(req).catch(() => {});
            return fetch(req)
              .then((res) => storePage(cache, req.url, res))
              .catch(() => {});
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

/* הדף שואל איזו גרסה פעילה — כדי להציע רענון רק כשהקוד שלו באמת ישן
   (js/sw-register.js) */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'version' && event.ports[0]) event.ports[0].postMessage(VERSION);
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // רק GET ורק מאותו מקור — בקשות אחרות עוברות כרגיל
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // --- ניווט: קודם רשת, ובנפילה מהמטמון ---
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // 308 של cleanUrls מגיע כאן כ-opaqueredirect — הדפדפן ממשיך
          // אליו בעצמו, ואין מה לשמור. הדף עצמו נשמר כשהניווט מגיע אליו.
          const copy = res.clone();
          caches.open(CACHE).then((c) => storePage(c, req.url, copy)).catch(() => {});
          return res;
        })
        .catch(() => matchPage(req.url))
    );
    return;
  }

  /*
   * נכסים: קודם מטמון, ורענון ברקע.
   *
   * ההתאמה חייבת להיות מדויקת כשיש חותם גרסה בכתובת. עם ignoreSearch
   * בקשה ל-css/solitaire.css?v=חדש הייתה נענית מהמטמון של ?v=ישן — כלומר
   * כל מנגנון חתימת התוכן היה חסר משמעות, וכל פריסה הייתה נכנסת לתוקף רק
   * בטעינה השנייה. בלי ignoreSearch חותם חדש פשוט לא נמצא במטמון, נשלף
   * מהרשת, והמשתמש מקבל את הגרסה הנכונה מיד.
   *
   * לכתובות בלי חותם משאירים את ההתאמה הסלחנית, כי שם השאילתה אינה חלק
   * מזהות הקובץ
   */
  const versioned = new URL(req.url).searchParams.has('v');

  event.respondWith(
    caches.match(req, { ignoreSearch: !versioned }).then((hit) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        // בלי רשת ובלי התאמה מדויקת: עדיף הגרסה השמורה של אותו קובץ
        // מאשר דף שבור בלי CSS או JS
        .catch(() => hit || caches.match(req, { ignoreSearch: true }));

      return hit || network;
    })
  );
});
