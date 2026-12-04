/* =============================================================================
 * rummikub/ui.js — ממשק רמי קוב
 * -----------------------------------------------------------------------------
 * אינטראקציה בהקשה, כמו בסוליטר: מקישים על אבן ואז על היעד.
 *
 * מבנה התור: המנוע מקבל את מצב הסיום בלבד. במהלך התור הממשק עובד על
 * *עותק עבודה* של השולחן והמגש, וכל עוד לא נלחץ "סיים תור" אפשר לסדר
 * מחדש כרצוננו — כולל לשבור צירופים קיימים. רק בסיום המנוע מאמת הכול.
 * זה בדיוק מה שמאפשר manipulation בלי לכתוב חוקי ביניים.
 * =========================================================================== */
(function () {
  'use strict';

  const Rummikub = window.Rummikub;
  const T = window.RummikubTiles;
  const AI = window.RummikubAI;
  const H = window.Haptics;
  const M = window.UIMath;

  const $ = (s) => document.querySelector(s);

  const PREFS_KEY = 'rummikub.v1.prefs';
  const SAVE_KEY = 'rummikub.v1.save';
  const STATS_KEY = 'rummikub.v1.stats';
  const MATCH_KEY = 'rummikub.v1.match';
  const Match = window.RummikubMatch;
  const RL = window.RummikubRackLayout;

  // מספיק זמן כדי לראות שהיריב "חושב" ואז לקרוא מה הוא עשה. קצר מדי
  // והמהלך פשוט קורה בלי שמבחינים בו — זו בדיוק הייתה התחושה שאין יריב
  const AI_THINK = 900;
  const AI_READ = 550; // שהות אחרי המהלך, כדי להספיק לראות את האבנים שהונחו

  /*
   * ליריבים יש שם וצבע קבועים לפי המושב. שם אמיתי הופך את השורה שלמעלה
   * ממונה אבנים למישהו שיושב מולך.
   *
   * f מסמן לשון נקבה. בעברית אין דרך לכתוב "הניח" בלי להתחייב למגדר,
   * ולכן כל ניסוח שמדבר על יריב עובר דרך verbs() ולא נכתב ישירות
   */
  const OPPONENTS = [
    null,
    { name: 'דנה', color: '#e05f6a', f: true },
    { name: 'יוסי', color: '#4a90d9', f: false },
    { name: 'מיכל', color: '#3fa66c', f: true },
  ];
  const oppInfo = (p) => OPPONENTS[p] || { name: 'יריב ' + p, color: '#888', f: false };

  /** צורות הפועל המתאימות ליריב מסוים. */
  function verbs(p) {
    const f = oppInfo(p).f;
    return {
      thinking: f ? 'חושבת' : 'חושב',
      placed: f ? 'הניחה' : 'הניח',
      drew: f ? 'משכה אבן' : 'משך אבן',
      leftHim: f ? 'נשארו לה' : 'נשארו לו',
      cannot: f ? 'לא יכולה לשחק' : 'לא יכול לשחק',
      finishedFirst: f ? 'סיימה ראשונה' : 'סיים ראשון',
    };
  }

  /* --------------------------------------------------------------------- */
  /* אחסון                                                                  */
  /* --------------------------------------------------------------------- */

  const store = window.LocalStore;

  const DEFAULT_PREFS = {
    theme: 'auto',
    players: 2,
    markInvalid: true,
    /*
     * כבוי כברירת מחדל מאז שהמגש חופשי: מיון אחרי כל משיכה מוחק את
     * הסידור שבנית — רווחים בין צירופים, אבנים ששמרת בצד. מי שרוצה
     * מדליק. מי שכבר שמר העדפה — נשאר עם מה שבחר
     */
    autoSort: false,
    aiLevel: 'normal',
    tidySets: true,
    jokerHints: true,
    haptics: true,
    /*
     * חוק בית. ברירת המחדל של המנוע היא החוק הרשמי, אבל ברירת המחדל
     * *כאן* היא כבוי — כך משחקים בבית הזה. מי שרוצה את החוק הרשמי
     * מדליק אותו בהגדרות
     */
    jokerLock: false,
    turnTimer: 0, // שניות; 0 = ללא
    /*
     * כמה סבבים בטורניר. 1 = משחק בודד, כמו קודם. בטורניר הניקוד מצטבר
     * והפתיחה עוברת בסבב — כך משחקים ליד שולחן אמיתי
     */
    matchRounds: 1,
  };

  /* --------------------------------------------------------------------- */
  /* מצב                                                                    */
  /* --------------------------------------------------------------------- */

  const state = {
    prefs: Object.assign({}, DEFAULT_PREFS, store.read(PREFS_KEY, {})),
    game: null,
    /** הטורניר הנוכחי (match.js) — סבבים עם ניקוד מצטבר */
    match: null,
    /** עותק עבודה של השולחן במהלך התור */
    workTable: [],
    /** עותק עבודה של המגש — הרשימה הצפופה, בסדר המשבצות */
    workRack: [],
    /** המגש כמו שהוא נראה: משבצות, אבן או null (rack-layout.js) */
    rackSlots: [],
    /** אבנים שהועברו מהמגש לשולחן בתור הנוכחי */
    freshTiles: [],
    /** { from:'rack'|'table', setIndex, tileIndex, tile } */
    selection: null,
    /** אינדקס צירוף שהרגע הפך חוקי, להבהוב ירוק חד־פעמי; 1- = אין */
    flashSet: -1,
    aiRunning: false,
    confirmAction: null,
  };

  const el = {
    opponents: $('#opponents'),
    table: $('#table'),
    rack: $('#rack'),
    actions: $('#actions'),
    statPool: $('#statPool'),
    statRack: $('#statRack'),
    statPlaced: $('#statPlaced'),
    statMeld: $('#statMeld'),
    statMatchBox: $('#statMatchBox'),
    statMatchLabel: $('#statMatchLabel'),
    statMatch: $('#statMatch'),
    optRounds: $('#optRounds'),
    footerInfo: $('#footerInfo'),
    toast: $('#toast'),
    overModal: $('#overModal'),
    overTitle: $('#overTitle'),
    overSub: $('#overSub'),
    overStats: $('#overStats'),
    confetti: $('#confetti'),
    btnOverNew: $('#btnOverNew'),
    settingsModal: $('#settingsModal'),
    btnSettings: $('#btnSettings'),
    optPlayers: $('#optPlayers'),
    optAiLevel: $('#optAiLevel'),
    optTurnTimer: $('#optTurnTimer'),
    statTimerBox: $('#statTimerBox'),
    statTimer: $('#statTimer'),
    logModal: $('#logModal'),
    logList: $('#logList'),
    btnLog: $('#btnLog'),
    logDot: $('#logDot'),
    jokerTip: $('#jokerTip'),
    optHaptics: $('#optHaptics'),
    optJokerLock: $('#optJokerLock'),
    hapticsNote: $('#hapticsNote'),
    helpModal: $('#helpModal'),
    btnHelp: $('#btnHelp'),
    statsModal: $('#statsModal'),
    statsTable: $('#statsTable'),
    btnStats: $('#btnStats'),
    btnClearStats: $('#btnClearStats'),
    confirmModal: $('#confirmModal'),
    confirmText: $('#confirmText'),
    btnConfirmOk: $('#btnConfirmOk'),
    btnTheme: $('#btnTheme'),
    btnNew: $('#btnNew'),
  };

  /* --------------------------------------------------------------------- */
  /* עזרים                                                                  */
  /* --------------------------------------------------------------------- */

  // מה כל יריב עשה בתורו האחרון — נשאר על המסך עד התור הבא שלו
  const lastMove = [];
  let thinkingFor = -1; // מושב היריב שכרגע "חושב", או 1-
  let lastActor = -1; // מי שיחק אחרון, כדי להציג מה קרה גם אחרי החשיבה
  let justPlayed = []; // אבנים שיריב הרגע הניח, לצורך הבהוב על השולחן

  /* יומן המהלכים — החדש ביותר בסוף המערך */
  let moveLog = [];
  let logUnread = 0;
  const LOG_MAX = 60;

  /* טיימר התור */
  let timerLeft = 0;
  let timerId = null;


  /*
   * כל טוסט נאמר גם לקורא מסך. הטוסט עצמו hidden כשאין מה להציג, ולכן
   * אינו בעץ הנגישות — ההכרזה עוברת באזור חי נפרד. ראו js/announce.js
   */
  const say = (msg, loud) => { if (window.Announce) window.Announce.say(msg, loud); };

  let toastTimer = null;
  function toast(msg) {
    say(msg);
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2400);
  }

  /* ------------------------- סידור צירופים ------------------------------ */

  /*
   * מסדר כל צירוף חוקי על השולחן לסדר הטבעי שלו. צירוף שעדיין לא חוקי
   * נשאר בדיוק כמו שהוא — באמצע התור השחקן בונה משהו, ואסור לקפוץ לו
   * על הידיים באמצע.
   */
  function tidy(table) {
    return state.prefs.tidySets ? T.orderTable(table) : table;
  }

  /* --------------------------- לקיחת ג'וקר -------------------------------- */

  /*
   * המהלך הכי חזק ברמי קוב, וגם זה שהכי קל לפספס: אם יש לך ביד בדיוק את
   * האבן שג'וקר על השולחן מייצג, מותר להחליף ולקחת את הג'וקר — ובלבד
   * שתשלב אותו מיד בצירוף אחר.
   *
   * אף אחד לא סורק את השולחן ידנית כדי לגלות את זה, ולכן הממשק מסמן.
   *
   * @returns {Array<{setIndex:number, jokerAt:number, rackIndex:number, tile:number}>}
   */
  function jokerChances() {
    const out = [];
    state.workTable.forEach((set, si) => {
      if (!set.some(T.isJoker)) return;
      const options = T.jokerSubstitutes(set);
      if (!options.length) return;

      // options[n] מתאר את הג'וקר ה-n בצירוף, לפי סדר הופעתו
      const jokerPositions = [];
      set.forEach((t, i) => { if (T.isJoker(t)) jokerPositions.push(i); });

      const taken = new Set();
      options.forEach((choices, nth) => {
        for (const want of choices) {
          const ri = state.workRack.findIndex((t, i) =>
            !taken.has(i) && !T.isJoker(t) &&
            T.tileColorIndex(t) === want.color && T.tileNumber(t) === want.number);
          if (ri < 0) continue;
          taken.add(ri);
          out.push({
            setIndex: si,
            jokerAt: jokerPositions[nth],
            rackIndex: ri,
            tile: state.workRack[ri],
          });
          break;
        }
      });
    });
    return out;
  }

  function renderJokerTip() {
    if (!chances.length) {
      el.jokerTip.hidden = true;
      return;
    }
    const c = chances[0];
    el.jokerTip.hidden = false;
    el.jokerTip.textContent = chances.length > 1
      ? 'יש לך אבנים שמחליפות ' + chances.length + " ג'וקרים על השולחן — החלף וקח אותם"
      : 'יש לך ' + tileText(c.tile) + " — אפשר להחליף בו את הג'וקר ולקחת אותו";
  }

  /* ---------------------------- יומן ------------------------------------ */

  /** "אבן אחת" ולא "1 אבן" — זה ההבדל בין טקסט מתורגם לטקסט כתוב. */
  const tileCount = (n) => (n === 1 ? 'אבן אחת' : n + ' אבנים');

  /** תיאור אבן בעברית, לצורך היומן. */
  function tileText(tile) {
    return T.isJoker(tile)
      ? "ג'וקר"
      : T.tileNumber(tile) + ' ' + T.COLOR_LABEL[T.tileColor(tile)];
  }

  /**
   * מוסיף שורה ליומן.
   * @param {number} p מושב השחקן, 0 = אני
   * @param {string} text מה קרה
   * @param {number[]} [tiles] אבנים לפירוט
   */
  function logMove(p, text, tiles) {
    moveLog.push({
      p,
      text,
      tiles: tiles && tiles.length ? tiles.slice() : null,
      turn: state.game ? state.game.moves : 0,
    });
    if (moveLog.length > LOG_MAX) moveLog.splice(0, moveLog.length - LOG_MAX);
    if (p !== 0) {
      logUnread++;
      el.logDot.hidden = false;
    }
    saveLog();
  }

  const saveLog = () =>
    store.write(SAVE_KEY + '.log', { entries: moveLog, unread: logUnread });

  function loadLog() {
    const d = store.read(SAVE_KEY + '.log', null);
    if (!d || !Array.isArray(d.entries)) return;
    moveLog = d.entries;
    logUnread = d.unread || 0;
    el.logDot.hidden = !logUnread;
  }

  function renderLog() {
    el.logList.textContent = '';
    if (!moveLog.length) {
      const li = document.createElement('li');
      li.className = 'log-empty';
      li.textContent = 'עוד לא קרה כלום. התחל לשחק.';
      el.logList.appendChild(li);
      return;
    }
    // מהאחרון לראשון — מה שקרה עכשיו הוא מה שמעניין
    for (let i = moveLog.length - 1; i >= 0; i--) {
      const entry = moveLog[i];
      const who = entry.p === 0 ? { name: 'אני', color: 'var(--accent)' } : oppInfo(entry.p);

      const li = document.createElement('li');
      li.className = 'log-row' + (entry.p === 0 ? ' is-me' : '');
      li.style.setProperty('--opp-color', who.color);

      const av = document.createElement('span');
      av.className = 'log-av';
      av.textContent = who.name.charAt(0);

      const body = document.createElement('span');
      body.className = 'log-body';

      const head = document.createElement('span');
      head.className = 'log-head';
      head.textContent = who.name + ' ' + entry.text;
      body.appendChild(head);

      if (entry.tiles) {
        const tiles = document.createElement('span');
        tiles.className = 'log-tiles';
        // האבנים עצמן לעין, ותיאור מילולי אחד לקורא מסך במקום 5 תוויות
        tiles.setAttribute('aria-label', entry.tiles.map(tileText).join(', '));
        entry.tiles.forEach((t) => {
          const chip = makeTileEl(t, 'is-mini');
          chip.setAttribute('aria-hidden', 'true');
          chip.removeAttribute('aria-label');
          tiles.appendChild(chip);
        });
        body.appendChild(tiles);
      }

      li.appendChild(av);
      li.appendChild(body);
      el.logList.appendChild(li);
    }
  }

  /* --------------------------- טיימר התור -------------------------------- */

  /*
   * הטיימר רץ רק בתור שלי. היריבים משחקים בתוך שנייה וחצי ממילא, ושעון
   * שרץ עליהם היה רק רעש על המסך.
   */
  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
    el.statTimerBox.hidden = !state.prefs.turnTimer;
    if (!state.prefs.turnTimer) el.statTimer.textContent = '—';
  }

  function startTimer() {
    stopTimer();
    const total = Number(state.prefs.turnTimer) || 0;
    if (!total || !myTurn()) return;

    timerLeft = total;
    el.statTimerBox.hidden = false;
    paintTimer();
    let warned = false;
    timerId = setInterval(() => {
      timerLeft--;
      paintTimer();
      // פעם אחת בלבד, ברגע המעבר — לא בכל שנייה מכאן ואילך
      if (!warned && timerLeft === 10) { warned = true; feel('warn'); }
      if (timerLeft <= 0) {
        stopTimer();
        timeUp();
      }
    }, 1000);
  }

  function paintTimer() {
    const m = Math.floor(timerLeft / 60);
    const sec = timerLeft % 60;
    el.statTimer.textContent = m > 0
      ? m + ':' + String(sec).padStart(2, '0')
      : String(Math.max(0, timerLeft));
    el.statTimerBox.classList.toggle('is-warn', timerLeft <= 10 && timerLeft > 0);
  }

  /*
   * נגמר הזמן. החוק הרשמי: מחזירים את השולחן למצב שהיה, לוקחים בחזרה את
   * האבנים שהונחו, ומושכים שלוש אבנים כקנס. זה חמור בכוונה — בלי קנס
   * אמיתי הטיימר הוא רק קישוט
   */
  const TIME_PENALTY = 3;

  function timeUp() {
    if (!myTurn()) return;
    const had = state.freshTiles.length;
    if (had) resetTurn();

    const g = state.game;

    /*
     * הקנס הוא שלוש אבנים, אבל drawTile מושך אחת *ומעביר את התור*. לכן
     * שתי אבני הקנס הראשונות נלקחות ישירות, והשלישית עוברת דרך forceDraw
     * שגם מסיים את התור וגם מטפל בבריכה ריקה
     */
    const drawn = [];
    while (drawn.length < TIME_PENALTY - 1 && g.poolCount() > 1) {
      const tile = g.pool.pop();
      g.racks[0].push(tile);
      drawn.push(tile);
    }

    toast(had
      ? 'נגמר הזמן — האבנים חזרו למגש, וקנס של ' + tileCount(TIME_PENALTY)
      : 'נגמר הזמן — קנס של ' + tileCount(TIME_PENALTY));

    // שורת יומן אחת לכל הקנס, כולל האבן שנמשכת בסיום התור
    // ביומן השם מופיע לפני הטקסט, ולכן זו חייבת להיות צורת פועל
    forceDraw({ text: 'חרגתי מהזמן — קנס של ' + tileCount(TIME_PENALTY), tiles: drawn });
  }

  /* ניהול הפוקוס יושב ב-js/modal.js — ראו שם למה זה לא רק hidden */
  const openModal = (n) => window.Modal.open(n);
  const closeModal = (n) => window.Modal.close(n);

  function confirmAction(text, onOk) {
    el.confirmText.textContent = text;
    state.confirmAction = onOk;
    openModal(el.confirmModal);
  }

  function applyTheme() {
    const pref = state.prefs.theme;
    const dark = pref === 'dark' ||
      (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.prefs.theme === 'auto') applyTheme();
  });

  const savePrefs = () => store.write(PREFS_KEY, state.prefs);
  const saveGame = () => { if (state.game) store.write(SAVE_KEY, state.game.serialize()); };
  const saveMatch = () => { if (state.match) store.write(MATCH_KEY, state.match); };

  /*
   * המגש משתנה תמיד דרך המשבצות. workRack — הרשימה הצפופה שכל השאר
   * (ההזזות, המנוע, הרמז) עובד מולה — נגזרת מהן, ולכן אין שני מקורות אמת
   */
  function setSlots(slots) {
    state.rackSlots = RL.trim(slots);
    state.workRack = RL.compact(state.rackSlots);
  }
  /** מתאים את המגש לרשימת אבנים: מי שנשאר — במקומו, חדש — בסוף */
  const syncRack = (tiles) => setSlots(RL.sync(state.rackSlots, tiles));

  /* הסידור נשמר גם בין תורות ובין רענונים, לפי ה-seed של הסבב */
  const SLOTS_KEY = SAVE_KEY + '.slots';
  const saveSlots = () => {
    if (state.game) store.write(SLOTS_KEY, { seed: state.game.seed, slots: state.rackSlots });
  };
  /** טורניר של יותר מסבב אחד — רק אז יש מה להציג */
  const inMatch = () => !!state.match && state.match.rounds > 1;
  /** ניקוד עם סימן, כמו בטבלה: +45, −12, 0 */
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');

  /** האם השחקן האנושי (0) הוא בתור. */
  const myTurn = () => state.game && state.game.turn === 0 && !state.game.finished;

  /* --------------------------------------------------------------------- */
  /* רינדור                                                                 */
  /* --------------------------------------------------------------------- */

  function makeTileEl(tile, cls) {
    const d = document.createElement('div');
    const color = T.tileColor(tile);
    d.className = 'tile ' + (T.isJoker(tile) ? 'is-joker' : 'c-' + color) + (cls ? ' ' + cls : '');
    d.textContent = T.tileLabel(tile);
    d.dataset.tile = String(tile);
    d.setAttribute('aria-label',
      T.isJoker(tile) ? "ג'וקר" : T.tileNumber(tile) + ' ' + T.COLOR_LABEL[color]);
    return d;
  }

  /* ההזדמנויות מחושבות פעם אחת לציור ומשותפות לשולחן ולמגש */
  let chances = [];

  /* --------------------------- תנועת אבנים ------------------------------ */

  /*
   * הציור בונה את השולחן והמגש מחדש בכל פעם, ולכן אבן שזזה פשוט נעלמת
   * ממקום אחד ומופיעה באחר. הטכניקה כאן היא FLIP: מודדים איפה כל אבן
   * הייתה *לפני* הציור, מודדים איפה היא נמצאת *אחרי*, ומנפישים מההפרש
   * לאפס. האבן אף פעם לא באמת זזה — היא רק מתחילה מוסטת ומיישרת את
   * עצמה, וזה זול מספיק גם לשולחן מלא.
   *
   * המפתח כולל מונה הופעה, כי שני הג'וקרים חולקים אותו מזהה אבן.
   */
  const reducedMotion =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MOVE_MS = 240;

  function tileKeys() {
    const seen = Object.create(null);
    const out = [];
    collect(el.table, 'table');
    collect(el.rack, 'rack');
    function collect(zone, name) {
      const box = zone.getBoundingClientRect();
      zone.querySelectorAll('.tile').forEach((node) => {
        const id = node.dataset.tile;
        seen[id] = (seen[id] || 0) + 1;
        const r = node.getBoundingClientRect();
        out.push({
          node,
          key: id + '#' + seen[id],
          zone: name,
          // מיקום ביחס ל*תוכן* האזור: גם לא מול המסך וגם לא מושפע מגלילה
          x: r.left - box.left + zone.scrollLeft,
          y: r.top - box.top + zone.scrollTop,
          // ובנוסף המיקום המוחלט, למעבר בין אזורים
          sx: r.left,
          sy: r.top,
        });
      });
    }
    return out;
  }

  /** איפה כל אבן יושבת עכשיו, לפני שהציור מוחק אותה. */
  function captureTiles() {
    if (reducedMotion) return null;
    const map = new Map();
    for (const item of tileKeys()) map.set(item.key, item);
    return map;
  }

  /**
   * מנפיש כל אבן מהמקום שבו הייתה למקום שבו היא עכשיו.
   *
   * המדידה היא ביחס לאזור (השולחן או המגש) ולא ביחס למסך, וזה לא פרט
   * טכני: כשגובה המגש משתנה כל השולחן זז כמה פיקסלים, ובמדידה מול המסך
   * *כל* אבן על השולחן הייתה מונפשת בלי שזזה באמת. מדדתי — 15 אבנים
   * שולחן שכולן זזות בדיוק אותו הפרש. זה רעש, לא תנועה.
   *
   * אבן שעברה בין אזורים היא המקרה ההפוך: שם דווקא ההפרש על המסך הוא
   * הנכון, כי שני האזורים שונים.
   */
  /*
   * אבנים שיריב הניח עפות מהצ'יפ שלו אל המקום שלהן על השולחן, אחת אחרי
   * השנייה. בלי זה הן פשוט "הופיעו" — וקשה לראות מה בדיוק הוא עשה ומאיפה.
   * flyFrom נקבע רגע לפני הציור, ונצרך בציור אחד בלבד
   */
  let flyFrom = null;
  const FLY_MS = 520;
  const FLY_STAGGER = 70;

  function glideTiles(before) {
    if (!before) { flyFrom = null; return; }
    const fresh = before.size > 0;
    const fly = flyFrom;
    flyFrom = null;
    const pending = fly ? fly.tiles.slice() : [];
    let flown = 0;

    for (const item of tileKeys()) {
      const prev = before.get(item.key);

      const k = !prev && item.zone === 'table' ? pending.indexOf(Number(item.node.dataset.tile)) : -1;
      if (k >= 0) {
        pending.splice(k, 1);
        const r = item.node.getBoundingClientRect();
        const dx = fly.x - (r.left + r.width / 2);
        const dy = fly.y - (r.top + r.height / 2);
        item.node.animate(
          [
            { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.5) rotate(-8deg)', opacity: 0.3 },
            { opacity: 1, offset: 0.35 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: FLY_MS, delay: flown * FLY_STAGGER, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }
        );
        flown++;
        continue;
      }

      if (!prev) {
        // אבן חדשה על המסך — נכנסת בהתרחבות קצרה במקום להופיע פתאום
        if (fresh) {
          item.node.animate(
            [{ opacity: 0, transform: 'scale(.72)' }, { opacity: 1, transform: 'none' }],
            { duration: 180, easing: 'cubic-bezier(.2,.9,.3,1)' }
          );
        }
        continue;
      }

      const d = M.flipDelta(prev, item);
      if (!d.moved) continue;

      item.node.animate(
        [{ transform: 'translate(' + d.dx + 'px,' + d.dy + 'px)' }, { transform: 'none' }],
        { duration: MOVE_MS, easing: 'cubic-bezier(.2,.8,.25,1)' }
      );
    }
  }

  /** מרכז הצ'יפ של יריב, במסך */
  function chipCenter(p) {
    const chip = el.opponents.children[p - 1];
    if (!chip) return null;
    const r = chip.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /**
   * יריב משך: גב של אבן עף מהבריכה אל הצ'יפ שלו. אבן *גב* — את מה שהוא
   * משך אסור לראות
   */
  function flyBack(p) {
    if (reducedMotion) return;
    const to = chipCenter(p);
    const r = el.statPool.getBoundingClientRect();
    if (!to || !r.width) return;
    const back = document.createElement('div');
    back.className = 'fly-back';
    back.setAttribute('aria-hidden', 'true');
    document.body.appendChild(back);
    const fx = r.left + r.width / 2;
    const fy = r.top + r.height / 2;
    const a = back.animate(
      [
        { transform: 'translate(' + fx + 'px,' + fy + 'px) translate(-50%,-50%) scale(.7)', opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: 'translate(' + to.x + 'px,' + to.y + 'px) translate(-50%,-50%) scale(.45)', opacity: 0.2 },
      ],
      { duration: 480, easing: 'cubic-bezier(.3,.7,.3,1)' }
    );
    a.onfinish = () => back.remove();
    a.oncancel = () => back.remove();
  }

  function render() {
    const before = captureTiles();
    /*
     * הסימון מדבר על החלפת ג'וקר, וזה מהלך שקיים רק כשחוק הנעילה דלוק.
     * כשהוא כבוי הג'וקר זז חופשי ואין מה "לנצל"
     */
    chances = state.prefs.jokerHints && state.prefs.jokerLock && myTurn()
      ? jokerChances() : [];
    renderOpponents();
    renderTable();
    renderRack();
    renderJokerTip();
    updateStatus();
    glideTiles(before);
    if (typeof paintCursor === 'function') paintCursor();
  }

  function renderOpponents() {
    const g = state.game;
    el.opponents.textContent = '';
    for (let p = 1; p < g.playerCount; p++) {
      const info = oppInfo(p);
      const thinking = thinkingFor === p;

      const d = document.createElement('div');
      d.className = 'opp'
        + (g.turn === p ? ' is-turn' : '')
        + (thinking ? ' is-thinking' : '');
      d.style.setProperty('--opp-color', info.color);

      const av = document.createElement('span');
      av.className = 'opp-av';
      av.textContent = info.name.charAt(0);
      d.appendChild(av);

      const main = document.createElement('span');
      main.className = 'opp-main';

      const name = document.createElement('span');
      name.className = 'opp-name';
      name.textContent = info.name;
      if (g.melded[p]) {
        const badge = document.createElement('span');
        badge.className = 'opp-melded';
        badge.textContent = 'פתח';
        name.appendChild(badge);
      }
      if (inMatch()) {
        const total = document.createElement('span');
        total.className = 'opp-total';
        total.dir = 'ltr'; // "−63" ולא "63−" — מספר עם סימן בתוך שורה בעברית
        total.textContent = signed(state.match.totals[p]);
        total.setAttribute('aria-label', 'ניקוד בטורניר ' + state.match.totals[p]);
        name.appendChild(total);
      }
      main.appendChild(name);

      const move = document.createElement('span');
      move.className = 'opp-move';
      if (thinking) {
        move.classList.add('is-dots');
        move.setAttribute('aria-label', 'חושב');
        for (let i = 0; i < 3; i++) move.appendChild(document.createElement('i'));
      } else {
        move.textContent = lastMove[p] || '';
      }
      main.appendChild(move);
      d.appendChild(main);

      const right = document.createElement('span');
      right.className = 'opp-count';
      right.textContent = g.racks[p].length;
      const unit = document.createElement('small');
      unit.textContent = 'אבנים';
      right.appendChild(unit);
      d.appendChild(right);

      el.opponents.appendChild(d);
    }
  }

  function renderTable() {
    el.table.textContent = '';
    const mark = state.prefs.markInvalid;
    const hotJoker = new Set(chances.map((c) => c.setIndex + ':' + c.jokerAt));

    state.workTable.forEach((set, si) => {
      const box = document.createElement('div');
      box.className = 'set';
      if (mark && !T.isValidSet(set)) box.classList.add('is-invalid');
      if (si === state.flashSet) box.classList.add('is-locked');
      box.dataset.set = String(si);

      set.forEach((tile, ti) => {
        const fresh = state.freshTiles.includes(tile);
        let cls = fresh ? 'is-fresh' : '';
        if (justPlayed.includes(tile)) cls += ' is-played';
        if (hotJoker.has(si + ':' + ti)) cls += ' can-take';
        const t = makeTileEl(tile, cls);
        t.dataset.set = String(si);
        t.dataset.index = String(ti);
        if (isSelected('table', si, ti)) t.classList.add('is-selected');
        box.appendChild(t);
      });
      el.table.appendChild(box);
    });

    // מקום לצירוף חדש — מוצג רק כשיש אבן נבחרת שאפשר להניח
    if (state.selection) {
      const slot = document.createElement('div');
      slot.className = 'set-new';
      slot.dataset.newSet = '1';
      slot.textContent = 'צירוף חדש';
      el.table.appendChild(slot);
    }
  }

  /*
   * כמה משבצות בשורה — לפי הרוחב האמיתי של המגש. המשבצות עצמן נשמרות
   * כמספר רץ, ולכן בסיבוב המסך הסידור זורם מחדש בלי לאבד את הרווחים
   */
  let rackCols = 0;
  function measureCols() {
    const cs = getComputedStyle(el.rack);
    const tw = parseFloat(cs.getPropertyValue('--tile-w')) || 42;
    const gap = parseFloat(cs.columnGap) || 3;
    const inner = el.rack.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return Math.max(4, Math.floor((inner + gap) / (tw + gap)));
  }

  /** האבן שנמשכה זה עתה — מודגשת לרגע כדי שיראו איפה היא נחתה */
  let drawnTile = null;

  function renderRack() {
    el.rack.textContent = '';
    rackCols = measureCols();
    el.rack.style.setProperty('--cols', String(rackCols));
    const swap = new Set(chances.map((c) => c.rackIndex));
    const cells = RL.cellCount(state.rackSlots, rackCols);
    let i = 0;
    for (let s = 0; s < cells; s++) {
      const tile = state.rackSlots[s];
      if (tile == null) {
        // משבצת ריקה: יעד להנחה, בגרירה או בהקשה
        const hole = document.createElement('div');
        hole.className = 'rack-slot';
        hole.dataset.slot = String(s);
        el.rack.appendChild(hole);
        continue;
      }
      const t = makeTileEl(tile, swap.has(i) ? 'can-swap' : '');
      t.dataset.rack = String(i);
      t.dataset.slot = String(s);
      if (isSelected('rack', -1, i)) t.classList.add('is-selected');
      if (drawnTile != null && tile === drawnTile) { t.classList.add('is-drawn'); drawnTile = null; }
      el.rack.appendChild(t);
      i++;
    }
  }

  /* סיבוב מסך או שינוי רוחב: אם מספר המשבצות בשורה השתנה — מציירים מחדש */
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (state.game && measureCols() !== rackCols) renderRack();
    }).observe(el.rack);
  }

  function updateStatus() {
    const g = state.game;
    el.statMatchBox.hidden = !inMatch();
    if (inMatch()) {
      const m = state.match;
      el.statMatchLabel.textContent = 'סבב ' + Match.roundNo(m) + '/' + m.rounds;
      el.statMatch.textContent = signed(m.totals[0]);
    }
    el.btnNew.textContent = g.finished && inMatch() && !Match.over(state.match)
      ? 'לסבב הבא' : inMatch() ? 'טורניר חדש' : 'משחק חדש';
    el.statPool.textContent = String(g.poolCount());
    el.statRack.textContent = String(state.workRack.length);
    el.statPlaced.textContent = String(state.freshTiles.length);

    if (g.melded[0]) {
      el.statMeld.textContent = '✓';
      el.statMeld.classList.remove('is-warn');
    } else {
      // כמה שווה מה שהנחתי עד כה — רק צירופים חדשים לגמרי נספרים
      const value = newSetsValue();
      el.statMeld.textContent = value + '/30';
      el.statMeld.classList.toggle('is-warn', value > 0 && value < Rummikub.INITIAL_MELD);
    }

    const commit = el.actions.querySelector('[data-action="commit"]');
    const undo = el.actions.querySelector('[data-action="undo"]');
    const draw = el.actions.querySelector('[data-action="draw"]');
    const busy = !myTurn() || state.aiRunning;
    commit.disabled = busy || !state.freshTiles.length;
    undo.disabled = busy || !undoStack.length;
    draw.disabled = busy;

    el.footerInfo.textContent = state.aiRunning
      ? (thinkingFor > 0
          ? oppInfo(thinkingFor).name + ' ' + verbs(thinkingFor).thinking + '…'
          : lastActor > 0
            ? oppInfo(lastActor).name + ': ' + (lastMove[lastActor] || '')
            : 'תור היריב…')
      : myTurn() ? 'התור שלך' : 'ממתין';
  }

  /** ערך הצירופים שנוצרו בתור הזה מאבני המגש בלבד. */
  function newSetsValue() {
    const original = state.game.table;
    let value = 0;
    for (const set of state.workTable) {
      if (original.some((s) => T.sameMultiset(s, set))) continue;
      value += T.setValue(set);
    }
    return value;
  }

  /* --------------------------------------------------------------------- */
  /* הזזת אבנים — מקור, יעד, וביטול צעד                                     */
  /* --------------------------------------------------------------------- */

  /*
   * מחסנית ביטול בתוך התור. כל שינוי דוחף צילום, וכך "בטל" מחזיר צעד
   * אחד אחורה במקום לאפס את כל התור — זה ההבדל בין ממשק שנוח לתקן בו
   * טעות לבין ממשק שמעניש עליה.
   */
  const undoStack = [];

  function pushUndo() {
    undoStack.push({
      table: state.workTable.map((x) => x.slice()),
      rack: state.workRack.slice(),
      slots: state.rackSlots.slice(),
      fresh: state.freshTiles.slice(),
    });
    if (undoStack.length > 120) undoStack.shift();
  }

  function popUndo() {
    const snap = undoStack.pop();
    if (!snap) return false;
    state.workTable = snap.table;
    setSlots(snap.slots || snap.rack);
    state.freshTiles = snap.fresh;
    clearSelection();
    return true;
  }

  /*
   * הבחירה היא *רשימה* של אבנים. הקשה רגילה בוחרת אבן אחת, כמו תמיד;
   * Ctrl/Shift+קליק, לחיצה ארוכה במגע או Shift+Enter מוסיפים אבן לבחירה
   * (או מורידים אותה). את כל הנבחרות מזיזים יחד — בגרירה של אחת מהן או
   * בהקשה על יעד
   */
  const sameSrc = (a, b) => a.from === b.from && a.setIndex === b.setIndex && a.tileIndex === b.tileIndex;

  function isSelected(from, setIndex, tileIndex) {
    const sel = state.selection;
    return !!sel && sel.some((s) => sameSrc(s, { from, setIndex, tileIndex }));
  }

  const clearSelection = () => { state.selection = null; };

  /** מוסיף אבן לבחירה, או מוריד אותה אם כבר נבחרה */
  function toggleSelected(src) {
    const sel = state.selection || [];
    const rest = sel.filter((s) => !sameSrc(s, src));
    state.selection = rest.length === sel.length ? sel.concat([src]) : rest;
    if (!state.selection.length) state.selection = null;
    const n = state.selection ? state.selection.length : 0;
    say(n ? (n === 1 ? 'אבן אחת נבחרה' : n + ' אבנים נבחרו') : 'הבחירה בוטלה');
  }

  /** אלמנט ה-DOM של אבן לפי מיקומה */
  function nodeOf(src) {
    return src.from === 'rack'
      ? el.rack.querySelector('.tile[data-rack="' + src.tileIndex + '"]')
      : el.table.querySelector('.tile[data-set="' + src.setIndex + '"][data-index="' + src.tileIndex + '"]');
  }

  /** רטט קצר — המשוב שגורם להנחה להרגיש פיזית. */
  /** רעידה קצרה על אלמנט — משוב דחייה שלא תלוי ברטט. */
  function shake(node) {
    if (!node || reducedMotion) return;
    node.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(-3px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 260, easing: 'ease-out' }
    );
  }

  /** משוב מישושי. עובר דרך המודול המשותף, ומכבד את ההגדרה. */
  function feel(name) {
    if (state.prefs.haptics) H.fire(name);
  }

  /**
   * מבצע העברת אבן ממקור ליעד. זו הנקודה היחידה שמשנה את מצב העבודה,
   * ולכן הקשה וגרירה מתנהגות בדיוק אותו הדבר.
   *
   * @param {{from:string,setIndex:number,tileIndex:number,tile:number}} src
   * @param {{kind:string,setIndex:number,insertAt:number}} dst
   * @returns {boolean}
   */
  function applyMove(srcOrList, dst) {
    if (!srcOrList || !dst) return false;
    const srcs = Array.isArray(srcOrList) ? srcOrList : [srcOrList];
    if (dst.kind === 'rack') return moveToRack(srcs, dst.slot);

    // החישוב עצמו ב-moves.js, בלי DOM ועם בדיקות יחידה
    const res = window.RummikubMoves.apply(
      { table: state.workTable, rack: state.workRack, fresh: state.freshTiles }, srcs, dst);
    if (!res.ok) {
      if (res.reason === 'not-fresh') {
        toast(srcs.length > 1
          ? 'אפשר להחזיר למגש רק אבנים שהנחת בתור הזה'
          : 'אפשר להחזיר רק אבנים שהנחת בתור הזה');
      }
      return false;
    }

    pushUndo();
    // אבן שיצאה מהמגש משאירה חור — שאר המגש לא זז
    const pos = RL.positions(state.rackSlots);
    setSlots(RL.lift(state.rackSlots, srcs.filter((x) => x.from === 'rack').map((x) => pos[x.tileIndex])));
    state.freshTiles = res.fresh;

    /*
     * ברגע שצירוף נהיה חוקי הוא נכנס לסדר מעצמו. זה קורה כאן ולא בזמן
     * הציור, כי הסדר הוא של הנתונים עצמם — אחרת האינדקסים שהגרירה
     * עובדת מולם היו מתייחסים למשהו אחר ממה שרואים
     */
    state.workTable = tidy(res.table);

    clearSelection();

    /*
     * שתי תחושות שונות בכוונה: הנחה רגילה היא נקישה קלה, אבל אבן
     * שסגרה צירוף חוקי מקבלת פעימה כפולה. היד יודעת שהצירוף נסגר עוד
     * לפני שהעין הספיקה לבדוק.
     *
     * מאתרים את הצירוף שקיבל את האבנים לפי האבן עצמה ולא לפי האינדקס —
     * הסידור וההסרה מהמקור עשויים להזיז אינדקסים, אבל האבן היא היא.
     * אם הצירוף הפך חוקי, הוא מהבהב בירוק
     */
    let flashIdx = -1;
    if (dst.kind !== 'rack') {
      for (let i = 0; i < state.workTable.length; i++) {
        if (state.workTable[i].includes(res.moved[0])) {
          if (T.isValidSet(state.workTable[i])) flashIdx = i;
          break;
        }
      }
    }
    feel(flashIdx >= 0 ? 'lock' : 'move');
    if (srcs.length > 1) say(srcs.length + ' אבנים הוזזו');

    state.flashSet = flashIdx;
    render();
    state.flashSet = -1;
    saveDraft();
    return true;
  }

  /**
   * הנחה במגש, למשבצת מסוימת (או אחרי האבן האחרונה). המגש חופשי: מה שהיה
   * במשבצת נדחף קדימה עד החור הקרוב, וכל השאר נשאר במקומו.
   *
   * אבנים מהשולחן עוברות קודם את moves.js — שם נאכף שרק אבן שהונחה בתור
   * הזה חוזרת למגש
   */
  function moveToRack(srcs, slot) {
    const fromRack = srcs.filter((x) => x.from === 'rack')
      .sort((a, b) => a.tileIndex - b.tileIndex);
    const fromTable = srcs.filter((x) => x.from === 'table')
      .sort((a, b) => a.setIndex - b.setIndex || a.tileIndex - b.tileIndex);

    let res = null;
    if (fromTable.length) {
      res = window.RummikubMoves.apply(
        { table: state.workTable, rack: state.workRack, fresh: state.freshTiles }, srcs, { kind: 'rack' });
      if (!res.ok) {
        if (res.reason === 'not-fresh') {
          toast(srcs.length > 1
            ? 'אפשר להחזיר למגש רק אבנים שהנחת בתור הזה'
            : 'אפשר להחזיר רק אבנים שהנחת בתור הזה');
        }
        return false;
      }
    }

    const pos = RL.positions(state.rackSlots);
    let slots = RL.lift(state.rackSlots, fromRack.map((x) => pos[x.tileIndex]));
    const tiles = fromRack.map((x) => x.tile).concat(fromTable.map((x) => x.tile));
    slots = RL.place(slots, tiles, slot == null ? RL.end(slots) : slot);
    if (!res && RL.same(slots, state.rackSlots)) return false;

    pushUndo();
    setSlots(slots);
    if (res) {
      state.workTable = tidy(res.table);
      state.freshTiles = res.fresh;
    }
    clearSelection();
    feel('move');
    if (srcs.length > 1) say(srcs.length + ' אבנים הוזזו');
    render();
    saveDraft();
    return true;
  }

  /** מיקום האבן מתוך אלמנט ה-DOM שלה. */
  function sourceOf(node) {
    if (!node) return null;
    const tile = Number(node.dataset.tile);
    if (node.dataset.rack != null) {
      return { from: 'rack', setIndex: -1, tileIndex: Number(node.dataset.rack), tile };
    }
    return {
      from: 'table',
      setIndex: Number(node.dataset.set),
      tileIndex: Number(node.dataset.index),
      tile,
    };
  }

  /* ------------------------------ הקשה ---------------------------------- */

  /**
   * מיקום ההכנסה בין האבנים *שנשארות* (כך moves.js סופר), כשהיעד הוא
   * מקום fullIndex ברשימה המלאה של המגש או של צירוף
   */
  function keptIndex(srcs, from, setIndex, fullIndex) {
    return fullIndex - srcs.filter((s) => s.from === from && s.setIndex === setIndex && s.tileIndex < fullIndex).length;
  }

  /**
   * @param {boolean} [additive] Ctrl/Shift או לחיצה ארוכה: להוסיף לבחירה
   *   (או להוריד ממנה) במקום להזיז אליה
   */
  function handleTap(node, container, additive) {
    if (!myTurn() || state.aiRunning) return;

    if (node) {
      const src = sourceOf(node);
      if (additive) {
        toggleSelected(src);
        feel('pick');
        render();
        return;
      }
      if (isSelected(src.from, src.setIndex, src.tileIndex)) {
        clearSelection();
        render();
        return;
      }
      // יש בחירה קודמת => ההקשה הזו היא היעד
      const sel = state.selection;
      if (sel) {
        // הכול מאותו מקום כמו האבן שהוקשה => זו בחירה חדשה, לא הזזה
        const samePlace = sel.every((x) => x.from === src.from && x.setIndex === src.setIndex);
        if (!samePlace) {
          const dst = src.from === 'rack'
            ? { kind: 'rack', slot: Number(node.dataset.slot) }
            : { kind: 'set', setIndex: src.setIndex, insertAt: keptIndex(sel, 'table', src.setIndex, src.tileIndex + 1) };
          if (applyMove(sel, dst)) return;
        }
      }
      state.selection = [src];
      render();
      return;
    }

    if (!state.selection) return;
    if (container === 'rack') applyMove(state.selection, { kind: 'rack' });
    else { clearSelection(); render(); }
  }

  /* --------------------------------------------------------------------- */
  /* מקלדת                                                                  */
  /* --------------------------------------------------------------------- */

  /*
   * המשחק היה גרירה והקשה בלבד. המקלדת נשענת על **אותו מודל בחירה**
   * שההקשה כבר משתמשת בו — בוחרים אבן, ואז בוחרים יעד — ולכן אין כאן
   * מנגנון שני שצריך להישאר מסונכרן עם הראשון.
   *
   * cursor.zone הוא 'rack' או 'table'. במגש הוא מצביע על אבן, ובשולחן
   * על צירוף שלם, כי זו יחידת היעד.
   */
  const cursor = { zone: 'rack', rack: 0, set: 0, on: false };

  function cursorNode() {
    if (cursor.zone === 'rack') {
      return el.rack.querySelectorAll('.tile')[cursor.rack] || null;
    }
    return el.table.querySelectorAll('.set')[cursor.set] || null;
  }

  function paintCursor() {
    el.rack.querySelectorAll('.is-cursor').forEach((n) => n.classList.remove('is-cursor'));
    el.table.querySelectorAll('.is-cursor').forEach((n) => n.classList.remove('is-cursor'));
    if (!cursor.on) return;
    const node = cursorNode();
    if (node) {
      node.classList.add('is-cursor');
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function moveCursor(delta) {
    if (cursor.zone === 'rack') {
      const n = state.workRack.length;
      if (!n) return;
      // המגש RTL: חץ ימינה הולך לאבן הקודמת
      cursor.rack = (cursor.rack + delta + n) % n;
    } else {
      const n = state.workTable.length;
      if (!n) return;
      cursor.set = (cursor.set + delta + n) % n;
    }
    paintCursor();
  }

  function switchZone(zone) {
    if (zone === 'table' && !state.workTable.length) return;
    cursor.zone = zone;
    cursor.rack = Math.min(cursor.rack, Math.max(0, state.workRack.length - 1));
    cursor.set = Math.min(cursor.set, Math.max(0, state.workTable.length - 1));
    paintCursor();
  }

  /** מה הסמן מצביע עליו, בפורמט שה-applyMove מבין. */
  function cursorSource() {
    if (cursor.zone !== 'rack') return null;
    const tile = state.workRack[cursor.rack];
    if (tile == null) return null;
    return { from: 'rack', setIndex: -1, tileIndex: cursor.rack, tile };
  }

  document.addEventListener('keydown', (e) => {
    if (window.Modal && window.Modal.top()) return;
    if (!myTurn() || state.aiRunning) return;
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;

    const key = e.key;

    if (key === 'Escape') {
      if (state.selection) { clearSelection(); render(); }
      else { cursor.on = false; paintCursor(); }
      return;
    }

    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      e.preventDefault();
      if (!cursor.on) { cursor.on = true; paintCursor(); return; }
      moveCursor(key === 'ArrowRight' ? -1 : 1);
      return;
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventDefault();
      if (!cursor.on) { cursor.on = true; paintCursor(); return; }
      switchZone(key === 'ArrowUp' ? 'table' : 'rack');
      return;
    }

    if (key === 'Enter' || key === ' ') {
      e.preventDefault();
      if (!cursor.on) { cursor.on = true; paintCursor(); return; }

      // Shift+Enter: מוסיף את האבן שתחת הסמן לבחירה (או מוריד אותה)
      if (e.shiftKey && cursor.zone === 'rack') {
        const src = cursorSource();
        if (src) { toggleSelected(src); render(); paintCursor(); }
        return;
      }

      if (!state.selection) {
        // בחירה — רק ממגש, כי משם מניחים
        const src = cursorSource();
        if (!src) { toast('בחרו אבן מהמגש'); return; }
        state.selection = [src];
        render();
        paintCursor();
        return;
      }

      // הנחה על היעד שהסמן מצביע עליו
      const dst = cursor.zone === 'table'
        ? { kind: 'set', setIndex: cursor.set }
        : { kind: 'rack' };
      applyMove(state.selection, dst);
      paintCursor();
      return;
    }

    /* צירוף חדש */
    if (key === 'n' || key === 'N') {
      e.preventDefault();
      if (state.selection) { applyMove(state.selection, { kind: 'new' }); paintCursor(); }
      return;
    }

    /* קיצורים לפעולות */
    if (key === 'Backspace' || key === 'z' || key === 'Z') {
      e.preventDefault();
      const btn = el.actions.querySelector('[data-action="undo"]');
      if (btn && !btn.disabled) btn.click();
      return;
    }
    if (key === 'd' || key === 'D') {
      e.preventDefault();
      const btn = el.actions.querySelector('[data-action="draw"]');
      if (btn && !btn.disabled) btn.click();
      return;
    }
    if (key === 'c' || key === 'C') {
      e.preventDefault();
      const btn = el.actions.querySelector('[data-action="commit"]');
      if (btn && !btn.disabled) btn.click();
    }
  });

  el.table.addEventListener('click', (e) => {
    if (drag.moved) return; // סוף גרירה אינו הקשה
    if (!myTurn() || state.aiRunning) return;

    if (e.target.closest('.set-new') && state.selection) {
      applyMove(state.selection, { kind: 'new' });
      return;
    }
    const setEl = e.target.closest('.set');
    const tileEl = e.target.closest('.tile');
    if (!tileEl && setEl && state.selection) {
      applyMove(state.selection, { kind: 'set', setIndex: Number(setEl.dataset.set) });
      return;
    }
    handleTap(tileEl, 'table', additiveClick(e));
  });

  el.rack.addEventListener('click', (e) => {
    if (drag.moved) return;
    // הקשה על משבצת ריקה כשיש בחירה — מניחים בדיוק שם
    const cell = e.target.closest('.rack-slot');
    if (cell && state.selection && myTurn() && !state.aiRunning) {
      applyMove(state.selection, { kind: 'rack', slot: Number(cell.dataset.slot) });
      return;
    }
    handleTap(e.target.closest('.tile'), 'rack', additiveClick(e));
  });

  /** קליק שמוסיף לבחירה: Ctrl/Cmd/Shift */
  function additiveClick(e) {
    return !!(e.ctrlKey || e.metaKey || e.shiftKey);
  }

  /* ------------------------------ גרירה --------------------------------- */

  /* js/rummikub/drag.js. ההחלטות (מה מותר, מה קורה בשחרור) נשארות כאן */
  const drag = window.RummikubDrag.attach({
    table: el.table,
    rack: el.rack,
    canStart: () => myTurn() && !state.aiRunning,
    sourceOf,
    nodeOf,
    /* גרירה של אבן נבחרת, כשנבחרו כמה, לוקחת את כולן */
    groupOf: (src) => {
      const sel = state.selection;
      if (!sel || sel.length < 2 || !isSelected(src.from, src.setIndex, src.tileIndex)) return null;
      return sel.map((s) => ({ loc: s, node: nodeOf(s) })).filter((x) => x.node);
    },
    onLongPress: (src) => {
      toggleSelected(src);
      feel('pick');
      render();
    },
    onPick: (group) => {
      if (!group) clearSelection();
      feel('pick');
    },
    onDrop: applyMove,
    onCancel: render,
  });

  /* --------------------------------------------------------------------- */
  /* מיון המגש                                                              */
  /* --------------------------------------------------------------------- */

  function sortRack(by) {
    const key = (t) => {
      if (T.isJoker(t)) return [99, 99];
      return by === 'color'
        ? [T.tileColorIndex(t), T.tileNumber(t)]
        : [T.tileNumber(t), T.tileColorIndex(t)];
    };
    const sorted = state.workRack.slice().sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      return ka[0] - kb[0] || ka[1] - kb[1];
    });
    // לפי צבע: חור בין צבע לצבע, כמו שמסדרים מגש אמיתי. ג'וקרים — לחוד
    const groups = [];
    for (const t of sorted) {
      const k = by === 'color' ? key(t)[0] : (T.isJoker(t) ? 99 : 0);
      const last = groups[groups.length - 1];
      if (last && last.k === k) last.tiles.push(t);
      else groups.push({ k, tiles: [t] });
    }
    setSlots(RL.packed(groups.map((g) => g.tiles), rackCols || measureCols()));
    clearSelection();
    render();
    saveDraft();
  }

  /*
   * סידור חכם: מפרק את היד לצירופים החוקיים הטובים ביותר (אותו מנוע
   * שה-AI וה"רמז" משתמשים בו), מקבץ כל צירוף יחד ומסדר אותו לסדר הטבעי,
   * ואז מניח את השאר ממוין לפי מספר. כך רואים מיד מה אפשר לשחק — בדיוק
   * כמו הסידור החכם באפליקציה.
   */
  function arrangeMelds() {
    const rack = state.workRack;
    if (rack.length < 3) { sortRack('number'); return; }

    const packing = AI.bestPacking(rack, { maxNodes: AI.REPACK_NODES });
    if (!packing.sets.length) {
      sortRack('number');
      toast('אין צירוף שלם ביד — סודר לפי מספר');
      return;
    }

    // צירוף גדול קודם, כדי שהמגש ייראה מסודר מהגדול לקטן
    const sets = packing.sets.slice().sort((a, b) => b.length - a.length);
    const used = new Set();
    const groups = [];
    for (const set of sets) {
      set.forEach((i) => used.add(i));
      groups.push(T.orderSet(set.map((i) => rack[i])));
    }

    // מה שלא נכנס לאף צירוף — ממוין לפי מספר ואז צבע, ג'וקר בסוף
    const leftovers = rack.filter((_, i) => !used.has(i));
    leftovers.sort((a, b) => {
      if (T.isJoker(a)) return 1;
      if (T.isJoker(b)) return -1;
      return T.tileNumber(a) - T.tileNumber(b) || T.tileColorIndex(a) - T.tileColorIndex(b);
    });

    // כל צירוף לחוד, עם חור ביניהם, והשאר אחריהם
    setSlots(RL.packed(groups.concat([leftovers]), rackCols || measureCols()));
    clearSelection();
    feel('pick');
    render();
    saveDraft();

    const inSets = groups.reduce((s, g) => s + g.length, 0);
    toast(groups.length === 1
      ? 'סודר צירוף אחד (' + inSets + ' אבנים)'
      : 'סודרו ' + groups.length + ' צירופים (' + inSets + ' אבנים)');
  }

  document.querySelector('.rack-sorts').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    if (btn.dataset.sort === 'melds') arrangeMelds();
    else sortRack(btn.dataset.sort);
  });

  /* --------------------------------------------------------------------- */
  /* תורות                                                                  */
  /* --------------------------------------------------------------------- */

  /** מתחיל תור אנושי: עותק עבודה נקי. */
  function beginTurn() {
    undoStack.length = 0;
    state.workTable = tidy(state.game.snapshotTable());
    /*
     * המגש שעל המסך הוא תמיד שלי (מושב 0), לא של מי שתורו עכשיו. פעם זה
     * היה currentRack — ורענון באמצע תור של יריב הציג לרגע את האבנים
     * *שלו* במגש. בטורניר, שבו יריב פותח כל סבב שני, זה היה קורה כל הזמן
     */
    syncRack(state.game.racks[0]);
    state.freshTiles = [];
    clearSelection();
    render();
    saveSlots();
    if (myTurn()) startTimer();
  }

  function resetTurn() {
    beginTurn();
    saveDraft();
  }

  function commitTurn() {
    const g = state.game;
    const res = g.commitTurn(state.workTable, state.workRack);

    if (!res.ok) {
      feel('reject');
      toast(commitError(res));

      // מסמנים את הצירוף הבעייתי
      if (res.reason === 'invalid-set' && res.badIndex >= 0) {
        const box = el.table.children[res.badIndex];
        if (box) box.classList.add('is-invalid');
      }
      /*
       * הרעידה היא לא קישוט: באייפון הרטט עשוי לא לעבוד בכלל, ואז זה
       * כל מה שמסמן שהמהלך נדחה חוץ מהטוסט
       */
      shake(res.reason === 'invalid-set' && res.badIndex >= 0
        ? el.table.children[res.badIndex]
        : el.actions.querySelector('[data-action="commit"]'));
      return;
    }

    stopTimer();
    logMove(0, 'הנחתי ' + tileCount(state.freshTiles.length), state.freshTiles);

    g.table = tidy(g.table);
    state.workTable = g.snapshotTable();
    state.freshTiles = [];
    clearSelection();
    saveGame();
    render();

    if (res.won) return endGame();
    runOpponents();
  }

  function commitError(res) {
    switch (res.reason) {
      case 'nothing-placed': return 'לא הנחת שום אבן. משוך אבן או הנח משהו';
      case 'invalid-set': return 'יש צירוף שאינו חוקי על השולחן';
      case 'meld-too-low':
        return 'הפתיחה חייבת להיות 30 לפחות — יש לך ' + (res.meldValue || 0);
      case 'meld-touches-table':
        return 'בפתיחה אסור להיעזר באבנים שכבר על השולחן';
      case 'joker-locked':
        return "אי אפשר לפרק צירוף שיש בו ג'וקר. אפשר רק להוסיף לו — או להחליף "
          + "את הג'וקר באבן שהוא מייצג";
      case 'joker-to-rack':
        return "ג'וקר שלקחת מהשולחן חייב לחזור לשולחן באותו תור, לא למגש";
      case 'tiles-mismatch': return 'משהו השתבש בספירת האבנים';
      default: return 'לא ניתן לסיים את התור';
    }
  }

  function drawAndPass() {
    if (state.freshTiles.length) {
      confirmAction('משיכה תחזיר את כל מה שהנחת בתור הזה. להמשיך?', () => {
        resetTurn();
        forceDraw();
      });
      return;
    }
    forceDraw();
  }

  /**
   * משיכה בפועל, בלי לשאול. משמש גם כשנגמר הזמן.
   *
   * @param {{text:string, tiles:number[]}} [penalty] כשהמשיכה היא חלק
   *   מקנס זמן, כדי שהיומן יראה שורה אחת נכונה ולא שתיים חלקיות
   */
  function forceDraw(penalty) {
    const g = state.game;
    stopTimer();

    const d = g.drawTile();
    feel('draw');
    if (penalty) {
      const all = penalty.tiles.concat(d.tile != null ? [d.tile] : []);
      logMove(0, penalty.text, all);
    } else {
      logMove(0, d.empty ? 'לא משכתי — הבריכה ריקה' : 'משכתי אבן',
        d.tile != null ? [d.tile] : null);
    }
    if (d.stalemate) { saveGame(); return endGame(); }
    if (d.empty) toast('הבריכה ריקה — התור עובר');
    /*
     * המשיכה כבר העבירה את התור, ולכן currentRack הוא כבר של היריב.
     * בלי העדכון הזה מונה "ביד" היה מציג את המצב שלפני המשיכה עד שהתור
     * חוזר אליי — האבן שנמשכה פשוט לא נראתה.
     *
     * האבן החדשה נכנסת אחרי האבן האחרונה, ושאר הסידור נשאר. עם מיון
     * אוטומטי — המגש כולו ממוין לפי מספר
     */
    syncRack(g.racks[0]);
    if (state.prefs.autoSort) {
      setSlots(state.workRack.slice().sort((a, b) => {
        const na = T.isJoker(a) ? 99 : T.tileNumber(a);
        const nb = T.isJoker(b) ? 99 : T.tileNumber(b);
        return na - nb || T.tileColorIndex(a) - T.tileColorIndex(b);
      }));
    }
    drawnTile = d.tile;
    saveSlots();

    saveGame();
    render();
    runOpponents();
  }

  /** מריץ את תורות היריבים אחד אחרי השני, עם השהיה. */
  function runOpponents() {
    const g = state.game;
    if (g.finished) return endGame();
    if (g.turn === 0) { beginTurn(); return; }

    const who = g.turn;
    state.aiRunning = true;
    thinkingFor = who;
    lastMove[who] = '';
    justPlayed = [];
    updateStatus();
    renderOpponents();

    setTimeout(() => {
      if (!state.game || state.game !== g) return;
      const before = g.racks[who].length;
      const result = AI.playTurn(g, state.prefs.aiLevel);
      const name = oppInfo(who).name;

      const v = verbs(who);
      thinkingFor = -1;
      lastActor = who;
      justPlayed = result.action === 'meld' ? result.placed.slice() : [];
      lastMove[who] = result.action === 'meld'
        ? v.placed + ' ' + tileCount(result.placed.length)
        : v.drew;

      g.table = tidy(g.table);
      state.workTable = g.snapshotTable();
      if (result.action === 'meld') {
        const c = chipCenter(who);
        if (c) flyFrom = { x: c.x, y: c.y, tiles: result.placed.slice() };
      } else if (before !== g.racks[who].length) {
        flyBack(who);
      }

      if (result.action === 'meld') {
        logMove(who, v.placed + ' ' + tileCount(result.placed.length), result.placed);
      } else {
        logMove(who, before === g.racks[who].length
          ? v.cannot + ' — הבריכה ריקה' : v.drew,
          result.tile != null ? [result.tile] : null);
      }

      render();
      saveGame();
      feel('opponent');

      if (result.action === 'meld') {
        toast(name + ' ' + v.placed + ' ' + tileCount(result.placed.length)
          + ' · ' + v.leftHim + ' ' + g.racks[who].length);
      } else if (before === g.racks[who].length) {
        toast(name + ' ' + v.cannot + ' — הבריכה ריקה');
      }

      // ההבהוב מתפוגג לבד, בלי לצייר מחדש את כל השולחן
      setTimeout(() => {
        justPlayed = [];
        el.table.querySelectorAll('.tile.is-played')
          .forEach((t) => t.classList.remove('is-played'));
      }, 1800);

      if (g.finished) { state.aiRunning = false; return endGame(); }
      setTimeout(() => {
        if (!state.game || state.game !== g) return;
        if (g.turn === 0) {
          state.aiRunning = false;
          beginTurn();
          updateStatus();
        } else {
          runOpponents();
        }
      }, AI_READ);
    }, AI_THINK);
  }

  /* --------------------------------------------------------------------- */
  /* סוף משחק                                                               */
  /* --------------------------------------------------------------------- */

  /*
   * רגע היציאה. לפני הטבלה — רגע של שקט שבו רואים מה קרה: המגש התרוקן,
   * מישהו "יצא". אצלי האבנים על השולחן עושות גל; אצל יריב הצ'יפ שלו
   * זוהר. בלי הרגע הזה הסיום היה חלון שקופץ באמצע הנחה
   */
  const GOOUT_MS = 1500;
  function goOutMoment(g) {
    const iWon = g.winner === 0;
    const out = g.winner >= 0 && g.racks[g.winner].length === 0;
    const info = oppInfo(g.winner);

    const box = document.createElement('div');
    box.className = 'goout' + (iWon ? ' is-mine' : '');
    box.setAttribute('aria-hidden', 'true'); // ההכרזה עוברת ב-say()
    const title = document.createElement('span');
    title.className = 'goout-title';
    const sub = document.createElement('span');
    sub.className = 'goout-sub';
    if (out) {
      title.textContent = iWon ? 'יצאת!' : info.name + (info.f ? ' יצאה!' : ' יצא!');
      sub.textContent = iWon ? 'המגש ריק' : (info.f ? 'המגש שלה ריק' : 'המגש שלו ריק');
    } else {
      title.textContent = 'הבריכה נגמרה';
      sub.textContent = g.winner < 0 ? 'אין מנצח'
        : (iWon ? 'היד שלך הכי זולה' : (info.f ? 'היד שלה הכי זולה' : 'היד שלו הכי זולה'));
    }
    box.append(title, sub);
    document.getElementById('main').appendChild(box);
    setTimeout(() => box.remove(), GOOUT_MS + 900);

    if (reducedMotion) return;
    if (iWon) {
      el.table.querySelectorAll('.tile').forEach((t, i) => {
        t.animate(
          [{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.07)' }, { transform: 'none' }],
          { duration: 460, delay: Math.min(i * 22, 700), easing: 'cubic-bezier(.3,.7,.3,1)' }
        );
      });
    } else if (g.winner > 0) {
      const chip = el.opponents.children[g.winner - 1];
      if (chip) chip.classList.add('is-winner');
    }
  }

  function endGame() {
    const g = state.game;
    state.aiRunning = false;
    stopTimer();
    say(g.winner === 0 ? 'ניצחת!' : oppInfo(g.winner).name + ' ' + verbs(g.winner).finishedFirst, true);
    feel(g.winner === 0 ? 'win' : 'reject');
    logMove(g.winner === 0 ? 0 : g.winner,
      g.winner === 0 ? 'סיימתי ראשון — ניצחתי' : verbs(g.winner).finishedFirst);
    const scores = g.finalScores();
    const iWon = g.winner === 0;

    /* רישום בטורניר. כבר רשום (רענון ברגע הסיום) — לא סופרים שוב, גם לא בסטטיסטיקות */
    const fresh = !Match.has(state.match, g.seed);
    state.match = Match.record(state.match, scores, g.winner, g.seed);
    saveMatch();
    const m = state.match;
    const matchDone = Match.over(m);

    if (fresh) {
      const stats = readStats();
      stats.played += 1;
      if (iWon) stats.won += 1;
      if (scores[0] > (stats.best || 0)) stats.best = scores[0];

      /*
       * צבירה לצורך ממוצע, ורצף הניצחונות הנוכחי. בלי הצבירה "ממוצע" היה
       * ניחוש, ובלי הרצף אין שום מדד שמתאפס — וזה מה שגורם למשחק הבא
       * להיות מעניין
       */
      stats.totalScore = (stats.totalScore || 0) + scores[0];
      stats.streak = iWon ? (stats.streak || 0) + 1 : 0;
      if ((stats.streak || 0) > (stats.bestStreak || 0)) stats.bestStreak = stats.streak;

      if (m.rounds > 1 && matchDone) {
        stats.matches = (stats.matches || 0) + 1;
        const lead = Match.leaders(m);
        if (lead.length === 1 && lead[0] === 0) stats.matchesWon = (stats.matchesWon || 0) + 1;
      }
      store.write(STATS_KEY, stats);
    }

    const who = (i) => (i === 0 ? 'אתה' : oppInfo(i).name);
    const roundLine = iWon ? 'רוקנת את המגש' : oppInfo(g.winner).name + ' ' + verbs(g.winner).finishedFirst;

    if (m.rounds <= 1) {
      el.overTitle.textContent = iWon ? 'ניצחת!' : 'המשחק נגמר';
      el.overSub.textContent = roundLine;
      el.overStats.innerHTML = scores.map((sc, i) => `
        <div class="win-stat${i === g.winner ? ' is-best' : ''}">
          <span class="k">${who(i)}${i === g.winner ? ' 🏆' : ''}</span>
          <span class="v">${sc}</span>
        </div>`).join('');
      el.btnOverNew.textContent = 'משחק חדש';
    } else {
      /*
       * טבלת הטורניר: הסבב הזה ליד הסך, מסודר מהמוביל. בסוף הטורניר הכותרת
       * היא הטורניר, לא הסבב — זה מה שבאמת נגמר
       */
      const lead = Match.leaders(m);
      const order = Match.standings(m);
      if (matchDone) {
        const sole = lead.length === 1 ? lead[0] : -1;
        el.overTitle.textContent = sole === 0 ? 'ניצחת בטורניר!'
          : sole > 0 ? oppInfo(sole).name + (oppInfo(sole).f ? ' ניצחה' : ' ניצח') + ' בטורניר'
            : 'תיקו בטורניר';
        el.overSub.textContent = 'סבב אחרון: ' + roundLine;
      } else {
        el.overTitle.textContent = 'סבב ' + Match.played(m) + ' מתוך ' + m.rounds;
        el.overSub.textContent = roundLine;
      }
      el.overStats.innerHTML = `
        <div class="match-table" role="table" aria-label="טבלת הטורניר">
          <div class="match-row match-head" role="row">
            <span role="columnheader">שחקן</span>
            <span role="columnheader">הסבב</span>
            <span role="columnheader">סה״כ</span>
          </div>
          ${order.map((r) => `
          <div class="match-row${lead.includes(r.seat) ? ' is-lead' : ''}" role="row">
            <span role="cell">${who(r.seat)}${r.seat === g.winner ? ' 🏆' : ''}</span>
            <span role="cell" class="num" dir="ltr">${signed(scores[r.seat])}</span>
            <span role="cell" class="num total" dir="ltr">${signed(r.total)}</span>
          </div>`).join('')}
        </div>`;
      el.btnOverNew.textContent = matchDone ? 'טורניר חדש' : 'לסבב הבא';
    }

    render();
    goOutMoment(g);
    setTimeout(() => openModal(el.overModal), GOOUT_MS);
  }

  function spawnConfetti() {
    const colors = ['#4f6ef7', '#23996b', '#e9a94e', '#e14b52', '#7f9bff'];
    let html = '';
    for (let i = 0; i < 14; i++) {
      html += `<i style="left:${Math.random() * 100}%;background:${
        colors[(Math.random() * colors.length) | 0]};animation-delay:${Math.random() * 400}ms"></i>`;
    }
    el.confetti.innerHTML = html;
  }

  /* --------------------------------------------------------------------- */
  /* רמז                                                                    */
  /* --------------------------------------------------------------------- */

  function showHint() {
    const g = state.game;
    const rack = state.workRack;

    const packing = g.melded[0]
      ? AI.bestPacking(rack)
      : AI.bestPacking(rack, { minValue: Rummikub.INITIAL_MELD });

    if (!packing.sets.length) {
      const ext = AI.extendTable(state.workTable, rack);
      if (ext.placed.length && g.melded[0]) {
        toast('אפשר להוסיף ' + ext.placed.length + ' אבנים לצירופים שעל השולחן');
        return;
      }
      toast(g.melded[0] ? 'אין מהלך — כדאי למשוך' : 'אין עדיין 30 נקודות לפתיחה');
      return;
    }

    /*
     * הצירוף הראשון שנמצא נבחר באמת — לא רק נצבע. כך גרירה אחת או הקשה
     * על "צירוף חדש" מניחה אותו כולו
     */
    state.selection = packing.sets[0].map((i) => ({ from: 'rack', setIndex: -1, tileIndex: i, tile: rack[i] }));
    render();
    toast(g.melded[0]
      ? 'הצירוף המסומן נבחר — גררו אותו לשולחן'
      : 'פתיחה אפשרית בשווי ' + packing.value + ' — הצירוף הראשון נבחר');
  }

  /* --------------------------------------------------------------------- */
  /* פעולות                                                                 */
  /* --------------------------------------------------------------------- */

  el.actions.addEventListener('click', (e) => {
    const btn = e.target.closest('.tool');
    if (!btn || !state.game) return;
    switch (btn.dataset.action) {
      case 'undo':
        if (popUndo()) { render(); saveDraft(); }
        else toast('אין מה לבטל');
        break;
      case 'hint': showHint(); break;
      case 'draw': drawAndPass(); break;
      case 'commit': commitTurn(); break;
    }
  });

  /* --------------------------------------------------------------------- */
  /* משחק חדש / טעינה                                                       */
  /* --------------------------------------------------------------------- */

  /** טורניר חדש לפי ההגדרות, והסבב הראשון שלו */
  function newGame() {
    state.match = Match.create({
      rounds: Number(state.prefs.matchRounds) || 1,
      players: Number(state.prefs.players) || 2,
    });
    saveMatch();
    startRound(true);
  }

  /** הסבב הבא בטורניר, או טורניר חדש אם הוא נגמר */
  function nextRound() {
    if (!state.match || Match.over(state.match)) { newGame(); return; }
    startRound(false);
  }

  function startRound(isNew) {
    closeModal(el.overModal);
    lastMove.length = 0;
    thinkingFor = -1;
    lastActor = -1;
    moveLog = [];
    logUnread = 0;
    el.logDot.hidden = true;
    saveLog();
    stopTimer();
    justPlayed = [];
    state.rackSlots = [];
    state.game = new Rummikub({
      players: state.match.players,
      rules: { jokerLock: !!state.prefs.jokerLock },
      first: Match.firstOf(state.match),
    });
    state.aiRunning = false;
    store.remove(SAVE_KEY + '.draft');
    beginTurn();
    saveGame();
    if (!inMatch()) toast('משחק חדש');
    else if (isNew) toast('טורניר חדש — ' + state.match.rounds + ' סבבים');
    else toast('סבב ' + Match.roundNo(state.match) + ' מתוך ' + state.match.rounds);
    // בטורניר הפתיחה עוברת בסבב — אם זה לא אני, היריבים מתחילים
    if (state.game.turn !== 0) {
      stopTimer();
      say(oppInfo(state.game.turn).name + ' ' + (oppInfo(state.game.turn).f ? 'פותחת' : 'פותח') + ' את הסבב');
      runOpponents();
    }
  }

  /** טיוטת התור נשמרת בנפרד, כדי שרענון באמצע תור לא יאבד סידור. */
  function saveDraft() {
    saveSlots();
    store.write(SAVE_KEY + '.draft', {
      table: state.workTable,
      rack: state.workRack,
      slots: state.rackSlots,
      fresh: state.freshTiles,
      turn: state.game.turn,
      moves: state.game.moves,
    });
  }

  function loadDraft() {
    const d = store.read(SAVE_KEY + '.draft', null);
    if (!d || d.turn !== 0 || d.moves !== state.game.moves) return false;
    // כל האבנים חייבות להסתדר עם המצב השמור, אחרת מתעלמים מהטיוטה
    const expect = [].concat(...state.game.table, state.game.racks[0]);
    const got = [].concat(...d.table, d.rack);
    if (!T.sameMultiset(expect, got)) return false;
    state.workTable = d.table.map((s) => s.slice());
    // המשבצות — רק אם הן באמת אותו מגש; אחרת המגש נבנה מהרשימה
    if (Array.isArray(d.slots) && T.sameMultiset(RL.compact(d.slots), d.rack)) setSlots(d.slots);
    else { state.rackSlots = []; syncRack(d.rack); }
    state.freshTiles = d.fresh.slice();
    return true;
  }

  /* --------------------------------------------------------------------- */
  /* מודלים והגדרות                                                         */
  /* --------------------------------------------------------------------- */

  el.btnTheme.addEventListener('click', () => {
    const order = { auto: 'light', light: 'dark', dark: 'auto' };
    state.prefs.theme = order[state.prefs.theme] || 'light';
    savePrefs();
    applyTheme();
  });

  el.btnHelp.addEventListener('click', () => openModal(el.helpModal));

  /* --------------------------------------------------------------------- */
  /* סטטיסטיקות                                                             */
  /* --------------------------------------------------------------------- */

  const readStats = () => store.read(STATS_KEY, {
    played: 0, won: 0, best: 0, totalScore: 0, streak: 0, bestStreak: 0, matches: 0, matchesWon: 0,
  });

  function renderStats() {
    const s = readStats();
    const rate = s.played ? Math.round((s.won / s.played) * 100) : 0;
    const avg = s.played ? Math.round((s.totalScore || 0) / s.played) : 0;

    const rows = [
      ['משחקים (סבבים)', String(s.played || 0)],
      ['ניצחונות', s.played ? s.won + ' (' + rate + '%)' : '0'],
      ['הניקוד הגבוה ביותר', String(s.best || 0)],
      ['ניקוד ממוצע', s.played ? String(avg) : '—'],
      ['רצף ניצחונות נוכחי', String(s.streak || 0)],
      ['הרצף הארוך ביותר', String(s.bestStreak || 0)],
    ];
    if (s.matches) {
      rows.push(['טורנירים שהושלמו', String(s.matches)]);
      rows.push(['ניצחונות בטורנירים', s.matchesWon + ' (' + Math.round(((s.matchesWon || 0) / s.matches) * 100) + '%)']);
    }

    el.statsTable.innerHTML = rows
      .map(([name, value]) =>
        '<div class="stats-row"><span class="name">' + name +
        '</span><span class="best">' + value + '</span></div>')
      .join('');
  }

  el.btnStats.addEventListener('click', () => {
    renderStats();
    openModal(el.statsModal);
  });

  el.btnClearStats.addEventListener('click', () => {
    confirmAction('לאפס את כל הסטטיסטיקות? אי אפשר לשחזר.', () => {
      store.remove(STATS_KEY);
      renderStats();
      toast('הנתונים אופסו');
    });
  });


  el.btnLog.addEventListener('click', () => {
    logUnread = 0;
    el.logDot.hidden = true;
    renderLog();
    openModal(el.logModal);
  });

  el.btnSettings.addEventListener('click', () => {
    el.settingsModal.querySelectorAll('[data-pref]').forEach((i) => {
      i.checked = !!state.prefs[i.dataset.pref];
    });
    el.optPlayers.value = String(state.prefs.players);
    el.optAiLevel.value = state.prefs.aiLevel;
    el.optTurnTimer.value = String(state.prefs.turnTimer);
    el.optRounds.value = String(state.prefs.matchRounds || 1);

    /*
     * אומרים למשתמש מה באמת קורה במכשיר שלו. באייפון הרטט מגיע מטריק
     * שאפל סגרה ב-iOS 26.5, ועדיף להגיד את זה מאשר להציג מתג שלא עושה
     * כלום
     */
    const mode = H.supported();
    el.hapticsNote.textContent =
      mode === 'vibrate' ? 'משוב מישושי על הנחה, דחייה וסיום'
      : mode === 'ios-switch'
        ? 'באייפון הרטט מוגבל לנקישה אחידה, ובגרסאות iOS חדשות הוא עשוי לא לעבוד כלל'
        : 'הדפדפן הזה אינו מאפשר רטט לדף. המשוב החזותי פועל כרגיל';
    el.optHaptics.disabled = mode === 'none';

    openModal(el.settingsModal);
  });

  el.settingsModal.addEventListener('change', (e) => {
    const input = e.target.closest('[data-pref]');
    if (input) {
      state.prefs[input.dataset.pref] = input.checked;
      savePrefs();
      if (input.dataset.pref === 'haptics') H.setEnabled(input.checked);
      if (input.dataset.pref === 'jokerLock' && state.game) {
        state.game.setRule('jokerLock', input.checked);
        saveGame();
      }
      if (input.dataset.pref === 'tidySets') {
        state.workTable = tidy(state.workTable);
        clearSelection();
      }
      render();
      return;
    }
    if (e.target === el.optTurnTimer) {
      state.prefs.turnTimer = Number(el.optTurnTimer.value);
      savePrefs();
      // מתחיל לספור מיד אם זה התור שלי, ונעלם אם כובה
      if (myTurn()) startTimer(); else stopTimer();
      return;
    }
    if (e.target === el.optAiLevel) {
      // משנה מיד — אין צורך להתחיל משחק חדש בשביל להחליף יריב
      state.prefs.aiLevel = el.optAiLevel.value;
      savePrefs();
      return;
    }
    if (e.target === el.optRounds) {
      state.prefs.matchRounds = Number(el.optRounds.value);
      savePrefs();
      /*
       * אם עוד לא נגמר אף סבב, המשחק הנוכחי פשוט הופך לסבב הראשון של
       * הטורניר החדש. אחרת — באמצע טורניר — השינוי חל מהטורניר הבא
       */
      if (state.match && !Match.played(state.match)) {
        state.match = Match.create({ rounds: state.prefs.matchRounds, players: state.match.players });
        saveMatch();
        render();
      } else {
        toast('יחול מהטורניר הבא');
      }
      return;
    }
    if (e.target === el.optPlayers) {
      state.prefs.players = Number(el.optPlayers.value);
      savePrefs();
      closeModal(el.settingsModal);
      newGame();
    }
  });

  el.btnNew.addEventListener('click', () => {
    const m = state.match;
    // סבב שנגמר באמצע טורניר: הכפתור הוא "לסבב הבא"
    if (state.game && state.game.finished && inMatch() && !Match.over(m)) { nextRound(); return; }
    const midMatch = inMatch() && Match.played(m) > 0 && !Match.over(m);
    if (midMatch) {
      confirmAction('לפרוש מהטורניר ולהתחיל טורניר חדש? הניקוד המצטבר יימחק.', newGame);
    } else if (state.game && !state.game.finished && state.game.moves > 2) {
      confirmAction(inMatch() ? 'להתחיל טורניר חדש? ההתקדמות תימחק.' : 'להתחיל משחק חדש? ההתקדמות תימחק.', newGame);
    } else {
      newGame();
    }
  });
  el.btnOverNew.addEventListener('click', nextRound);

  el.btnConfirmOk.addEventListener('click', () => {
    const fn = state.confirmAction;
    state.confirmAction = null;
    closeModal(el.confirmModal);
    if (fn) fn();
  });

  document.querySelectorAll('[data-close-modal]').forEach((b) => {
    b.addEventListener('click', () => closeModal(b.closest('.modal')));
  });
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) closeModal(m); });
  });

  /*
   * טיימר שממשיך לרוץ כשהמסך כבוי הוא רק דרך להפסיד בלי לדעת. כשחוזרים
   * ללשונית הוא מתחיל את הספירה מחדש
   */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopTimer();
    else if (myTurn()) startTimer();
  });

  window.addEventListener('pagehide', () => { saveGame(); saveDraft(); });
  window.addEventListener('beforeunload', () => { saveGame(); saveDraft(); });

  /* --------------------------------------------------------------------- */
  /* אתחול                                                                  */
  /* --------------------------------------------------------------------- */

  function init() {
    applyTheme();
    spawnConfetti();

    const saved = store.read(SAVE_KEY, null);
    const g = saved ? Rummikub.deserialize(saved) : null;

    /*
     * הטורניר נשמר לחוד. אם הוא לא מתאים למשחק השמור (נשמר לפני שהיה
     * טורניר, או שמספר השחקנים שונה) — המשחק השמור הוא סבב בודד
     */
    const m = store.read(MATCH_KEY, null);
    state.match = Match.valid(m) && (!g || m.players === g.playerCount)
      ? m
      : Match.create({ rounds: 1, players: g ? g.playerCount : Number(state.prefs.players) || 2 });

    if (g && g.finished && inMatch() && !Match.has(state.match, g.seed)) {
      /* הסבב נגמר והדף נסגר לפני שנרשם — מציגים את הסוף עכשיו, והוא נרשם */
      state.game = g;
      state.workTable = tidy(g.snapshotTable());
      syncRack(g.racks[0]);
      state.freshTiles = [];
      loadLog();
      endGame();
    } else if (g && g.finished && inMatch() && !Match.over(state.match)) {
      // הסבב נגמר ונרשם, וסגרו את הדף לפני הסבב הבא
      nextRound();
    } else if (g && !g.finished) {
      state.game = g;
      const sl = store.read(SLOTS_KEY, null);
      if (sl && sl.seed === g.seed && Array.isArray(sl.slots)) state.rackSlots = sl.slots;
      state.prefs.players = g.playerCount;
      // ההגדרה גוברת על מה שנשמר, אחרת שינוי חוק לא היה תופס במשחק פתוח
      g.setRule('jokerLock', !!state.prefs.jokerLock);
      loadLog();
      if (!loadDraft()) beginTurn();
      render();
      if (g.turn !== 0) runOpponents();
      else startTimer();
    } else {
      newGame();
    }

    if (!store.ok) setTimeout(() => toast('אחסון מקומי חסום — ההתקדמות לא תישמר'), 900);
  }

  init();
})();
