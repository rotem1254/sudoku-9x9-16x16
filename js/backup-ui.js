/* =============================================================================
 * backup-ui.js — חלון הגיבוי והתזכורת במרכז המשחקים
 * -----------------------------------------------------------------------------
 * כל הלוגיקה (מה נכלל, אימות, שחזור הכול-או-כלום) נמצאת ב-backup.js ונבדקת
 * ב-Node. כאן רק החיבור לדף: קבצים, שיתוף, חלונות והודעות.
 *
 * שמירת הקובץ: בטלפון — דף השיתוף של המערכת, כי שם המשתמש בוחר לאן
 * (קבצים, Drive, וואטסאפ לעצמו). הורדה רגילה באייפון נקברת בתיקייה שאיש
 * לא מוצא. במחשב — הורדה רגילה, כי שם דף שיתוף הוא דווקא מכשול.
 * =========================================================================== */
(function () {
  'use strict';

  const B = window.Backup;
  const store = (() => {
    try { localStorage.setItem('__p', '1'); localStorage.removeItem('__p'); return localStorage; }
    catch (e) { return null; }
  })();

  const $ = (id) => document.getElementById(id);
  const el = {
    open: $('btnBackup'),
    modal: $('backupModal'),
    data: $('bkData'),
    last: $('bkLast'),
    persist: $('bkPersist'),
    persistBtn: $('bkPersistBtn'),
    tip: $('bkTip'),
    save: $('bkSave'),
    restore: $('bkRestore'),
    file: $('bkFile'),
    confirm: $('restoreModal'),
    confirmSub: $('restoreSub'),
    confirmGames: $('restoreGames'),
    confirmGo: $('restoreGo'),
    nudge: $('backupNudge'),
    nudgeGo: $('nudgeBackup'),
    nudgeLater: $('nudgeLater'),
    toast: $('toast'),
  };

  if (!B || !el.open || !el.modal) return;

  /* בלי localStorage (גלישה פרטית חסומה) אין מה לגבות — הכפתור יורד */
  if (!store) { el.open.hidden = true; return; }

  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  /* --------------------------------------------------------------------- */

  let toastTimer = null;
  function toast(msg, assertive) {
    if (window.Announce) window.Announce.say(msg, assertive);
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.toast.hidden = true; }, 3200);
  }

  /** האם הדפדפן התחייב לא למחוק את האחסון. null = אין דרך לדעת. */
  function persisted() {
    if (!navigator.storage || !navigator.storage.persisted) return Promise.resolve(null);
    return navigator.storage.persisted().catch(() => null);
  }

  /* ----------------------------- סטטוס -------------------------------- */

  function renderStatus() {
    const data = B.snapshot(store);
    const games = B.gamesIn(data);
    el.data.textContent = games.length
      ? (games.length === 1 ? 'משחק אחד' : games.length + ' משחקים')
      : Object.keys(data).length ? 'הגדרות בלבד' : 'אין עדיין התקדמות';
    el.save.disabled = !Object.keys(data).length;

    const meta = B.readMeta(store);
    const ago = B.agoText(meta.last);
    el.last.textContent = ago || 'עדיין לא';
    const fresh = meta.last && Date.now() - meta.last <= B.STALE_DAYS * 24 * 60 * 60 * 1000;
    el.last.className = fresh ? 'is-good' : 'is-warn';

    return persisted().then((p) => {
      el.persistBtn.hidden = true;
      el.tip.hidden = true;
      if (installed) {
        el.persist.textContent = 'מופעלת (מותקן)';
        el.persist.className = 'is-good';
      } else if (p === true) {
        el.persist.textContent = 'מופעלת';
        el.persist.className = 'is-good';
      } else {
        el.persist.textContent = p === null ? 'לא נתמכת בדפדפן' : 'כבויה';
        el.persist.className = 'is-warn';
        el.persistBtn.hidden = p === null || !navigator.storage.persist;
        el.tip.hidden = !isIOS;
      }
      return p;
    });
  }

  /* ----------------------------- שמירה -------------------------------- */

  function markSaved() {
    B.writeMeta(store, { last: Date.now() });
    renderStatus();
    updateNudge();
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function save() {
    const backup = B.create(store);
    const name = B.fileName();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });

    let file = null;
    try { file = new File([blob], name, { type: 'application/json' }); } catch (e) { /* דפדפן ישן */ }

    if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'גיבוי מרכז המשחקים' })
        .then(() => { markSaved(); toast('הגיבוי נשמר'); })
        .catch((e) => {
          if (e && e.name === 'AbortError') return; // המשתמש סגר את דף השיתוף
          download(blob, name);
          markSaved();
          toast('קובץ הגיבוי הורד');
        });
      return;
    }

    download(blob, name);
    markSaved();
    toast('קובץ הגיבוי הורד');
  }

  /* ----------------------------- שחזור -------------------------------- */

  let pending = null;

  function readFile(file) {
    if (file.text) return file.text();
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsText(file);
    });
  }

  function onFile() {
    const file = el.file.files && el.file.files[0];
    el.file.value = ''; // אותו קובץ פעמיים ברצף עדיין יפעיל change
    if (!file) return;

    readFile(file).then((text) => {
      const res = B.parse(text);
      if (!res.ok) { toast(res.error, true); return; }
      pending = res;

      const when = res.created
        ? new Date(res.created).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' })
        : null;
      el.confirmSub.textContent = (when ? 'גיבוי מ-' + when + '. ' : '') +
        'ההתקדמות שבמכשיר הזה תוחלף בזו שבגיבוי.';
      el.confirmGames.textContent = res.games.length ? res.games.join(' · ') : 'הגדרות בלבד';
      window.Modal.open(el.confirm, el.restore);
    }).catch(() => toast('לא ניתן לקרוא את הקובץ.', true));
  }

  function doRestore() {
    if (!pending) return;
    const res = B.restore(store, pending.data);
    if (!res.ok) { window.Modal.close(el.confirm); toast(res.error, true); return; }

    // הנתונים שבמכשיר זהים עכשיו לגיבוי — הוא הגיבוי האחרון שלהם
    B.writeMeta(store, { last: pending.created ? Date.parse(pending.created) : Date.now() });
    pending = null;
    try { sessionStorage.setItem('hub.restored', '1'); } catch (e) { /* ההודעה פשוט לא תוצג */ }
    // התגיות במרכז ("ממשיכים", "שיא") נבנות בטעינה — טעינה מחדש מציגה את המצב המשוחזר
    location.reload();
  }

  /* ---------------------------- תזכורת -------------------------------- */

  function updateNudge() {
    if (!el.nudge) return;
    persisted().then((p) => {
      el.nudge.hidden = !B.shouldRemind(store, { persisted: p === true || installed });
    });
  }

  /* ----------------------------- חיבורים ------------------------------ */

  function openModal(opener) {
    renderStatus();
    window.Modal.open(el.modal, opener);
  }

  el.open.addEventListener('click', () => openModal(el.open));
  el.save.addEventListener('click', save);
  el.restore.addEventListener('click', () => el.file.click());
  el.file.addEventListener('change', onFile);
  el.confirmGo.addEventListener('click', doRestore);

  el.persistBtn.addEventListener('click', () => {
    navigator.storage.persist().then((ok) => {
      renderStatus();
      updateNudge();
      toast(ok ? 'ההגנה מפני מחיקה הופעלה' : 'הדפדפן לא אישר — כדאי לשמור קובץ גיבוי', !ok);
    }).catch(() => {});
  });

  if (el.nudge) {
    el.nudgeGo.addEventListener('click', () => openModal(el.nudgeGo));
    el.nudgeLater.addEventListener('click', () => {
      B.writeMeta(store, { snoozed: Date.now() });
      el.nudge.hidden = true;
    });
  }

  [el.modal, el.confirm].forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m || e.target.closest('[data-close-modal]')) window.Modal.close(m);
    });
  });

  updateNudge();

  try {
    if (sessionStorage.getItem('hub.restored')) {
      sessionStorage.removeItem('hub.restored');
      setTimeout(() => toast('ההתקדמות שוחזרה'), 300);
    }
  } catch (e) { /* אין sessionStorage */ }
})();
