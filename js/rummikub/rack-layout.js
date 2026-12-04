/* =============================================================================
 * rummikub/rack-layout.js — מגש חופשי: אבנים במשבצות, עם רווחים
 * -----------------------------------------------------------------------------
 * ללא DOM. נבדק ב-test/test-rummikub.js.
 *
 * מגש אמיתי הוא לוח של משבצות, לא רשימה: שמים אבן במקום שרוצים, משאירים
 * רווח בין צירוף לצירוף, ואבן שיצאה משאירה חור — שאר האבנים לא זזות.
 *
 * המגש מיוצג כמערך משבצות: אבן או null. הקוד שמעל (ההזזות, המנוע, הרמז)
 * ממשיך לעבוד על רשימה צפופה — compact(slots) — בסדר המשבצות. האינדקס
 * ברשימה הצפופה הוא מה שמקורות הבחירה מחזיקים, בדיוק כמו קודם.
 *
 *   sync(slots, tiles)      מתאים את המשבצות לרשימת אבנים חדשה: מי שנשאר —
 *                           נשאר במקומו; מי שיצא — משאיר חור; אבן חדשה —
 *                           למשבצת הפנויה הראשונה אחרי האבן האחרונה
 *   place(slots, tiles, at) מניח אבנים ברצף החל ממשבצת at. אבן שתופסת
 *                           משבצת נדחפת קדימה עד החור הקרוב — כמו להכניס
 *                           אבן בין אבנים במגש אמיתי
 *   lift(slots, idx)        מרים אבנים (לפי משבצת) ומשאיר חורים
 *   packed(groups, cols)    קבוצות ברצף, עם חור בין קבוצה לקבוצה. קבוצה
 *                           שלא נכנסת לסוף השורה עוברת לשורה הבאה — אבל
 *                           רק אם זה לא מוסיף שורות למגש
 *
 * אף פונקציה לא משנה את הקלט; כולן מחזירות מערך חדש.
 * =========================================================================== */
(function (global) {
  'use strict';

  const compact = (slots) => slots.filter((t) => t != null);

  /** אינדקס המשבצת של כל אבן ברשימה הצפופה */
  function positions(slots) {
    const out = [];
    slots.forEach((t, i) => { if (t != null) out.push(i); });
    return out;
  }

  /** משבצת אחרי האבן האחרונה */
  function end(slots) {
    for (let i = slots.length - 1; i >= 0; i--) if (slots[i] != null) return i + 1;
    return 0;
  }

  /** בלי חורים מיותרים בסוף */
  function trim(slots) {
    return slots.slice(0, end(slots));
  }

  function sync(slots, tiles) {
    // כמה פעמים כל אבן צריכה להופיע (שני ג'וקרים — אותו ערך)
    const want = new Map();
    for (const t of tiles) want.set(t, (want.get(t) || 0) + 1);

    const out = slots.map((t) => {
      if (t == null) return null;
      const n = want.get(t) || 0;
      if (!n) return null;
      want.set(t, n - 1);
      return t;
    });
    // מה שנשאר ב-want הוא חדש: לפי הסדר שבו הגיע, אחרי האבן האחרונה
    let at = end(out);
    for (const t of tiles) {
      const n = want.get(t) || 0;
      if (!n) continue;
      want.set(t, n - 1);
      while (out[at] != null) at++;
      out[at] = t;
      at++;
    }
    return trim(out);
  }

  function place(slots, tiles, at) {
    const out = slots.slice();
    let i = Math.max(0, at | 0);
    for (const t of tiles) {
      let carry = t;
      let j = i;
      // דוחפים קדימה עד החור הקרוב
      while (carry != null) {
        const was = out[j] == null ? null : out[j];
        out[j] = carry;
        carry = was;
        j++;
      }
      i++;
    }
    for (let k = 0; k < out.length; k++) if (out[k] === undefined) out[k] = null;
    return trim(out);
  }

  function lift(slots, idx) {
    const drop = new Set(idx);
    return trim(slots.map((t, i) => (drop.has(i) ? null : t)));
  }

  /** ברצף: עם חור בין קבוצות או בלי */
  function flow(groups, gaps) {
    const out = [];
    groups.forEach((g, gi) => {
      if (gi && gaps) out.push(null);
      out.push(...g);
    });
    return out;
  }

  function packed(groups, cols) {
    const gs = groups.filter((g) => g.length);
    const c = cols | 0;
    if (!c) return flow(gs, true);

    /*
     * שלוש דרגות, מהיפה לצפוף: (1) כל קבוצה בשלמותה בשורה אחת, (2) חור
     * בין קבוצות בלי לדאוג לשורות, (3) בלי חורים. לוקחים את הראשונה שלא
     * מגדילה את המגש מעבר לשורות שהאבנים צריכות ממילא. כך במסך צר המגש
     * לא תופס שורה שלישית רק בשביל רווחים
     */
    const n = gs.reduce((sum, g) => sum + g.length, 0);
    const rows = Math.max(2, Math.ceil(n / c));
    const fits = (slots) => Math.ceil(end(slots) / c) <= rows;

    const neat = [];
    let pos = 0;
    for (const g of gs) {
      const col = pos % c;
      if (pos > 0 && col !== 0) {
        if (col + 1 + g.length <= c) pos += 1; // חור, והקבוצה נכנסת בשורה
        else if (g.length <= c) pos = (Math.floor(pos / c) + 1) * c; // לשורה הבאה
        else pos += 1;
      }
      for (const t of g) neat[pos++] = t;
    }
    for (let k = 0; k < neat.length; k++) if (neat[k] === undefined) neat[k] = null;
    if (fits(neat)) return neat;

    const gapped = flow(gs, true);
    return fits(gapped) ? gapped : flow(gs, false);
  }

  /**
   * כמה משבצות לצייר: לפחות שתי שורות, מספיק לאבן האחרונה, ושורה נוספת
   * רק כשאין אף משבצת פנויה — לא בגלל שאבן ישבה במשבצת האחרונה
   */
  function cellCount(slots, cols) {
    const c = Math.max(1, cols | 0);
    let cells = Math.max(2 * c, Math.ceil(end(slots) / c) * c);
    if (compact(slots).length >= cells) cells += c;
    return cells;
  }

  const same = (a, b) => {
    const x = trim(a);
    const y = trim(b);
    return x.length === y.length && x.every((t, i) => t === y[i]);
  };

  global.RummikubRackLayout = { compact, positions, end, trim, sync, place, lift, packed, cellCount, same };
})(typeof window !== 'undefined' ? window : globalThis);
