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
 *     onPick(),                 האבן הורמה
 *     onDrop(src, dst),         שוחררה מעל יעד ({kind: 'new'|'rack'|'set', ...})
 *     onCancel(),               שוחררה מחוץ לכל יעד
 *   });
 *   drag.moved                  true בזמן גרירה ועד ה-click שאחריה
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

      const rackEl = under.closest('#rack');
      if (rackEl) return { kind: 'rack', insertAt: insertIndex(rackEl, x) };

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

    function onPointerDown(e) {
      if (!o.canStart()) return;
      if (e.button != null && e.button !== 0) return;
      const node = e.target.closest('.tile');
      if (!node) return;

      dragSrc = { node, loc: o.sourceOf(node) };
      dragStart = { x: e.clientX, y: e.clientY };
      dragMoved = false;
      dragPointerId = e.pointerId;
    }

    function onPointerMove(e) {
      if (!dragSrc) return;
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;

      if (!dragMoved) {
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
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
      const rect = dragSrc.node.getBoundingClientRect();
      dragGhost = dragSrc.node.cloneNode(true);
      dragGhost.classList.add('drag-ghost');
      dragGhost.classList.remove('is-selected', 'is-dragging');
      dragGhost.style.width = rect.width + 'px';
      dragGhost.style.height = rect.height + 'px';
      document.body.appendChild(dragGhost);
      dragSrc.node.classList.add('is-dragging');
      /* לוכדים את המצביע כך שהאירועים ממשיכים להגיע גם אם האצבע יוצאת
       * מהאבן — מונע "נפילת" גרירה באמצע תנועה מהירה */
      try { dragSrc.node.setPointerCapture(dragPointerId); } catch (err) {}
      lastDropKey = null;
      o.onPick();
      const p = dragPoint(e.clientX, e.clientY);
      moveGhost(p.x, p.y);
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
          (dst.insertAt != null ? dst.insertAt : '')
        : 'none';
      if (key === lastDropKey) return; // שום דבר לא השתנה — לא נוגעים ב-DOM
      lastDropKey = key;

      document.querySelectorAll('.is-target').forEach((n) => n.classList.remove('is-target'));
      const old = document.querySelector('.drop-caret');
      if (old) old.remove();

      if (!dst) return;

      if (dst.kind === 'new') {
        const slot = document.querySelector('.set-new');
        if (slot) slot.classList.add('is-target');
        return;
      }

      const host = dst.kind === 'rack'
        ? o.rack
        : o.table.querySelector('.set[data-set="' + dst.setIndex + '"]');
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

    function onPointerUp(e) {
      if (!dragSrc) return;
      const src = dragSrc.loc;
      const wasDrag = dragMoved;

      if (dragRaf != null) { cancelAnimationFrame(dragRaf); dragRaf = null; }
      lastPointer = null;
      lastDropKey = null;
      try { dragSrc.node.releasePointerCapture(dragPointerId); } catch (err) {}
      dragPointerId = null;

      if (dragGhost) { dragGhost.remove(); dragGhost = null; }
      dragSrc.node.classList.remove('is-dragging');
      document.querySelectorAll('.is-target').forEach((n) => n.classList.remove('is-target'));
      const caret = document.querySelector('.drop-caret');
      if (caret) caret.remove();
      dragSrc = null;

      if (!wasDrag) return; // הקשה רגילה — ה-click יטפל

      const p = dragPoint(e.clientX, e.clientY);
      const dst = dropTargetAt(p.x, p.y);
      if (dst) o.onDrop(src, dst);
      else o.onCancel();

      // מונע מה-click שאחרי השחרור להיחשב כבחירה
      setTimeout(() => { dragMoved = false; }, 0);
    }

    [o.table, o.rack].forEach((zone) => {
      zone.addEventListener('pointerdown', onPointerDown);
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
