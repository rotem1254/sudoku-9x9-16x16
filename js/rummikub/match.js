/* =============================================================================
 * rummikub/match.js — טורניר: כמה סבבים, עם ניקוד מצטבר
 * -----------------------------------------------------------------------------
 * ללא DOM. נבדק ב-test/test-rummikub.js.
 *
 * כך משחקים רמי קוב ליד שולחן: לא משחק אחד, אלא כמה סבבים, וכל סבב מוסיף
 * לטבלה. הניקוד של כל סבב מגיע מהמנוע (finalScores — לפי החוק הרשמי:
 * המפסידים יורדים בערך האבנים שבידם, והמנצח עולה בסכום שלהם), וכאן רק
 * מצטברים.
 *
 *   let m = RummikubMatch.create({ rounds: 3, players: 2 });
 *   m = RummikubMatch.record(m, game.finalScores(), game.winner);
 *   RummikubMatch.over(m)        האם נגמר
 *   RummikubMatch.firstOf(m)     מי פותח בסבב הבא — עובר בסבב
 *   RummikubMatch.leaders(m)     מי מוביל (יותר מאחד בתיקו)
 *
 * "טורניר" ולא "סדרה" — ברמי קוב סדרה היא 5-6-7 באותו צבע.
 *
 * הטורניר הוא נתונים פשוטים (JSON), כדי שאפשר יהיה לשמור אותה כמו שהיא.
 * הפונקציות לא משנות אותה אלא מחזירות עותק.
 * =========================================================================== */
(function (global) {
  'use strict';

  const ROUND_CHOICES = [1, 3, 5, 7];

  function create(o) {
    const players = Math.min(4, Math.max(2, Number(o && o.players) || 2));
    let rounds = Number(o && o.rounds) || 1;
    if (!ROUND_CHOICES.includes(rounds)) rounds = 1;
    return { v: 1, rounds, players, history: [], totals: new Array(players).fill(0) };
  }

  /**
   * מוסיף סבב שהסתיים. scores — הניקוד של הסבב לכל מושב.
   * id (ה-seed של הסבב) מונע ספירה כפולה: רענון בדיוק ברגע הסיום מגיע
   * לכאן שוב עם אותו סבב, והוא לא נרשם פעמיים
   */
  function record(match, scores, winner, id) {
    if (over(match)) return match;
    if (id != null && match.history.some((r) => r.id === id)) return match;
    if (!Array.isArray(scores) || scores.length !== match.players) throw new Error('scores');
    return Object.assign({}, match, {
      history: match.history.concat([{ scores: scores.slice(), winner, id: id == null ? null : id }]),
      totals: match.totals.map((t, i) => t + scores[i]),
    });
  }

  const played = (m) => m.history.length;
  /** האם הסבב הזה כבר נרשם */
  const has = (m, id) => m.history.some((r) => r.id === id);
  const over = (m) => m.history.length >= m.rounds;

  /** הסבב הנוכחי, מ-1. אחרי שהטורניר נגמר — הסבב האחרון */
  const roundNo = (m) => Math.min(m.history.length + 1, m.rounds);

  /** מי פותח בסבב הבא: מושב 0 בראשון, ואז הלאה בסבב */
  const firstOf = (m) => m.history.length % m.players;

  /** כל המושבים עם הסך הגבוה ביותר */
  function leaders(m) {
    const top = Math.max(...m.totals);
    return m.totals.map((t, i) => (t === top ? i : -1)).filter((i) => i >= 0);
  }

  /** מושבים מהמוביל לאחרון. בתיקו — מי שניצח יותר סבבים, ואז לפי מושב */
  function standings(m) {
    const wins = m.totals.map((_, i) => m.history.filter((r) => r.winner === i).length);
    return m.totals
      .map((total, seat) => ({ seat, total, wins: wins[seat] }))
      .sort((a, b) => b.total - a.total || b.wins - a.wins || a.seat - b.seat);
  }

  /** בודק שנתונים שנקראו מהאחסון באמת נראים כמו טורניר */
  function valid(m) {
    return !!m && m.v === 1 && ROUND_CHOICES.includes(m.rounds)
      && m.players >= 2 && m.players <= 4
      && Array.isArray(m.totals) && m.totals.length === m.players
      && Array.isArray(m.history) && m.history.length <= m.rounds
      && m.history.every((r) => Array.isArray(r.scores) && r.scores.length === m.players);
  }

  global.RummikubMatch = {
    ROUND_CHOICES, create, record, played, has, over, roundNo, firstOf, leaders, standings, valid,
  };
})(typeof window !== 'undefined' ? window : globalThis);
