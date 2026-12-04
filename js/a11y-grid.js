/* =============================================================================
 * a11y-grid.js — לוח משחק שאפשר לנווט בו במקלדת ובקורא מסך
 * -----------------------------------------------------------------------------
 * הבעיה: הלוחות הוצהרו role="grid", אבל בלי שורות — ולכן קורא מסך לא יכול
 * לנווט בהם כטבלה (בדיקת axe: "aria-required-children" ו-"required-parent",
 * הדרגה החמורה ביותר). ועוד שתי בעיות שבדיקה אוטומטית לא תופסת:
 *
 *   - בסודוקו התאים אינם מקבלים פוקוס. החצים הזיזו בחירה *ויזואלית* בלבד,
 *     וקורא מסך לא ידע איזה תא נבחר
 *   - בשחמט כל 64 המשבצות היו כפתורים ברצף ה-Tab: 64 לחיצות כדי לעבור את
 *     הלוח, ואין דרך לזוז בחצים
 *
 * הפתרון הוא דפוס ה-grid הסטנדרטי (WAI-ARIA APG):
 *   - שורות role="row" אמיתיות ב-DOM, עם display: contents — כך הן לא
 *     תופסות משבצת ברשת ה-CSS של הלוח, והתאים נשארים פריטי הרשת. (ניסיון
 *     קודם עם aria-owns נכשל: התמיכה בו בקוראי מסך חלקית, ו-axe פוסל אותו)
 *   - "פוקוס נודד": רק תא אחד בלוח נמצא ברצף ה-Tab (tabindex=0), והחצים
 *     מעבירים אותו. Tab אחד נכנס ללוח, Tab נוסף יוצא ממנו
 *
 * ללא תלות במשחק מסוים — מקבל רשימת תאים לפי סדר שורות.
 * =========================================================================== */
(function (global) {
  'use strict';

  /**
   * עוטף את התאים בשורות (role="row"). התאים מועברים לתוך השורות; שורות
   * קודמות מוסרות. כל מה שאינו תא (קישוט, שכבות) נשאר במקומו.
   * @param {HTMLElement} grid  האלמנט עם role="grid"
   * @param {HTMLElement[]} cells התאים, לפי סדר שורות (שורה 0 משמאל לימין, וכו')
   * @param {number} cols מספר העמודות
   */
  function rows(grid, cells, cols) {
    grid.querySelectorAll(':scope > .a11y-row').forEach((r) => r.remove());
    const frag = document.createDocumentFragment();
    for (let r = 0; r * cols < cells.length; r++) {
      const row = document.createElement('div');
      row.className = 'a11y-row';
      row.setAttribute('role', 'row');
      for (let c = 0; c < cols; c++) {
        const cell = cells[r * cols + c];
        if (cell) row.appendChild(cell);
      }
      frag.appendChild(row);
    }
    grid.appendChild(frag);
  }

  /** קובע איזה תא הוא היחיד ברצף ה-Tab. */
  function rove(cells, active) {
    for (let i = 0; i < cells.length; i++) {
      if (cells[i]) cells[i].tabIndex = i === active ? 0 : -1;
    }
  }

  /**
   * היעד של מקש ניווט, או -1 אם המקש אינו ניווט.
   * הלוחות מצוירים dir="ltr", ולכן חץ ימינה הוא תמיד עמודה +1.
   * Home/End — תחילת/סוף השורה; עם Ctrl — תחילת/סוף הלוח.
   */
  function target(key, index, cols, count, ctrl) {
    const r = Math.floor(index / cols);
    const c = index % cols;
    const last = count - 1;
    switch (key) {
      case 'ArrowRight': return c < cols - 1 ? index + 1 : index;
      case 'ArrowLeft': return c > 0 ? index - 1 : index;
      case 'ArrowDown': return index + cols <= last ? index + cols : index;
      case 'ArrowUp': return index - cols >= 0 ? index - cols : index;
      case 'Home': return ctrl ? 0 : r * cols;
      case 'End': return ctrl ? last : Math.min(last, r * cols + cols - 1);
      default: return -1;
    }
  }

  /** מעביר את הפוקוס לתא בלי לגלול את הדף (הלוח כבר במסך). */
  function focus(cell) {
    if (!cell) return;
    try { cell.focus({ preventScroll: true }); } catch (e) { cell.focus(); }
  }

  global.A11yGrid = { rows, rove, target, focus };
  if (typeof module !== 'undefined') module.exports = global.A11yGrid;
})(typeof window !== 'undefined' ? window : globalThis);
