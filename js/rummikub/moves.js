/* =============================================================================
 * rummikub/moves.js — העברת אבן אחת או כמה אבנים יחד, בלי DOM
 * -----------------------------------------------------------------------------
 *   const r = RummikubMoves.apply(work, sources, dst);
 *
 *   work     {table, rack, fresh}  מצב העבודה של התור (לא משתנה)
 *   sources  [{from:'rack'|'table', setIndex, tileIndex, tile}, ...]
 *   dst      {kind:'rack'|'new'|'set', setIndex?, insertAt?}
 *
 * מחזיר {ok:true, table, rack, fresh, moved} או {ok:false, reason}.
 *
 * **insertAt נספר בין האבנים שנשארות** במקום היעד, כלומר אחרי שהאבנים
 * הנגררות כבר יצאו ממנו. זה בדיוק מה שהגרירה רואה: קו ההכנסה מצויר בין
 * האבנים שלא נגררות. פעם insertAt נספר פעם כך ופעם כך, והזזה ימינה
 * בתוך אותו צירוף נחתה מקום אחד מוקדם מדי.
 *
 * כל האבנים שזזות נוחתות ברצף, בסדר שבו הן מופיעות על המסך: קודם השולחן
 * (לפי צירוף ומקום), אחר כך המגש.
 *
 * נבדק ב-test/test-rummikub.js.
 * =========================================================================== */
(function (global) {
  'use strict';

  const key = (s) => (s.from === 'rack' ? 'r:' + s.tileIndex : 't:' + s.setIndex + ':' + s.tileIndex);

  /** מסיר מופע אחד של כל אבן מהרשימה (מגש "טרי" הוא multiset — שני ג'וקרים שווים) */
  function removeOnce(list, tiles) {
    const out = list.slice();
    for (const t of tiles) {
      const i = out.indexOf(t);
      if (i >= 0) out.splice(i, 1);
    }
    return out;
  }

  function sameTable(a, b) {
    return a.length === b.length && a.every((s, i) => s.length === b[i].length && s.every((t, j) => t === b[i][j]));
  }

  function apply(work, sources, dst) {
    if (!sources || !sources.length || !dst) return { ok: false, reason: 'none' };

    // כפילויות (אותה אבן נבחרה פעמיים) — נשארת פעם אחת
    const seen = new Set();
    const srcs = sources.filter((s) => {
      const k = key(s);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    srcs.sort((a, b) => {
      if (a.from !== b.from) return a.from === 'table' ? -1 : 1;
      return a.setIndex - b.setIndex || a.tileIndex - b.tileIndex;
    });

    /* החזרה למגש מותרת רק לאבנים שהונחו בתור הזה */
    if (dst.kind === 'rack') {
      let fresh = work.fresh.slice();
      for (const s of srcs) {
        if (s.from !== 'table') continue;
        const i = fresh.indexOf(s.tile);
        if (i < 0) return { ok: false, reason: 'not-fresh' };
        fresh.splice(i, 1);
      }
    }

    const moving = new Set(srcs.map(key));
    const moved = srcs.map((s) => s.tile);

    const rack = work.rack.filter((_, i) => !moving.has('r:' + i));
    const table = [];
    const newIndex = []; // אינדקס צירוף ישן → חדש, או -1 אם התרוקן
    work.table.forEach((set, si) => {
      const kept = set.filter((_, ti) => !moving.has('t:' + si + ':' + ti));
      if (!kept.length && set.length) { newIndex.push(-1); return; }
      newIndex.push(table.length);
      table.push(kept);
    });

    const fromRack = srcs.filter((s) => s.from === 'rack').map((s) => s.tile);
    const fromTable = srcs.filter((s) => s.from === 'table').map((s) => s.tile);
    let fresh = work.fresh.slice();
    const clamp = (at, len) => Math.min(Math.max(at == null ? len : at, 0), len);

    if (dst.kind === 'rack') {
      rack.splice(clamp(dst.insertAt, rack.length), 0, ...moved);
      fresh = removeOnce(fresh, fromTable);
    } else {
      const ni = dst.kind === 'set' ? newIndex[dst.setIndex] : undefined;
      if (ni == null || ni < 0) {
        // צירוף חדש — או יעד שהתרוקן כי כל האבנים שלו זזות
        table.push(moved.slice());
      } else {
        table[ni].splice(clamp(dst.insertAt, table[ni].length), 0, ...moved);
      }
      fresh = fresh.concat(fromRack);
    }

    const same = rack.length === work.rack.length && rack.every((t, i) => t === work.rack[i])
      && sameTable(table, work.table);
    if (same) return { ok: false, reason: 'noop' };

    return { ok: true, table, rack, fresh, moved };
  }

  global.RummikubMoves = { apply };
})(typeof window !== 'undefined' ? window : globalThis);
