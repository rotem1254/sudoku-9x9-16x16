/* =============================================================================
 * test/test-a11y-grid.js — ניווט מקלדת בלוחות (js/a11y-grid.js)
 * -----------------------------------------------------------------------------
 *     node test/test-a11y-grid.js
 *
 * החצים הם הדרך היחידה לזוז בלוח בלי עכבר. טעות בקצוות (קפיצה לשורה הבאה,
 * יציאה מהלוח) הופכת אותו ללא שמיש מהמקלדת — לכן נבדקים בעיקר הקצוות.
 * =========================================================================== */
'use strict';

const path = require('path');
require(path.join(__dirname, '..', 'js', 'a11y-grid.js'));
const G = globalThis.A11yGrid;

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

const t9 = (key, i, ctrl) => G.target(key, i, 9, 81, ctrl);

section('חצים בלוח 9×9');
check('ימינה — עמודה הבאה', t9('ArrowRight', 0) === 1);
check('שמאלה — עמודה קודמת', t9('ArrowLeft', 1) === 0);
check('למטה — שורה הבאה', t9('ArrowDown', 4) === 13);
check('למעלה — שורה קודמת', t9('ArrowUp', 13) === 4);
check('ימינה בסוף שורה — נשאר (לא גולש לשורה הבאה)', t9('ArrowRight', 8) === 8);
check('שמאלה בתחילת שורה — נשאר', t9('ArrowLeft', 9) === 9);
check('למעלה בשורה הראשונה — נשאר', t9('ArrowUp', 3) === 3);
check('למטה בשורה האחרונה — נשאר', t9('ArrowDown', 77) === 77);

section('Home / End');
check('Home — תחילת השורה', t9('Home', 40) === 36);
check('End — סוף השורה', t9('End', 40) === 44);
check('Ctrl+Home — התא הראשון', t9('Home', 40, true) === 0);
check('Ctrl+End — התא האחרון', t9('End', 40, true) === 80);

section('מקשים אחרים ולוחות אחרים');
check('מקש שאינו ניווט — ‎-1', t9('a', 40) === -1 && t9('Enter', 40) === -1 && t9('5', 0) === -1);
check('16×16: למטה מהשורה ה-15 לשורה ה-16', G.target('ArrowDown', 14 * 16 + 3, 16, 256) === 15 * 16 + 3);
check('שחמט 8×8: End מ-a8 ל-h8', G.target('End', 0, 8, 64) === 7);
check('שורה אחרונה חלקית: End לא חורג מהתאים', G.target('End', 9, 4, 10) === 9);

console.log('\n' + passed + ' עברו, ' + failed + ' נכשלו');
process.exit(failed ? 1 : 0);
