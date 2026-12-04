/* =============================================================================
 * rummikub/drag.js — גרירת אבנים (Pointer Events)
 * -----------------------------------------------------------------------------
 * המודול יודע *לגרור*: רוח שעפה עם האצבע, קו הכנסה במקום שבו האבן תנחת,
 * הבחנה בין גרירה להקשה. הוא לא יודע מה *מותר* — זה נשאר ב-ui.js ומגיע
 * כפונקציות:
 *
 *   const drag = RummikubDrag.attach({
 *     table, rack,              האזורים שאפשר לגרור מהם ואליהם
 *     canStart(),               האם עכשיו מותר להרים אבן
 *     sourceOf(tileEl),         מאיפה האבן ({from, setIndex, tileIndex, tile})
 *     nodeOf(src),              ולהפך: האלמנט של אבן לפי מיקומה
 *     groupOf(src),             אם האבן חלק מבחירה של כמה: [{loc, node}, ...]
 *     onLongPress(src),         לחיצה ארוכה בלי תזוזה (במגע: הוספה לבחירה)
 *     onPick(group),            האבן (או הקבוצה) הורמה
 *     onDrop(srcs, dst),        שוחררה מעל יעד ({kind: 'new'|'rack'|'set', ...})
 *     onCancel(),               שוחררה מחוץ לכל יעד
 *   });
 *   drag.moved                  true בזמן גרירה ועד ה-click שאחריה
 *
 * **כמה אבנים יחד.** גרירה של אבן נבחרת, כשנבחרו כמה, לוקחת את כולן:
 * כל המקוריות דוהות, והרוח היא מניפה של כל האבנים עם מונה. קו ההכנסה
 * נספר בין האבנים שלא נגררות — בדיוק כמו ש-moves.js מצפה.
 *
 * נבדק ב-e2e/tests/play.spec.js.
 * =========================================================================== */
