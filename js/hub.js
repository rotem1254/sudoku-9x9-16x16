/* =============================================================================
 * hub.js — המרכז (index.html)
 * -----------------------------------------------------------------------------
 * היה סקריפט inline בתוך הדף. הוצא לקובץ כדי שמדיניות האבטחה (CSP ב-
 * vercel.json) תוכל לאסור כל סקריפט inline — ההגנה העיקרית מפני הזרקת
 * קוד — וכדי שייכנס למטמון ולגרסאות כמו כל קובץ אחר.
 * =========================================================================== */
/*
 * הסקריפט של המרכז קטן ועצמאי בכוונה: הוא רק מיישר את ערכת הנושא ומציג
 * "יש משחק שמור" לכל משחק. אין סיבה לטעון בשבילו את מנועי המשחקים.
 */
(function () {
  'use strict';

  var PREFS = 'sudoku.v1.prefs';

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  /* --- ערכת נושא: משותפת לכל האתר, ולכן נשמרת תחת אותו מפתח --- */
  function applyTheme() {
    var prefs = read(PREFS, {});
    var pref = prefs.theme || 'auto';
    var dark = pref === 'dark' ||
      (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  document.getElementById('btnTheme').addEventListener('click', function () {
    var prefs = read(PREFS, {});
    var order = { auto: 'light', light: 'dark', dark: 'auto' };
    prefs.theme = order[prefs.theme || 'auto'] || 'light';
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (e) {}
    applyTheme();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  /* --- תגיות "משחק שמור" --- */
  function fmt(sec) {
    sec = Math.floor(sec || 0);
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  var DIFF = { easy: 'קל', medium: 'בינוני', hard: 'קשה', expert: 'מומחה' };

  // סודוקו שומר בנפרד לכל סוג לוח — מציגים את המתקדם מביניהם
  var SUDOKU_MODES = { '9': '9×9', '16': '16×16', 'x9': 'אלכסון' };
  var best = null;
  Object.keys(SUDOKU_MODES).forEach(function (mode) {
    var s = read('sudoku.v1.save.' + mode, null);
    if (!s || s.finished) return;
    var filled = (s.values || []).filter(Boolean).length;
    var total = (s.values || []).length || 1;
    var ratio = filled / total;
    if (!best || ratio > best.ratio) {
      best = { ratio: ratio, label: SUDOKU_MODES[mode], difficulty: s.difficulty };
    }
  });
  var tagS = document.getElementById('tagSudoku');
  if (best) {
    tagS.textContent = 'ממשיכים ' + best.label + ' · ' + (DIFF[best.difficulty] || '');
    tagS.classList.add('is-live');
  } else {
    tagS.textContent = '4 רמות קושי';
  }

  var rk = read('rummikub.v1.save', null);
  var tagR = document.getElementById('tagRummikub');
  if (tagR) {
    if (rk && !rk.finished && rk.moves > 0) {
      tagR.textContent = 'ממשיכים · ' + (rk.racks && rk.racks[0] ? rk.racks[0].length : 0) + ' אבנים';
      tagR.classList.add('is-live');
    } else {
      tagR.textContent = '2–4 שחקנים';
    }
  }

  var sol = read('solitaire.v1.save', null);
  var tagK = document.getElementById('tagSolitaire');
  if (sol && !sol.finished && sol.moves > 0) {
    tagK.textContent = 'ממשיכים · ' + fmt(sol.elapsed);
    tagK.classList.add('is-live');
  } else {
    tagK.textContent = '52 קלפים';
  }

  var bb = read('blockblast.v1.save', null);
  var bbStats = read('blockblast.v1.stats', null);
  var tagB = document.getElementById('tagBlockBlast');
  if (tagB) {
    if (bb && !bb.finished && bb.moves > 0) {
      tagB.textContent = 'ממשיכים · ' + bb.score + ' נק׳';
      tagB.classList.add('is-live');
    } else if (bbStats && bbStats.best) {
      tagB.textContent = 'שיא · ' + bbStats.best;
    } else {
      tagB.textContent = 'חדש';
    }
  }

  var g2 = read('g2048.v1.save', null);
  var g2Stats = read('g2048.v1.stats', null);
  var tag2 = document.getElementById('tag2048');
  if (tag2) {
    if (g2 && Array.isArray(g2.grid) && g2.moves > 0 &&
        g2.grid.filter(Boolean).length < g2.grid.length) {
      tag2.textContent = 'ממשיכים · ' + g2.score + ' נק׳';
      tag2.classList.add('is-live');
    } else if (g2Stats && g2Stats.best) {
      tag2.textContent = 'שיא · ' + g2Stats.best;
    } else {
      tag2.textContent = 'חדש';
    }
  }

  var bu = read('bubbles.v1.save', null);
  var buStats = read('bubbles.v1.stats', null);
  var tagBu = document.getElementById('tagBubbles');
  if (tagBu) {
    if (bu && !bu.over && bu.shots > 0) {
      tagBu.textContent = 'ממשיכים · ' + bu.score + ' נק׳';
      tagBu.classList.add('is-live');
    } else if (buStats && buStats.best) {
      tagBu.textContent = 'שיא · ' + buStats.best;
    } else {
      tagBu.textContent = 'חדש';
    }
  }

  var mj = read('mahjong.v1.save', null);
  var mjStats = read('mahjong.v1.stats', null);
  var tagMj = document.getElementById('tagMahjong');
  if (tagMj) {
    var mjLeft = mj && Array.isArray(mj.tiles) ? mj.tiles.filter(function (t) { return t.alive; }).length : 0;
    if (mj && !mj.finished && mjLeft > 0 && mjLeft < 144) {
      tagMj.textContent = 'ממשיכים · ' + mjLeft + ' אבנים';
      tagMj.classList.add('is-live');
    } else if (mjStats && mjStats.bestTime) {
      tagMj.textContent = 'שיא · ' + fmt(mjStats.bestTime);
    } else {
      tagMj.textContent = 'פריסת הצב';
    }
  }

  var tt = read('tetris.v1.save', null);
  var ttStats = read('tetris.v1.stats', null);
  var tagT = document.getElementById('tagTetris');
  if (tagT) {
    if (tt && !tt.over && tt.score > 0) {
      tagT.textContent = 'ממשיכים · ' + tt.score + ' נק׳';
      tagT.classList.add('is-live');
    } else if (ttStats && ttStats.best) {
      tagT.textContent = 'שיא · ' + ttStats.best;
    } else {
      tagT.textContent = 'חדש';
    }
  }

  var sn = read('snake.v1.save', null);
  var snStats = read('snake.v1.stats', null);
  var tagSn = document.getElementById('tagSnake');
  if (tagSn) {
    var snBest = 0;
    if (snStats && snStats.best) {
      Object.keys(snStats.best).forEach(function (k) { snBest = Math.max(snBest, snStats.best[k] || 0); });
    }
    if (sn && !sn.over && sn.steps > 0) {
      tagSn.textContent = 'ממשיכים · ' + sn.score + ' תפוחים';
      tagSn.classList.add('is-live');
    } else if (snBest) {
      tagSn.textContent = 'שיא · ' + snBest;
    } else {
      tagSn.textContent = 'חדש';
    }
  }

  var ch = read('chess.v1.save', null);
  var tagCh = document.getElementById('tagChess');
  if (tagCh) {
    if (ch && Array.isArray(ch.moves) && ch.moves.length > 0) {
      tagCh.textContent = 'ממשיכים · מהלך ' + (Math.floor(ch.moves.length / 2) + 1);
      tagCh.classList.add('is-live');
    } else {
      tagCh.textContent = 'מול מחשב או חבר';
    }
  }

  var bj = read('blackjack.v1.save', null);
  var tagBj = document.getElementById('tagBlackjack');
  if (tagBj) {
    var bank = bj && bj.table ? bj.table.bankroll : null;
    if (bj && bj.rounds > 0 && typeof bank === 'number') {
      tagBj.textContent = 'קופה · ' + bank.toLocaleString('en-US');
      tagBj.classList.add('is-live');
    } else {
      tagBj.textContent = 'חפיסה אחת עד שמונה';
    }
  }

  var pk = read('poker.v1.save', null);
  var tagPk = document.getElementById('tagPoker');
  if (tagPk) {
    if (pk && !pk.over && pk.hand > 0) {
      tagPk.textContent = 'ממשיכים · יד ' + pk.hand +
        (typeof pk.chips === 'number' ? ' · ' + pk.chips.toLocaleString('en-US') : '');
      tagPk.classList.add('is-live');
    } else {
      tagPk.textContent = 'טקסס הולדם';
    }
  }

  var bgm = read('backgammon.v1.save', null);
  var tagBgm = document.getElementById('tagBackgammon');
  if (tagBgm) {
    if (bgm && bgm.phase && !(bgm.result && bgm.result.matchOver)) {
      tagBgm.textContent = bgm.matchTo
        ? 'ממשיכים · ' + bgm.score[0] + '–' + bgm.score[1] + ' עד ' + bgm.matchTo
        : 'ממשיכים · משחק ' + (bgm.gameNo || 1);
      tagBgm.classList.add('is-live');
    } else {
      tagBgm.textContent = 'מול מחשב או חבר';
    }
  }

  /* --- האתגר היומי --- */
  (function () {
    var D = window.SudokuDaily;
    var card = document.getElementById('dailyCard');
    if (!D || !card) return;
    var today = D.dateKey();
    var d = new Date();
    var DIFF_HE = D.DIFF_LABELS;
    document.getElementById('dailyMonth').textContent =
      d.toLocaleDateString('he-IL', { month: 'short' }).replace('.', '');
    document.getElementById('dailyDay').textContent = String(d.getDate());

    var h;
    try { h = D.load(localStorage); } catch (e) { h = { days: {}, best: 0 }; }
    var entry = h.days[today];
    var streak = D.streak(h, today);
    var save = read('sudoku.v1.save.daily', null);
    var started = save && save.daily === today && !save.finished &&
      (save.values || []).some(function (v, i) { return v && !save.puzzle[i]; });

    document.getElementById('dailySub').textContent =
      'סודוקו #' + D.number(today) + ' · ' + DIFF_HE[D.difficultyFor(today)];

    var status = document.getElementById('dailyStatus');
    if (entry) {
      status.innerHTML = '<span aria-hidden="true">✓</span><span class="sr-only">נפתר,</span> ' + fmt(entry.t);
      card.classList.add('is-done');
    } else if (started) {
      status.textContent = 'ממשיכים';
      card.classList.add('is-live');
    } else {
      status.textContent = 'חדש היום';
    }
    if (streak) {
      var s = document.createElement('span');
      s.className = 'daily-card-streak';
      s.innerHTML = '<span aria-hidden="true">🔥 ' + streak + '</span><span class="sr-only">רצף של ' + streak + ' ימים</span>';
      status.after(s);
    }
  })();

  applyTheme();
})();
