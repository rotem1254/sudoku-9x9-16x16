/* =============================================================================
 * theme-init.js — ערכת הנושא לפני הציור הראשון (דף 404)
 * -----------------------------------------------------------------------------
 * נטען ב-<head> בלי defer: חייב לרוץ לפני שהדפדפן מצייר, אחרת מהבהב רקע
 * בהיר במצב כהה. בקובץ ולא inline — ה-CSP אוסר סקריפטים inline.
 * ההעדפה נקראת מהגדרות הסודוקו, כמו במרכז.
 * =========================================================================== */
(function () {
  var pref = 'auto';
  try { pref = (JSON.parse(localStorage.getItem('sudoku.v1.prefs')) || {}).theme || 'auto'; } catch (e) {}
  var dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
