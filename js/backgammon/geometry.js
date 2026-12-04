/* =============================================================================
 * backgammon/geometry.js — היכן כל דבר יושב על הלוח
 * -----------------------------------------------------------------------------
 * חשבון טהור, בלי DOM: יחידה אחת u = רוחב נקודה, ומימין לשמאל (בלי שיקוף):
 *   מסגרת .3 | 6 נקודות | בר 1 | 6 נקודות | מסגרת .3 | מגש 1 | מסגרת .3
 * = 14.9 יחידות רוחב. גובה: מסגרת .62 + שדה 11.7 + מסגרת .62.
 *
 * ui.js מודד את המקום הפנוי ומצייר; כאן רק המספרים — ולכן הם נבדקים ב-Node
 * (test/test-backgammon-geometry.js): נקודות לא חופפות, הבר באמצע, המגש
 * בצד הנכון, והמרת אינדקס ↔ אזור מגע הפיכה לשני הצדדים.
 * =========================================================================== */
(function (global) {
  'use strict';

  const WU = 14.9;
  const HU = 12.94;
  const MIN_U = 17;
  const MAX_U = 50;

  /**
   * גודל היחידה למקום הפנוי. לרוחב (טלפון שוכב) הלוח מקבל את כל הגובה;
   * לאורך יש מתחתיו עוד שורות, ולכן גובה פנוי קטן מדי לא מכווץ אותו
   * מתחת ל-250px — עדיף לגלול מעט מלוח שאי אפשר לגעת בו.
   * מעוגל לרבע פיקסל כדי שהקווים לא יימרחו.
   */
  function unit(landscape, availW, availH) {
    const u = landscape
      ? Math.min(availW / WU, availH / HU, MAX_U)
      : Math.min(availW / WU, Math.max(availH, 250) / HU, MAX_U);
    return Math.max(MIN_U, Math.floor(u * 4) / 4);
  }

  /** כל המידות של הלוח ליחידה נתונה. בלוח הפוך המגש עובר לשמאל */
  function layout(u, mirror) {
    const H = Math.round(u * HU);
    return {
      u,
      W: Math.round(u * WU),
      H,
      x0: (mirror ? 1.6 : 0.3) * u,
      trayX: (mirror ? 0.3 : 13.6) * u,
      ft: 0.62 * u,
      fb: H - 0.62 * u,
      mid: H / 2,
      c: 0.96 * u,
      ptH: 4.85 * u,
    };
  }

  /** עמודה (0..11 משמאל לימין) ושורה של נקודה, לפי האינדקס של צד 0 */
  function ptCol(i, mirror) {
    const top = i >= 12;
    if (!mirror) return { k: top ? i - 12 : 11 - i, top };
    return { k: top ? 23 - i : i, top };
  }

  /** x של עמודה; אחרי שש עמודות מדלגים על הבר */
  const colX = (G, k) => G.x0 + k * G.u + (k >= 6 ? G.u : 0);
  const barX = (G) => G.x0 + 6 * G.u;

  const engine = () => global.Backgammon;

  /** המקום בלוח (מפתח) של אינדקס מנקודת המבט של side */
  function locOf(side, idx) {
    if (idx === engine().BAR) return 'b' + side;
    if (idx === engine().OFF) return 'f' + side;
    return 'p' + (side === 0 ? idx : 23 - idx);
  }

  /** ההפך: מפתח של אזור מגע → אינדקס מנקודת המבט של side */
  function idxOf(side, zone) {
    if (zone === 'bar') return engine().BAR;
    if (zone === 'off') return engine().OFF;
    const i = parseInt(zone.slice(1), 10);
    return side === 0 ? i : 23 - i;
  }

  global.BackgammonGeometry = { WU, HU, MIN_U, MAX_U, unit, layout, ptCol, colX, barX, locOf, idxOf };
})(typeof window !== 'undefined' ? window : globalThis);