(function () {
  'use strict';

  function attach(o) {
    /**
     * מזהה לאן האבן תיפול לפי נקודה על המסך, כולל באיזה *מקום* בתוך הצירוף.
     * נקודת ההכנסה נקבעת לפי אמצע כל אבן, כמו בכל עורך שמסדרים בו פריטים.
     */
    function dropTargetAt(x, y) {
      const under = document.elementFromPoint(x, y);
      if (!under) return null;

      if (under.closest('.set-new')) return { kind: 'new' };

      /*
       * במגש היעד הוא *משבצת*: המגש חופשי, ואבן נוחתת בדיוק במשבצת שמתחת
       * לאצבע — ריקה, או תפוסה (ואז מה שבה נדחף קדימה)
       */
      const rackEl = under.closest('#rack');
      if (rackEl) {
        const cell = under.closest('[data-slot]') || nearestSlot(rackEl, x, y);
        return { kind: 'rack', slot: cell ? Number(cell.dataset.slot) : null };
      }

      const setEl = under.closest('.set');
      if (setEl) {
        return {
          kind: 'set',
          setIndex: Number(setEl.dataset.set),
          insertAt: insertIndex(setEl, x),
        };
      }
      // נפילה על השולחן עצמו ולא על צירוף => צירוף חדש
      if (under.closest('#table')) return { kind: 'new' };
      return null;
    }

    /** המשבצת הקרובה לנקודה — כשהאצבע נופלת ברווח שבין משבצות */
    function nearestSlot(rackEl, x, y) {
      let best = null;
      let bestD = Infinity;
      for (const n of rackEl.querySelectorAll('[data-slot]')) {
        const r = n.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
        if (d < bestD) { bestD = d; best = n; }
      }
      return best;
    }

    /** כמה אבנים נמצאות "לפני" הנקודה. ב-RTL הכיוון הפוך. */
    function insertIndex(container, x) {
      const rects = [...container.querySelectorAll('.tile')]
        .filter((n) => !n.classList.contains('is-dragging'))
        .map((n) => n.getBoundingClientRect());
      return window.UIMath.insertIndex(rects, x, true);
    }


    /*
     * גרירה ממומשת ב-Pointer Events ולא ב-HTML5 drag&drop, שאינו נתמך במגע.
     * האבן המקורית נשארת דהויה במקומה ועותק "עף" עם האצבע, כך שרואים גם
     * מאיפה וגם לאן. סף של 6px מפריד בין גרירה להקשה.
     */
    let dragSrc = null;
    let dragGhost = null;
    let dragMoved = false;
    let dragStart = null;
    let dragPointerId = null;
    const DRAG_THRESHOLD = 6;
    /*
     * כמה פיקסלים האבן הנגררת "מרחפת" מעל האצבע. בלי זה האצבע מכסה בדיוק
     * את האבן ואת קו ההכנסה, ושיבוץ מדויק הופך לניחוש. ההרמה חלה גם על
     * נקודת הבדיקה של היעד, כך שהקו נבנה במקום שבו האבן *נראית*, לא מתחת
     * לאצבע.
     */
    const DRAG_LIFT = 46;

    /*
     * הגרירה מתעדכנת פעם אחת לכל פריים (requestAnimationFrame) ולא בכל
     * אירוע pointermove. בלי זה נעשית עבודה כפולה כשהדפדפן שולח כמה אירועים
     * בין ציור לציור — וזו אחת הסיבות לקרטוע. lastPointer מחזיק את המיקום
     * האחרון, ו-flushDrag מצייר אותו.
     */
    let dragRaf = null;
    let lastPointer = null;
    /* מפתח היעד האחרון — קו ההכנסה נבנה מחדש רק כשהיעד באמת השתנה, ולא
     * בכל פריים. הכנסת האלמנט לרשת מזיזה את כל האבנים, ולעשות זאת שישים
     * פעם בשנייה זה מה שגרם לאבנים "לרקוד". */
    let lastDropKey = null;

    /*
     * לחיצה ארוכה. במסך מגע אין Ctrl, ולכן החזקה של חצי שנייה בלי לזוז
     * היא הדרך להוסיף אבן לבחירה. אחרי שהיא נורתה ה-click שבא בסוף
     * הלחיצה נבלע, ואם האצבע ממשיכה לזוז — נגררת כל הקבוצה, כולל האבן
     * שהתווספה עכשיו
     */
    const LONG_PRESS_MS = 450;
    let pressTimer = null;
    let pressFired = false;
    let dragGroup = null;
    /*
     * ה-click שהדפדפן שולח אחרי שחרור של גרירה או של לחיצה ארוכה איננו
     * הקשה. פעם זה היה setTimeout(0), אבל בטלפון איטי ה-click הגיע אחרי
     * שהמשימה כבר רצה — ולחיצה ארוכה ביטלה את עצמה.
     *
     * אבל גם חלון זמן לבדו לא מספיק: אחרי גרירה המצביע לכוד באבן שהציור
     * כבר החליף, ואז הדפדפן לרוב *לא שולח* click בכלל — והבליעה חיכתה
     * ובלעה את ההקשה האמיתית הבאה. לכן נבלע רק click שמגיע תוך זמן קצר
     * *ובאותה נקודה* שבה האצבע עזבה; כל click אחר מנטרל את הבליעה
     */
    const SWALLOW_MS = 400;
    const SWALLOW_PX = 12;
    let swallow = null;
    const swallowClick = (x, y) => { swallow = { until: performance.now() + SWALLOW_MS, x, y }; };
    document.addEventListener('click', (e) => {
      if (!swallow) return;
      const w = swallow;
      swallow = null;
      const live = performance.now() < w.until
        && Math.abs(e.clientX - w.x) <= SWALLOW_PX && Math.abs(e.clientY - w.y) <= SWALLOW_PX;
      if (live && e.target.closest && (o.table.contains(e.target) || o.rack.contains(e.target))) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
    const cancelPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };

    function onPointerDown(e) {
      if (!o.canStart()) return;
      if (e.button != null && e.button !== 0) return;
      const node = e.target.closest('.tile');
      if (!node) return;

      dragSrc = { node, loc: o.sourceOf(node) };
      dragStart = { x: e.clientX, y: e.clientY };
      dragMoved = false;
      pressFired = false;
      dragPointerId = e.pointerId;

      cancelPress();
      if (o.onLongPress) {
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (!dragSrc || dragMoved) return;
          pressFired = true;
          o.onLongPress(dragSrc.loc);
        }, LONG_PRESS_MS);
      }
    }

    function onPointerMove(e) {
      if (!dragSrc) return;
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;

      if (!dragMoved) {
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
        cancelPress();
        dragMoved = true;
        beginGhost(e);
      }
      e.preventDefault();
      lastPointer = { x: e.clientX, y: e.clientY };
      if (dragRaf == null) dragRaf = requestAnimationFrame(flushDrag);
    }

    /** מצייר את המצב האחרון פעם אחת בפריים. */
    /*
     * נקודת ההרמה חלה רק מעל השולחן. מעל המגש אין הרמה — אחרת סידור־מחדש
     * בתוך המגש היה מכוון לנקודה שמעליו (על השולחן) והאבן לא הייתה חוזרת
     * למגש. כך ההרמה עוזרת לשיבוץ מדויק בשולחן בלי לשבור את המגש.
     */
    function dragPoint(x, y) {
      const under = document.elementFromPoint(x, y);
      const overRack = under && under.closest('#rack');
      return { x, y: overRack ? y : y - DRAG_LIFT };
    }

    function flushDrag() {
      dragRaf = null;
      if (!dragGhost || !lastPointer) return;
      const p = dragPoint(lastPointer.x, lastPointer.y);
      moveGhost(p.x, p.y);
      highlightDrop(p.x, p.y);
    }

    function beginGhost(e) {
      /* לחיצה ארוכה מציירת מחדש, והאלמנט שהורם כבר לא בעץ — מאתרים מחדש */
      if (!dragSrc.node.isConnected && o.nodeOf) {
        const fresh = o.nodeOf(dragSrc.loc);
        if (fresh) dragSrc.node = fresh;
      }
      const rect = dragSrc.node.getBoundingClientRect();
      dragGroup = o.groupOf ? o.groupOf(dragSrc.loc) : null;

      if (dragGroup) {
        dragGhost = makeGroupGhost(dragGroup, rect);
        dragGroup.forEach((g) => g.node.classList.add('is-dragging'));
      } else {
        dragGhost = dragSrc.node.cloneNode(true);
        dragGhost.classList.add('drag-ghost');
        dragGhost.classList.remove('is-selected', 'is-dragging');
        dragGhost.style.width = rect.width + 'px';
        dragGhost.style.height = rect.height + 'px';
      }
      document.body.appendChild(dragGhost);
      dragSrc.node.classList.add('is-dragging');
      /* לוכדים את המצביע כך שהאירועים ממשיכים להגיע גם אם האצבע יוצאת
       * מהאבן — מונע "נפילת" גרירה באמצע תנועה מהירה */
      try { dragSrc.node.setPointerCapture(dragPointerId); } catch (err) {}
      lastDropKey = null;
      o.onPick(dragGroup);
      const p = dragPoint(e.clientX, e.clientY);
      moveGhost(p.x, p.y);
    }

    /**
     * רוח של כמה אבנים: שורה צפופה, באותו סדר שבו הן ינחתו, ומונה בפינה.
     * עד 5 אבנים החפיפה קטנה מספיק כדי שכל מספר ייקרא; מעבר לזה היא
     * גדלה כדי שהרוח לא תכסה חצי מסך
     */
    function makeGroupGhost(group, rect) {
      const wrap = document.createElement('div');
      wrap.className = 'drag-ghost drag-group';
      const overlap = group.length <= 5 ? 0.12 : 0.5;
      const ordered = group.slice().sort((a, b) => {
        const x = a.loc, y = b.loc;
        if (x.from !== y.from) return x.from === 'table' ? -1 : 1;
        return x.setIndex - y.setIndex || x.tileIndex - y.tileIndex;
      });
      ordered.forEach((g, i) => {
        const c = g.node.cloneNode(true);
        c.classList.remove('is-selected', 'is-dragging', 'is-cursor');
        c.style.width = rect.width + 'px';
        c.style.height = rect.height + 'px';
        if (i) c.style.marginInlineStart = (-rect.width * overlap) + 'px';
        wrap.appendChild(c);
      });
      const badge = document.createElement('span');
      badge.className = 'drag-count';
      badge.textContent = String(group.length);
      wrap.appendChild(badge);
      return wrap;
    }

    function moveGhost(x, y) {
      if (!dragGhost) return;
      /* transform בלבד — ללא left/top — כדי שלא יופעל layout בכל תזוזה.
       * הסקאלה והסיבוב עדינים כדי שהתחושה תהיה חלקה ולא "קופצת". */
      dragGhost.style.transform =
        'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(1.12) rotate(-2deg)';
    }

    /** מסמן את היעד ומצייר קו הכנסה — רק כשהיעד השתנה מהפריים הקודם. */
    function highlightDrop(x, y) {
      const dst = dropTargetAt(x, y);
      const key = dst
        ? dst.kind + ':' + (dst.setIndex != null ? dst.setIndex : '') + ':' +
          (dst.insertAt != null ? dst.insertAt : '') + ':' + (dst.slot != null ? dst.slot : '')
        : 'none';
      if (key === lastDropKey) return; // שום דבר לא השתנה — לא נוגעים ב-DOM
      lastDropKey = key;

      clearMarks();
      if (!dst) return;

      if (dst.kind === 'rack') {
        o.rack.classList.add('is-target');
        const cell = dst.slot != null && o.rack.querySelector('[data-slot="' + dst.slot + '"]');
        if (cell && !cell.classList.contains('is-dragging')) cell.classList.add('is-slot-target');
        return;
      }

      if (dst.kind === 'new') {
        const slot = document.querySelector('.set-new');
        if (slot) slot.classList.add('is-target');
        return;
      }

      const host = o.table.querySelector('.set[data-set="' + dst.setIndex + '"]');
      if (!host) return;
      host.classList.add('is-target');

      const mark = document.createElement('div');
      mark.className = 'drop-caret';
      const tiles = [...host.querySelectorAll('.tile')].filter(
        (n) => !n.classList.contains('is-dragging')
      );
      const before = tiles[dst.insertAt];
      if (before) host.insertBefore(mark, before);
      else host.appendChild(mark);
    }

    /** מוחק סימוני יעד: מסגרת, קו הכנסה, משבצת */
    function clearMarks() {
      document.querySelectorAll('.is-target').forEach((n) => n.classList.remove('is-target'));
      document.querySelectorAll('.is-slot-target').forEach((n) => n.classList.remove('is-slot-target'));
      const caret = document.querySelector('.drop-caret');
      if (caret) caret.remove();
    }

    function onPointerUp(e) {
      if (!dragSrc) return;
      cancelPress();
      const src = dragSrc.loc;
      const group = dragGroup;
      dragGroup = null;
      const wasDrag = dragMoved;

      if (dragRaf != null) { cancelAnimationFrame(dragRaf); dragRaf = null; }
      lastPointer = null;
      lastDropKey = null;
      try { dragSrc.node.releasePointerCapture(dragPointerId); } catch (err) {}
      dragPointerId = null;

      if (dragGhost) { dragGhost.remove(); dragGhost = null; }
      dragSrc.node.classList.remove('is-dragging');
      if (group) group.forEach((g) => g.node.classList.remove('is-dragging'));
      clearMarks();
      dragSrc = null;

      if (!wasDrag) {
        /* אחרי לחיצה ארוכה ה-click של סוף הלחיצה איננו הקשה */
        if (pressFired) swallowClick(e.clientX, e.clientY);
        return; // הקשה רגילה — ה-click יטפל
      }

      const p = dragPoint(e.clientX, e.clientY);
      const dst = dropTargetAt(p.x, p.y);
      if (dst) o.onDrop(group ? group.map((g) => g.loc) : [src], dst);
      else o.onCancel();

      // מונע מה-click שאחרי השחרור להיחשב כבחירה
      dragMoved = false;
      swallowClick(e.clientX, e.clientY);
    }

    [o.table, o.rack].forEach((zone) => {
      zone.addEventListener('pointerdown', onPointerDown);
      /* לחיצה ארוכה במגע פותחת תפריט הקשר — כאן היא בחירה */
      zone.addEventListener('contextmenu', (e) => {
        if (e.target.closest('.tile')) e.preventDefault();
      });
    });
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);

    return {
      /** ה-click שמגיע אחרי שחרור של גרירה איננו הקשה */
      get moved() { return dragMoved; },
    };
  }

  window.RummikubDrag = { attach };
})();
