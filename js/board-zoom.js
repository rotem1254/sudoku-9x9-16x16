/* =============================================================================
 * board-zoom.js — זום והזזה ללוח בלבד (סודוקו 16×16)
 * -----------------------------------------------------------------------------
 * צביטה ושתי אצבעות במגע, גרירה כשמקורבים, Ctrl+גלגלת במחשב, כפתורי +/−,
 * ולחיצה כפולה לאיפוס. נפרד מ-js/ui.js כי הוא לא יודע כלום על סודוקו: הוא
 * מקבל חלון, שכבה וסרגל כפתורים, ומחזיר ממשק קטן:
 *
 *   const zoom = BoardZoom.attach(viewport, stage, controls);
 *   zoom.setEnabled(bool)   מפעיל/מכבה ומאפס (רק 16×16 מוגדל)
 *   zoom.suppressClick      true כשה-click הנוכחי הוא סוף של גרירה/צביטה
 *   zoom.tap()              לקרוא בכל click על הלוח — לחיצה כפולה מאפסת
 *
 * נבדק ב-e2e/tests/play.spec.js.
 * =========================================================================== */
(function () {
  'use strict';

  function attach(viewport, stage, controls) {
    const el = { boardViewport: viewport, boardStage: stage, zoomControls: controls };


    /**
     * בקר zoom/pan מבוסס Pointer Events.
     * מיושם ידנית (ולא דרך זום של הדפדפן) כדי שהזום יחול רק על הלוח
     * ולא ישבור את פריסת שאר הדף.
     */
    const zoom = {
      scale: 1,
      tx: 0,
      ty: 0,
      min: 1,
      max: 4,
      enabled: false,
      pointers: new Map(),
      startDist: 0,
      startScale: 1,
      startMid: { x: 0, y: 0 },
      startTx: 0,
      startTy: 0,
      moved: false,
      suppressClick: false,
      lastTap: 0,
    };

    function zoomApply(animate) {
      el.boardStage.classList.toggle('is-animating', !!animate);
      el.boardStage.style.transform = `translate(${zoom.tx}px, ${zoom.ty}px) scale(${zoom.scale})`;
      if (animate) {
        setTimeout(() => el.boardStage.classList.remove('is-animating'), 240);
      }
    }

    /** מגביל את ההזזה כך שהלוח לעולם לא "יברח" מחוץ לחלון התצוגה. */
    function zoomClamp() {
      const rect = el.boardViewport.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const maxX = 0;
      const minX = w - w * zoom.scale;
      const maxY = 0;
      const minY = h - h * zoom.scale;
      zoom.tx = Math.min(maxX, Math.max(minX, zoom.tx));
      zoom.ty = Math.min(maxY, Math.max(minY, zoom.ty));
    }

    function zoomReset(animate) {
      zoom.scale = 1;
      zoom.tx = 0;
      zoom.ty = 0;
      zoomApply(animate);
    }

    /** מקרב/מרחיק סביב נקודה מסוימת (ברירת מחדל: מרכז חלון התצוגה). */
    function zoomTo(newScale, cx, cy, animate) {
      const rect = el.boardViewport.getBoundingClientRect();
      const px = cx == null ? rect.width / 2 : cx - rect.left;
      const py = cy == null ? rect.height / 2 : cy - rect.top;
      const clamped = Math.min(zoom.max, Math.max(zoom.min, newScale));
      const ratio = clamped / zoom.scale;
      // שומרים על הנקודה (px,py) במקומה על המסך
      zoom.tx = px - (px - zoom.tx) * ratio;
      zoom.ty = py - (py - zoom.ty) * ratio;
      zoom.scale = clamped;
      zoomClamp();
      zoomApply(animate);
    }

    function setZoomEnabled(enabled) {
      zoom.enabled = enabled;
      // מנקים מצב מגע שנותר ממשחק קודם, אחרת דגל suppressClick עלול
      // "להיתקע" ולחסום בחירת תאים אחרי מעבר בין גדלי לוח
      zoom.pointers.clear();
      zoom.suppressClick = false;
      zoom.moved = false;
      zoom.startDist = 0;
      el.boardViewport.classList.toggle('is-zoomable', enabled);
      el.zoomControls.hidden = !enabled;
      zoomReset(false);
    }

    function midpoint(points) {
      let x = 0;
      let y = 0;
      points.forEach((p) => {
        x += p.x;
        y += p.y;
      });
      return { x: x / points.size, y: y / points.size };
    }

    function distance(points) {
      const arr = Array.from(points.values());
      const dx = arr[0].x - arr[1].x;
      const dy = arr[0].y - arr[1].y;
      return Math.hypot(dx, dy);
    }

    el.boardViewport.addEventListener('pointerdown', (e) => {
      if (!zoom.enabled) return;
      zoom.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      zoom.moved = false;

      if (zoom.pointers.size === 2) {
        zoom.startDist = distance(zoom.pointers);
        zoom.startScale = zoom.scale;
        zoom.startMid = midpoint(zoom.pointers);
        zoom.startTx = zoom.tx;
        zoom.startTy = zoom.ty;
        zoom.suppressClick = true; // pinch לעולם אינו לחיצה על תא
      } else if (zoom.pointers.size === 1) {
        zoom.startTx = zoom.tx;
        zoom.startTy = zoom.ty;
        zoom.startMid = { x: e.clientX, y: e.clientY };
      }
    });

    el.boardViewport.addEventListener('pointermove', (e) => {
      if (!zoom.enabled || !zoom.pointers.has(e.pointerId)) return;
      zoom.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (zoom.pointers.size === 2) {
        // --- Pinch ---
        const dist = distance(zoom.pointers);
        if (zoom.startDist > 0) {
          const rect = el.boardViewport.getBoundingClientRect();
          const target = Math.min(
            zoom.max,
            Math.max(zoom.min, (zoom.startScale * dist) / zoom.startDist)
          );
          const mid = midpoint(zoom.pointers);
          const px = zoom.startMid.x - rect.left;
          const py = zoom.startMid.y - rect.top;
          const ratio = target / zoom.startScale;
          // זום סביב נקודת האמצע ההתחלתית + הזזה לפי תזוזת האמצע (pan תוך כדי pinch)
          zoom.tx = px - (px - zoom.startTx) * ratio + (mid.x - zoom.startMid.x);
          zoom.ty = py - (py - zoom.startTy) * ratio + (mid.y - zoom.startMid.y);
          zoom.scale = target;
          zoomClamp();
          zoomApply(false);
        }
        zoom.moved = true;
        e.preventDefault();
      } else if (zoom.pointers.size === 1 && zoom.scale > 1.01) {
        // --- Pan (רק כשמקורבים; אחרת מפריע ללחיצה על תא) ---
        const dx = e.clientX - zoom.startMid.x;
        const dy = e.clientY - zoom.startMid.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          zoom.moved = true;
          zoom.suppressClick = true;
        }
        zoom.tx = zoom.startTx + dx;
        zoom.ty = zoom.startTy + dy;
        zoomClamp();
        zoomApply(false);
        e.preventDefault();
      }
    });

    function endPointer(e) {
      if (!zoom.enabled) return;
      zoom.pointers.delete(e.pointerId);
      if (zoom.pointers.size < 2) zoom.startDist = 0;
      if (zoom.pointers.size === 0) {
        // מאפשרים ל-click לרוץ לפני איפוס הדגל
        setTimeout(() => {
          zoom.suppressClick = false;
        }, 0);
      }
    }
    el.boardViewport.addEventListener('pointerup', endPointer);
    el.boardViewport.addEventListener('pointercancel', endPointer);

    // גלגלת + Ctrl לזום בדסקטופ
    el.boardViewport.addEventListener(
      'wheel',
      (e) => {
        if (!zoom.enabled || !e.ctrlKey) return;
        e.preventDefault();
        zoomTo(zoom.scale * (e.deltaY < 0 ? 1.12 : 0.89), e.clientX, e.clientY, false);
      },
      { passive: false }
    );

    el.zoomControls.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zoom]');
      if (!btn) return;
      // איפוס נעשה בלחיצה כפולה על הלוח, או פשוט בהתרחקות עד 100%
      // (הזום חסום ממילא ב-min=1)
      const mode = btn.dataset.zoom;
      if (mode === 'in') zoomTo(zoom.scale * 1.5, null, null, true);
      else if (mode === 'out') zoomTo(zoom.scale / 1.5, null, null, true);
    });

    return {
      get enabled() { return zoom.enabled; },
      get suppressClick() { return zoom.suppressClick; },
      setEnabled: setZoomEnabled,
      reset: zoomReset,
      tap() {
        const now = Date.now();
        if (zoom.enabled && now - zoom.lastTap < 300) zoomReset(true);
        zoom.lastTap = now;
      },
    };
  }

  window.BoardZoom = { attach };
})();
